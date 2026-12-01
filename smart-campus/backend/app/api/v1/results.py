"""Student results routes.

The student Results page reads ``GET /results/me`` to list the student's own
marks across released (published / finalized) examinations. The endpoint joins
the Subject name so the UI can render a subject name instead of a raw UUID.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.models.academic import Subject
from app.models.examinations import Examination, StudentMark
from app.models.user import User
from app.schemas.examinations import StudentMarkOut
from app.security.dependencies import require_student

router = APIRouter(prefix="/results", tags=["results"])

# Examination statuses in which results are visible to students. Draft exams are
# excluded — a student must not see their marks until results are released.
_RELEASED = ("published", "finalized")


@router.get("/me", response_model=list[StudentMarkOut])
async def my_results(user: User = Depends(require_student()), db: AsyncSession = Depends(get_db)):
    student_id = str(user.student_profile.id) if getattr(user, "student_profile", None) else None
    if not student_id:
        return []
    stmt = (
        select(StudentMark)
        .join(Examination, StudentMark.examination_id == Examination.id)
        .where(StudentMark.student_id == student_id, Examination.status.in_(_RELEASED))
        .order_by(StudentMark.recorded_at.desc())
    )
    rows = (await db.execute(stmt.limit(200))).scalars().all()
    # Resolve subject names in one query so the UI shows names, not UUIDs.
    subject_ids = {str(r.subject_id) for r in rows}
    names: dict[str, str] = {}
    if subject_ids:
        res = await db.execute(select(Subject).where(Subject.id.in_(subject_ids)))
        names = {str(s.id): s.name for s in res.scalars().all()}
    for r in rows:
        r.subject_name = names.get(str(r.subject_id))
    return [StudentMarkOut.model_validate(r) for r in rows]
