"""Integration: the voluntary password-change endpoint is admin-only.

A student/teacher cannot change their own password voluntarily (no sidebar
entry, no Topbar key icon, and POST /auth/password returns 403). An admin can
change their own password (Topbar key icon → modal). The forced-reset path is
preserved: a user flagged must_reset_password (by an admin's reset action) may
still change their password to clear the flag — otherwise they would be locked
out. Setting a teacher/student password via the edit form's "Account password"
field is covered by test_admin_password_workflow.
"""
from __future__ import annotations

from tests.conftest import login_as


async def _make_student(admin_client, academic_setup, email="pc.s@test.edu"):
    resp = await admin_client.post("/api/v1/students", json={
        "full_name": "PC Student", "email": email,
        "admission_date": "2025-09-01",
        "program_id": academic_setup["program_id"],
        "class_id": academic_setup["class_id"],
        "section_id": academic_setup["section_id"],
        "academic_session_id": academic_setup["session_id"],
        "password": "Student!2025",
    })
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _make_teacher(admin_client, academic_setup, email="pc.t@test.edu"):
    resp = await admin_client.post("/api/v1/teachers", json={
        "full_name": "PC Teacher", "email": email, "employee_id": "EMP-PC-1",
        "department_id": academic_setup["department_id"], "subject": "CS",
        "designation": "Lecturer", "joining_date": "2022-09-01",
        "password": "Teacher!2025",
    })
    assert resp.status_code == 200, resp.text
    return resp.json()


async def test_student_cannot_voluntarily_change_own_password(admin_client, academic_setup, client):
    """A student (must_reset_password=False) is blocked from changing their own
    password — only an admin may do that (via the edit form)."""
    student = await _make_student(admin_client, academic_setup)
    await login_as(client, student["email"], "Student!2025")
    resp = await client.post("/api/v1/auth/password", json={
        "current_password": "Student!2025", "new_password": "NewStudent!2026",
    })
    assert resp.status_code == 403, resp.text
    # And the old password still works (nothing changed).
    await login_as(client, student["email"], "Student!2025")


async def test_teacher_cannot_voluntarily_change_own_password(admin_client, academic_setup, client):
    teacher = await _make_teacher(admin_client, academic_setup)
    await login_as(client, teacher["email"], "Teacher!2025")
    resp = await client.post("/api/v1/auth/password", json={
        "current_password": "Teacher!2025", "new_password": "NewTeacher!2026",
    })
    assert resp.status_code == 403, resp.text
    await login_as(client, teacher["email"], "Teacher!2025")


async def test_admin_can_change_own_password(admin_client, client):
    """An admin can change their own password (Topbar key icon → modal)."""
    resp = await admin_client.post("/api/v1/auth/password", json={
        "current_password": "AdminPass!2025", "new_password": "AdminPass!2026",
    })
    assert resp.status_code == 200, resp.text
    # The new password works; the old one no longer does.
    bad = await client.post("/api/v1/auth/login", json={
        "email": "admin@test.edu", "password": "AdminPass!2025",
    })
    assert bad.status_code == 401
    await login_as(client, "admin@test.edu", "AdminPass!2026")


async def test_forced_reset_user_can_change_password(admin_client, academic_setup, client):
    """The forced-reset path is preserved: after an admin resets a user's
    password (must_reset_password=True), that user CAN change it to clear the
    flag — otherwise they would be locked out of the forced-reset screen."""
    student = await _make_student(admin_client, academic_setup, email="fr.s@test.edu")
    # Admin resets → temporary password + must_reset_password=True.
    reset = await admin_client.post(f"/api/v1/auth/reset/{student['user_id']}")
    assert reset.status_code == 200, reset.text
    temp = reset.json()["temporary_password"]

    # The student logs in with the temp password (forced-reset state).
    await login_as(client, student["email"], temp)
    me = (await client.get("/api/v1/auth/me")).json()
    assert me["user"]["must_reset_password"] is True

    # The forced-reset exception lets them change it (200, not 403).
    new_pw = "FreshStart!2026"
    resp = await client.post("/api/v1/auth/password", json={
        "current_password": temp, "new_password": new_pw,
    })
    assert resp.status_code == 200, resp.text

    # The flag is cleared and the new password works.
    me = (await client.get("/api/v1/auth/me")).json()
    assert me["user"]["must_reset_password"] is False
    await login_as(client, student["email"], new_pw)
