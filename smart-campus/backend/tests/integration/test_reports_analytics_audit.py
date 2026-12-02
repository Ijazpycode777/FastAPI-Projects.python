"""Integration: reports analytics + audit log — RBAC and response shape.

Covers the two refinements exposed in the admin/teacher UI:
  * GET /reports/analytics — admin sees fee_summary + trends; staff allowed;
    student blocked.
  * GET /audit — admin-only activity trail; student blocked.

Numeric values are exercised live (see the demo-accounts test); these tests
lock down the access contract + response shape so RBAC cannot silently regress.
"""
from tests.conftest import login_as


async def _create_student(admin_client, setup, email="student.r@test.edu"):
    resp = await admin_client.post("/api/v1/students", json={
        "full_name": "Report Student", "email": email, "phone": "+923000000001",
        "date_of_birth": "2007-03-15", "gender": "male",
        "admission_date": "2025-08-01",
        "program_id": setup["program_id"], "class_id": setup["class_id"],
        "section_id": setup["section_id"], "academic_session_id": setup["session_id"],
        "password": "Student!2025",
        "guardian": {"name": "Mr R", "phone": "+923001110001", "relationship_type": "Father"},
        "matric_board": "BISE Lahore", "matric_year": 2023,
        "matric_total": 1100, "matric_obtained": 950, "matric_grade": "A",
    })
    assert resp.status_code == 200, resp.text
    return resp.json()


async def test_admin_analytics_returns_fee_summary_and_trends(admin_client):
    resp = await admin_client.get("/api/v1/reports/analytics")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    # Admin always sees a fee_summary object (zeros when no invoice data).
    assert body["fee_summary"] is not None
    fs = body["fee_summary"]
    for k in ("total_invoice_amount", "collected", "outstanding",
              "collection_rate", "invoice_count", "payment_count"):
        assert k in fs, f"missing fee_summary field {k}"
    assert 0 <= fs["collection_rate"] <= 100
    assert isinstance(body["fee_trend"], list)
    assert isinstance(body["attendance_trend"], list)
    # attendance_trend points carry the documented shape.
    for pt in body["attendance_trend"]:
        assert {"label", "percentage", "present", "total"} <= set(pt)


async def test_student_blocked_from_analytics(admin_client, client, academic_setup):
    await _create_student(admin_client, academic_setup, email="student.r1@test.edu")
    await login_as(client, "student.r1@test.edu", "Student!2025")
    resp = await client.get("/api/v1/reports/analytics")
    assert resp.status_code == 403


async def test_unauthenticated_blocked_from_analytics(client):
    resp = await client.get("/api/v1/reports/analytics")
    assert resp.status_code == 401


async def test_admin_audit_log_listed(admin_client):
    # The admin_client login itself writes an auth.login audit row, so the log
    # is never empty here.
    resp = await admin_client.get("/api/v1/audit?page=1&page_size=10")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert "items" in body and "pagination" in body
    assert body["pagination"]["page"] == 1
    assert body["pagination"]["total"] >= 1
    assert any(i["action"] == "auth.login" for i in body["items"])


async def test_audit_filters_by_action(admin_client):
    resp = await admin_client.get("/api/v1/audit?action=auth.login")
    assert resp.status_code == 200
    for item in resp.json()["items"]:
        assert item["action"] == "auth.login"


async def test_student_blocked_from_audit_log(admin_client, client, academic_setup):
    await _create_student(admin_client, academic_setup, email="student.r2@test.edu")
    await login_as(client, "student.r2@test.edu", "Student!2025")
    resp = await client.get("/api/v1/audit")
    assert resp.status_code == 403


async def test_unauthenticated_blocked_from_audit_log(client):
    resp = await client.get("/api/v1/audit")
    assert resp.status_code == 401
