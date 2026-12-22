"""Photo uploads for the public page.
This lives in its own file because FastAPI needs the python-multipart package just to define an upload route. If that package is
missing on the server, main.py skips this file and the rest of the app still starts."""
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session
from ..activity import log
from ..database import get_db
from ..deps import clinic_admin_only
from ..models import MediaItem
from .public_page import _view

router = APIRouter(prefix="/clinic/public", tags=["public-page"])
MAX_PHOTOS = 30
MAX_PHOTO = 3_000_000


def _sniff_image(b: bytes):
    if b[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "image/webp"


def _count(db, user, kind):
    return db.query(MediaItem.id).filter(MediaItem.clinic_id == user.clinic_id, MediaItem.kind == kind).count()


@router.post("/photos", status_code=201)
async def add_photo(file: UploadFile = File(...), caption: str = Form(""), user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    data = await file.read()
    if len(data) > MAX_PHOTO:
        raise HTTPException(413, "That photo is too large. Use one under 3 MB.")
    mime = _sniff_image(data)
    if not mime:
        raise HTTPException(422, "Upload a JPEG, PNG or WebP photo.")
    if _count(db, user, "photo") >= MAX_PHOTOS:
        raise HTTPException(400, f"A page can have up to {MAX_PHOTOS} photos. Delete one first.")
    db.add(MediaItem(clinic_id=user.clinic_id, kind="photo", source="file", title=caption.strip()[:200] or None, mime=mime, blob=data, size=len(data)))
    log(db, user, "public_page", "created", f"{user.full_name} added a photo to the public page")
    db.commit()
    return _view(db, user)
