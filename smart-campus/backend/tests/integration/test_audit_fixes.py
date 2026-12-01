"""Integration: pre-presentation audit fixes.

Covers the defects found + fixed during the final audit:
- /results/me was missing entirely (the student Results page 404'd silently via
  a .catch(() => [])) — now returns the student's released marks with subject_name.
- Fee invoice / attendance / exam marks responses now carry resolved names
  (student_name / subject_name) so the UI no longer shows truncated UUIDs.
- Financial endpoints (/fees/invoices/{id}, /fees/statement/{student_id}) are
  admin/owner-only — a teacher may not read another student's fees (403).
- A teacher may read a student's attendance only for a student in a class the
  teacher is assigned to (closes the cross-class IDOR); own student -> 200,
  another teacher's student -> 403.
"""
from __future__ import annotations

from datetime import date

from tests.conftest import login_as


# ── helpers ──────────────────────────────────────────────────────────────────
async def _teacher(admin_client, setup, email, employee_id, subject="Computer Science"):
    resp = await admin_client.post("/api/v1/teachers", json={
        "full_name": "T " + employee_id, "email": email, "employee_id": employee_id,
        "department_id": setup["department_id"], "subject": subject, "designation": "Lecturer",
        "joining_date": "2022-09-01", "password": "Teacher!2025",
    })
    assert resp.status_code == 200, resp.text
    t = resp.json()
    a = await admin_client.post("/api/v1/assignments", json={
        "teacher_id": t["id"], "subject_id": setup["subject_id"], "class_id": setup["class_id"],
        "section_id": setup["section_id"], "academic_session_id": setup["session_id"],
    })
    assert a.status_code == 200, a.text
    return t


async def _student(admin_client, setup, email):
    resp = await admin_client.post("/api/v1/students", json={
        "full_name": "S " + email, "email": email, "admission_date": "2025-08-01",
        "program_id": setup["program_id"], "class_id": setup["class_id"],
        "section_id": setup["section_id"], "academic_session_id": setup["session_id"],
        "password": "Student!2025",
    })
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _policy(admin_client):
    resp = await admin_client.post("/api/v1/grading", json={
        "name": "StdAudit", "description": "audit", "boundaries": [
            {"grade_name": "F", "min_percentage": 0, "max_percentage": 40, "is_pass": False},
            {"grade_name": "A", "min_percentage": 40, "max_percentage": 100, "is_pass": True},
        ],
    })
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _entry(admin_client, setup, teacher_id):
    today_name = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"][date.today().weekday()]
    resp = await admin_client.post("/api/v1/timetable/entries", json={
        "academic_session_id": setup["session_id"], "day_of_week": today_name,
        "start_time": "08:30", "end_time": "09:30", "subject_id": setup["subject_id"],
        "teacher_id": teacher_id, "class_id": setup["class_id"], "section_id": setup["section_id"],
    })
    assert resp.status_code == 200, resp.text
    return resp.json()


# ── /results/me: the previously-missing endpoint ─────────────────────────────
async def test_results_me_returns_released_marks_with_subject_name(admin_client, academic_setup, client):
    policy = await _policy(admin_client)
    teacher = await _teacher(admin_client, academic_setup, "r.t@test.edu", "EMP-R1")
    student = await _student(admin_client, academic_setup, "r.s@test.edu")
    exam = await admin_client.post("/api/v1/examinations", json={
        "name": "Midterm", "exam_type": "midterm", "academic_session_id": academic_setup["session_id"],
        "program_id": academic_setup["program_id"], "class_id": academic_setup["class_id"],
        "section_id": academic_setup["section_id"], "subject_id": academic_setup["subject_id"],
        "max_marks": 100, "passing_marks": 40, "exam_date": "2025-10-15", "grading_policy_id": policy["id"],
    })
    eid = exam.json()["id"]
    await admin_client.post(f"/api/v1/examinations/{eid}/marks", json={
        "entries": [{"student_id": student["id"], "marks_obtained": 88, "is_absent": False}],
    })
    # While the exam is draft, the student sees nothing in /results/me.
    # (admin_client and client share one session — log in as the student to
    # check the draft state, then switch back to admin to publish.)
    await login_as(client, "r.s@test.edu", "Student!2025")
    assert (await client.get("/api/v1/results/me")).json() == []
    # Publish as admin, then the student sees the released mark + subject name.
    await login_as(client, "admin@test.edu", "AdminPass!2025")
    assert (await admin_client.post(f"/api/v1/examinations/{eid}/publish")).status_code == 200
    await login_as(client, "r.s@test.edu", "Student!2025")
    rows = (await client.get("/api/v1/results/me")).json()
    assert len(rows) == 1
    assert rows[0]["student_id"] == student["id"]
    assert rows[0]["subject_name"] == academic_setup["subject_name"]
    assert rows[0]["marks_obtained"] == 88


