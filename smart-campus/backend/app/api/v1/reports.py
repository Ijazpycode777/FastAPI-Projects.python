"""Report & export routes. Always use authorized DB records."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ForbiddenError, NotFoundError
from app.database.session import get_db
from app.models.examinations import Examination, StudentMark
from app.models.fees import Payment
from app.models.people import Student
from app.models.user import User
from app.schemas.common import Page, paginate
from app.schemas.people import StudentOut
from app.security.dependencies import require_admin, require_staff
from app.services import exam_service, report_service, fee_service, attendance_service
from app.services.academic_service import teacher_assigned_to_class

from datetime import date, timedelta
from collections import defaultdict

from app.models.attendance import AttendanceRecord
from app.models.fees import FeeInvoice
from app.services.fees_calc import InvoiceView, total_paid, total_outstanding
from app.schemas.reports import AnalyticsOut, AttendanceTrendPoint, FeeSummaryOut, TrendPoint

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/students.xlsx")
async def students_xlsx(program_id: str | None = Query(None), admin: User = Depends(require_admin()), db: AsyncSession = Depends(get_db)):
    stmt = select(Student)
    if program_id:
        stmt = stmt.where(Student.current_program_id == program_id)
    rows = (await db.execute(stmt)).scalars().all()
    data = [{"admission_number": r.admission_number, "full_name": r.full_name, "email": r.email,
             "class": str(r.current_class_id), "section": str(r.current_section_id) if r.current_section_id else "",
             "status": r.account_status} for r in rows]
    buf = report_service.students_xlsx(data)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": "attachment; filename=students.xlsx"})


@router.get("/attendance/class/{class_id}.xlsx")
async def attendance_xlsx(class_id: str, section_id: str | None = Query(None),
                          user: User = Depends(require_staff()), db: AsyncSession = Depends(get_db)):
    if user.role == "teacher":
        teacher_id = str(user.teacher_profile.id) if getattr(user, "teacher_profile", None) else None
        if not teacher_id or not await teacher_assigned_to_class(db, teacher_id, class_id):
            raise ForbiddenError("You can only export attendance for classes you teach.")
    rows = await attendance_service.class_summary(db, class_id, section_id, None)
    buf = report_service.attendance_xlsx(rows)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": "attachment; filename=attendance.xlsx"})


@router.get("/fees/{student_id}.pdf")
async def fee_statement_pdf(student_id: str, admin: User = Depends(require_admin()), db: AsyncSession = Depends(get_db)):
    student = await db.get(Student, student_id)
    if student is None:
        raise NotFoundError("Student not found.")
    statement = await fee_service.student_statement(db, student_id)
    buf = report_service.fee_statement_pdf(
        {"full_name": student.full_name, "admission_number": student.admission_number}, statement
    )
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="fee-{student_id}.pdf"'})


@router.get("/payments/{payment_id}/receipt.pdf")
async def receipt_pdf(payment_id: str, admin: User = Depends(require_admin()), db: AsyncSession = Depends(get_db)):
    payment = await db.get(Payment, payment_id)
    if payment is None:
        raise NotFoundError("Payment not found.")
    student = await db.get(Student, str(payment.student_id))
    buf = report_service.receipt_pdf(
        {"receipt_number": payment.receipt_number, "amount": float(payment.amount),
         "method": payment.method, "paid_at": str(payment.paid_at), "reference": payment.reference},
        {"full_name": student.full_name if student else ""},
    )
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="receipt-{payment.receipt_number}.pdf"'})


@router.get("/examinations/{exam_id}/result-sheet.pdf")
async def result_sheet(exam_id: str, user: User = Depends(require_staff()), db: AsyncSession = Depends(get_db)):
    exam = await db.get(Examination, exam_id)
    if exam is None:
        raise NotFoundError("Examination not found.")
    # Teachers may only export result sheets for exams they are authorized to manage.
    await exam_service.assert_teacher_can_manage_exam(db, user, exam)
    marks = (await db.execute(select(StudentMark).where(StudentMark.examination_id == exam_id))).scalars().all()
    data = []
    for m in marks:
        s = await db.get(Student, str(m.student_id))
        data.append({"student": s.full_name if s else str(m.student_id),
                     "marks_obtained": float(m.marks_obtained), "percentage": float(m.percentage or 0),
                     "grade": m.grade, "is_pass": bool(m.is_pass)})
    buf = report_service.result_sheet_pdf({"name": exam.name}, data)
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="result-{exam_id}.pdf"'})


# ---------------- Analytics (fee collection + attendance trend) ----------------
# Read-only aggregation surfaced on the Reports page. Admin sees the full fee
# picture; teachers see only their own marked attendance trend (fee fields are
# null for them so the UI hides the finance cards). Mirrors the fee computation
# in dashboard_service.admin_dashboard so the numbers stay consistent.
@router.get("/analytics", response_model=AnalyticsOut)
async def analytics(user: User = Depends(require_staff()), db: AsyncSession = Depends(get_db)):
    today = date.today()
    eight_weeks_ago = today - timedelta(days=56)

    # ---- Attendance trend: last 8 weeks, grouped by ISO week (Mon-Sun). ----
    att_stmt = select(
        AttendanceRecord.attendance_date, AttendanceRecord.status
    ).where(AttendanceRecord.attendance_date >= eight_weeks_ago)
    if user.role == "teacher":
        teacher_id = str(user.teacher_profile.id) if getattr(user, "teacher_profile", None) else None
        # A teacher with no profile (or none assigned) gets an empty trend —
        # never another teacher's data.
        att_stmt = att_stmt.where(AttendanceRecord.teacher_id == (teacher_id or "__none__"))
    att_rows = (await db.execute(att_stmt)).all()
    weeks: dict[str, dict[str, int]] = defaultdict(lambda: {"present": 0, "total": 0})
    for att_date, status in att_rows:
        monday = att_date - timedelta(days=att_date.weekday())
        key = monday.isoformat()
        weeks[key]["total"] += 1
        if status in ("present", "late"):
            weeks[key]["present"] += 1
    attendance_trend: list[AttendanceTrendPoint] = []
    for key in sorted(weeks):
        w = weeks[key]
        pct = round(w["present"] / w["total"] * 100, 1) if w["total"] else 0.0
        attendance_trend.append(AttendanceTrendPoint(
            label=date.fromisoformat(key).strftime("%b %d"),
            percentage=pct, present=w["present"], total=w["total"],
        ))

    # ---- Fee summary + monthly collection trend (admin only). ----
    fee_summary: FeeSummaryOut | None = None
    fee_trend: list[TrendPoint] = []
    if user.role == "admin":
        invoices = (await db.execute(select(FeeInvoice))).scalars().all()
        inv_views: list[InvoiceView] = []
        for inv in invoices:
            pays = (await db.execute(
                select(Payment.amount).where(Payment.invoice_id == inv.id)
            )).scalars().all()
            inv_views.append(InvoiceView(str(inv.id), float(inv.amount), [float(p) for p in pays]))
        collected = total_paid(inv_views)
        outstanding = total_outstanding(inv_views)
        total_invoice = sum(float(i.amount) for i in invoices)
        rate = round(collected / total_invoice * 100, 1) if total_invoice else 0.0
        pay_rows = (await db.execute(select(Payment.paid_at, Payment.amount))).all()
        by_month: dict[str, float] = {}
        for pd, amt in pay_rows:
            if pd:
                k = pd.strftime("%Y-%m")
                by_month[k] = by_month.get(k, 0.0) + float(amt)
        fee_trend = [TrendPoint(label=k, value=round(v, 2)) for k, v in sorted(by_month.items())]
        fee_summary = FeeSummaryOut(
            total_invoice_amount=round(total_invoice, 2),
            collected=round(float(collected), 2),
            outstanding=round(float(outstanding), 2),
            collection_rate=rate,
            invoice_count=len(invoices),
            payment_count=len(pay_rows),
        )

    return AnalyticsOut(
        fee_summary=fee_summary, fee_trend=fee_trend, attendance_trend=attendance_trend,
    )
