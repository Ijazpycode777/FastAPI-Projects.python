"""Study materials routes: upload (staff) + list/download (authorized)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ForbiddenError, NotFoundError
from app.database.session import get_db
from app.models.materials import StudyMaterial
from app.models.user import User
from app.schemas.materials import StudyMaterialOut
from app.security.dependencies import get_current_user, require_staff, require_student
from app.services import material_service
from app.services.academic_service import teacher_assigned_to_class

router = APIRouter(prefix="/materials", tags=["materials"])


@router.post("", response_model=StudyMaterialOut, dependencies=[Depends(require_staff())])
async def upload(
    title: str = Form(...),
    description: str | None = Form(None),
    class_id: str = Form(...),
    file: UploadFile = File(...),
    user: User = Depends(require_staff()),
    db: AsyncSession = Depends(get_db),
):
    material = await material_service.upload(
        db, user, title=title, description=description,
        class_id=class_id, file=file,
    )
    # A freshly uploaded material always has bytes in file_data, so it is
    # available; set the flag explicitly so the response carries it.
    material.file_available = True
    return StudyMaterialOut.model_validate(material)


@router.get("", response_model=list[StudyMaterialOut])
async def list_materials(
    class_id: str | None = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if user.role == "student":
        rows = await material_service.list_for_student(db, user.student_profile)
    else:
        stmt = select(StudyMaterial).where(StudyMaterial.is_active.is_(True)).order_by(StudyMaterial.created_at.desc())
        if class_id:
            stmt = stmt.where(StudyMaterial.class_id == class_id)
        rows = (await db.execute(stmt.limit(100))).scalars().all()
    # Annotate each row with file_available so the frontend can tell which
    # materials have retrievable bytes vs. orphaned rows whose download 404s.
    await material_service.annotate_availability(db, list(rows))
    return [StudyMaterialOut.model_validate(r) for r in rows]


def _stream(material: StudyMaterial, stream, disposition: str) -> StreamingResponse:
    """Build a StreamingResponse with a sanitized Content-Disposition.

    ``disposition`` is ``attachment`` (download) or ``inline`` (preview in the
    browser). The filename is stripped of CR/LF and double quotes so a
    maliciously-named upload cannot inject header fields.
    """
    raw_name = material.file_name or "file"
    safe_name = "".join(ch for ch in raw_name if ch not in "\r\n\"").strip() or "file"
    return StreamingResponse(
        stream,
        media_type=material.content_type,
        headers={"Content-Disposition": f'{disposition}; filename="{safe_name}"'},
    )


@router.get("/{material_id}/download")
async def download(material_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Download (attachment) — forces the browser to save the file."""
    material, stream = await material_service.download(db, user, material_id)
    return _stream(material, stream, "attachment")


@router.get("/{material_id}/preview")
async def preview(material_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Preview (inline) — the browser renders the file inline when it can (PDF,
    images). Shares the same authorization as download (student: own class;
    teacher: assigned class or own upload; admin: any)."""
    material, stream = await material_service.download(db, user, material_id)
    return _stream(material, stream, "inline")


@router.delete("/{material_id}", dependencies=[Depends(require_staff())])
async def delete(material_id: str, user: User = Depends(require_staff()), db: AsyncSession = Depends(get_db)):
    material = await db.get(StudyMaterial, material_id)
    if material is None:
        raise NotFoundError("Study material not found.")
    if user.role == "teacher":
        teacher_id = str(user.teacher_profile.id) if getattr(user, "teacher_profile", None) else None
        owns = str(getattr(material, "uploaded_by", "")) == str(user.id)
        authz = bool(teacher_id) and await teacher_assigned_to_class(
            db, teacher_id, str(material.class_id),
        )
        if not (owns or authz):
            raise ForbiddenError("You can only delete materials you uploaded or that target your assigned classes.")
    # Soft-delete (audit row retained) AND free the stored bytes: the file is
    # removed from the database when a teacher/admin deletes the material.
    material.is_active = False
    material.file_data = None
    await db.commit()
    return {"message": "Material removed."}