# ── name joins: no more truncated UUIDs ───────────────────────────────────────
async def test_fee_invoice_list_carries_student_name(admin_client, academic_setup):
    student = await _student(admin_client, academic_setup, "fn.s@test.edu")
    struct = await admin_client.post("/api/v1/fees/structures", json={
        "name": "Tuition", "academic_session_id": academic_setup["session_id"],
        "amount": 50000, "frequency": "one_time",
    })
    assert struct.status_code == 200, struct.text
    inv = await admin_client.post("/api/v1/fees/invoices", json={
        "student_id": student["id"], "fee_structure_id": struct.json()["id"],
    })
    assert inv.status_code == 200, inv.text
    rows = (await admin_client.get("/api/v1/fees/invoices")).json()
    row = next(r for r in rows if r["id"] == inv.json()["id"])
    assert row["student_name"] == "S fn.s@test.edu"
    # The detail endpoint also resolves the name.
    detail = (await admin_client.get(f"/api/v1/fees/invoices/{inv.json()['id']}")).json()
    assert detail["student_name"] == "S fn.s@test.edu"


async def test_attendance_records_carry_subject_name(admin_client, academic_setup, client):
    from datetime import date
    teacher = await _teacher(admin_client, academic_setup, "an.t@test.edu", "EMP-AN1")
    student = await _student(admin_client, academic_setup, "an.s@test.edu")
    entry = await _entry(admin_client, academic_setup, teacher["id"])
    await login_as(client, "an.t@test.edu", "Teacher!2025")
    mark = await client.post("/api/v1/attendance/mark", json={
        "timetable_entry_id": entry["id"], "attendance_date": str(date.today()),
        "marks": [{"student_id": student["id"], "status": "present"}],
    })
    assert mark.status_code == 200, mark.text
    recs = (await client.get("/api/v1/attendance/records")).json()
    assert any(r["subject_name"] == academic_setup["subject_name"] for r in recs)


# ── financial authz: admin/owner-only (block teachers) ───────────────────────
async def test_teacher_cannot_read_other_students_fees(admin_client, academic_setup, client):
    student = await _student(admin_client, academic_setup, "fz.s@test.edu")
    struct = await admin_client.post("/api/v1/fees/structures", json={
        "name": "Tuition", "academic_session_id": academic_setup["session_id"],
        "amount": 50000, "frequency": "one_time",
    })
    inv = await admin_client.post("/api/v1/fees/invoices", json={
        "student_id": student["id"], "fee_structure_id": struct.json()["id"],
    })
    inv_id = inv.json()["id"]
    await _teacher(admin_client, academic_setup, "fz.t@test.edu", "EMP-FZ1")
    await login_as(client, "fz.t@test.edu", "Teacher!2025")
    assert (await client.get(f"/api/v1/fees/invoices/{inv_id}")).status_code == 403
    assert (await client.get(f"/api/v1/fees/statement/{student['id']}")).status_code == 403


# ── attendance scoping: own student 200, another teacher's student 403 ───────
async def test_teacher_attendance_scoped_to_own_classes(admin_client, academic_setup, client):
    teacher = await _teacher(admin_client, academic_setup, "sc.t@test.edu", "EMP-SC1")
    own_student = await _student(admin_client, academic_setup, "sc.s1@test.edu")
    # A second student in a DIFFERENT class the teacher is NOT assigned to.
    cls2 = await admin_client.post("/api/v1/classes", json={
        "program_id": academic_setup["program_id"], "name": "Part 2", "year": 2,
    })
    sec2 = await admin_client.post("/api/v1/sections", json={
        "class_level_id": cls2.json()["id"], "name": "B", "capacity": 40,
    })
    other = (await admin_client.post("/api/v1/students", json={
        "full_name": "Other Stu", "email": "sc.s2@test.edu", "admission_date": "2025-08-01",
        "program_id": academic_setup["program_id"], "class_id": cls2.json()["id"],
        "section_id": sec2.json()["id"], "academic_session_id": academic_setup["session_id"],
        "password": "Student!2025",
    })).json()

    await login_as(client, "sc.t@test.edu", "Teacher!2025")
    # Own student (in the teacher's class) -> 200 (legitimate access preserved).
    assert (await client.get(f"/api/v1/attendance/student/{own_student['id']}/breakdown")).status_code == 200
    # Another teacher's student -> 403 (cross-class IDOR closed).
    assert (await client.get(f"/api/v1/attendance/student/{other['id']}/breakdown")).status_code == 403
