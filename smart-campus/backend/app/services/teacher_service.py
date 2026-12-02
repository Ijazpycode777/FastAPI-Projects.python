"""Teacher management: create, update, deactivate."""
from __future__ import annotations

from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.models.academic import Department
from app.models.attendance import AttendanceRecord
from app.models.people import Teacher
from app.models.timetable import TimetableEntry
from app.models.user import User
from app.repositories.audit import record_audit, snapshot
from app.security.password import hash_password


async def _require_department(db: AsyncSession, department_id: str | None) -> None:
    """Validate that ``department_id`` references one of the five fixed
    departments. Raises ValidationError (4xx) — never a 500 — on a missing or
    nonexistent id. Departments are not creatable through the API, so an
    invalid id can only be a client error."""
    if not department_id:
        raise ValidationError("department_id is required.")
    if (await db.execute(select(Department).where(Department.id == department_id))).scalar_one_or_none() is None:
        raise ValidationError("department_id does not reference a valid department.")


async def create_teacher(db: AsyncSession, actor: User, data: dict[str, Any]) -> Teacher:
    from app.security.password import is_strong_password

    ok, reason = is_strong_password(data["password"])
    if not ok:
        raise ValidationError(reason or "Weak password.")

    email = data["email"].lower().strip()
    if (await db.execute(select(User).where(User.email == email))).scalar_one_or_none():
        raise ConflictError("A user with that email already exists.")
    if (await db.execute(select(Teacher).where(Teacher.employee_id == data["employee_id"]))).scalar_one_or_none():
        raise ConflictError("Employee ID already in use.")

    # Validate the department FK before any inserts (4xx, not a 500 on commit).
    await _require_department(db, data.get("department_id"))

    user = User(
        email=email,
        role="teacher",
        password_hash=hash_password(data["password"]),
        full_name=data["full_name"],
        phone=data.get("phone"),
        is_active=True,
    )
    db.add(user)
    await db.flush()

    teacher = Teacher(
        user_id=user.id,
        employee_id=data["employee_id"],
        full_name=data["full_name"],
        email=email,
        phone=data.get("phone"),
        department_id=data["department_id"],
        subject=data["subject"],
        designation=data.get("designation", "Lecturer"),
        joining_date=data["joining_date"],
        employment_status="active",
    )
    db.add(teacher)
    await record_audit(
        db, actor_id=actor.id, actor_role=actor.role,
        action="teacher.create", resource_type="teacher", resource_id=teacher.id,
        after={"employee_id": teacher.employee_id, "email": email,
               "department_id": teacher.department_id, "subject": teacher.subject},
    )
    await db.commit()
    await db.refresh(teacher)
    return teacher


async def update_teacher(db: AsyncSession, actor: User, teacher: Teacher, data: dict[str, Any]) -> Teacher:
    # Validate a department change BEFORE mutating (4xx on invalid id).
    if data.get("department_id") is not None:
        await _require_department(db, data["department_id"])
    # Pop the password before the generic setattr loop below — Teacher has no
    # password column, so leaving it in data would raise AttributeError. It is
    # applied to the linked User explicitly (see toggle_active for why the lazy
    # `teacher.user` relationship must not be navigated under async).
    new_password = data.pop("password", None)
    before = await snapshot(teacher)
    for k, v in data.items():
        if v is not None:
            setattr(teacher, k, v)
    if new_password:
        from app.security.password import is_strong_password
        from app.models.session import Session as SessionModel
        ok, reason = is_strong_password(new_password)
        if not ok:
            raise ValidationError(reason or "Weak password.")
        # Admin-set password: apply directly to the linked user. Clear the
        # must-reset flag and any login lock, and revoke the user's active
        # sessions so a stale or stolen session cannot survive the change.
        await db.execute(update(User).where(User.id == teacher.user_id).values(
            password_hash=hash_password(new_password),
            must_reset_password=False,
            failed_login_attempts=0,
            locked_until=None,
        ))
        await db.execute(update(SessionModel).where(
            SessionModel.user_id == teacher.user_id, SessionModel.revoked.is_(False),
        ).values(revoked=True))
        await record_audit(
            db, actor_id=actor.id, actor_role=actor.role,
            action="auth.password_change", resource_type="user",
            resource_id=teacher.user_id, after={"via": "teacher.update"},
        )
    await record_audit(
        db, actor_id=actor.id, actor_role=actor.role,
        action="teacher.update", resource_type="teacher", resource_id=teacher.id,
        before=before, after=await snapshot(teacher),
    )
    await db.commit()
    await db.refresh(teacher)
    return teacher


async def toggle_active(db: AsyncSession, actor: User, teacher: Teacher, active: bool) -> Teacher:
    teacher.employment_status = "active" if active else "inactive"
    # Explicit UPDATE on the linked user — see note in student_service.toggle_active:
    # ``teacher.user`` is a lazy relationship and must not be navigated under async.
    await db.execute(update(User).where(User.id == teacher.user_id).values(is_active=active))
    await record_audit(
        db, actor_id=actor.id, actor_role=actor.role,
        action=f"teacher.{'activate' if active else 'deactivate'}",
        resource_type="teacher", resource_id=teacher.id,
    )
    await db.commit()
    await db.refresh(teacher)
    return teacher


async def delete_teacher(db: AsyncSession, actor: User, teacher: Teacher) -> None:
    """Hard-delete a teacher and its linked user account.

    Deleting the user cascades to the teacher profile, ``TeacherAssignment``
    and ``TeacherAttendance`` (all CASCADE). The schema FORBIDS the delete
    when the teacher has class-attendance or timetable history — both
    ``attendance_records.teacher_id`` and ``timetable_entries.teacher_id`` are
    NOT NULL with ``ON DELETE RESTRICT`` — so those are checked up front and a
    409 with counts is returned instead of an opaque FK violation. An admin
    who needs to remove a teacher with history must first reassign/remove
    those records (or deactivate, which keeps the history).
    """
    attendance_count = (await db.execute(
        select(func.count()).select_from(AttendanceRecord).where(AttendanceRecord.teacher_id == teacher.id)
    )).scalar_one()
    timetable_count = (await db.execute(
        select(func.count()).select_from(TimetableEntry).where(TimetableEntry.teacher_id == teacher.id)
    )).scalar_one()
    if attendance_count or timetable_count:
        parts = []
        if attendance_count:
            parts.append(f"{attendance_count} attendance record(s)")
        if timetable_count:
            parts.append(f"{timetable_count} timetable entry/entries")
        raise ConflictError(
            f"Cannot delete teacher: {' and '.join(parts)} reference them. "
            "Reassign or remove those records first, or deactivate the teacher instead."
        )

    before = await snapshot(teacher)
    # Delete the user row; teachers.user_id ON DELETE CASCADE removes the
    # profile, and the profile's CASCADE children (assignments, teacher
    # self-attendance) follow. SET-NULL references (materials.uploaded_by,
    # examinations.created_by, attendance_records.marked_by) are nulled.
    await db.execute(delete(User).where(User.id == teacher.user_id))
    await record_audit(
        db, actor_id=actor.id, actor_role=actor.role,
        action="teacher.delete", resource_type="teacher", resource_id=teacher.id,
        before=before, after=None,
    )
    await db.commit()
