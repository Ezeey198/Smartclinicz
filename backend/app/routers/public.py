"""The public website: anyone can read the About page, the list of clinics and pharmacies, and each one's public page.
Only the superadmin can edit the About content (PUT /public/about). Each clinic's own admin manages its page in public_page.py."""
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, defer
from .. import geo
from ..database import get_db
from ..deps import superadmin_only
from ..models import Clinic, MediaItem, SiteContent
from .attendance import metres

router = APIRouter(prefix="/public", tags=["public"])

DEFAULT_ABOUT = {
    "headline": "One system for clinics and pharmacies",
    "title": "About ClinicPro",
    "intro": "ClinicPro helps clinics and pharmacies run patient care, stock, billing and staff in one place, and lets the public find them online.",
    "sections": [
        {"heading": "For clinics", "text": "Patient records, appointments, consultations, laboratory, imaging, pharmacy, billing and staff, with every role working in its own space."},
        {"heading": "For pharmacies", "text": "A point of sale for sellers, stock kept in batches with expiry dates, suppliers and purchases, and sales reports for the pharmacy admin."},
        {"heading": "Accountable", "text": "Every action is recorded with who did it and when, and the clinic admin is alerted. Documents carry the clinic's digital stamp with the name of the person who used it."},
        {"heading": "Online anywhere", "text": "Staff sign in from any device. Each clinic and pharmacy has its own public page with photos, services, locations and videos."},
    ],
    "clinics_intro": "Browse the clinics and pharmacies on ClinicPro. Open one to see its services, photos, locations and videos.",
    "features": [
    ],
}


def get_about(db: Session) -> dict:
    row = db.get(SiteContent, "about")
    return {**DEFAULT_ABOUT, **(json.loads(row.value) if row else {})}


@router.get("/about")
def about(db: Session = Depends(get_db)):
    return get_about(db)


class Item(BaseModel):
    heading: str = Field(max_length=120)
    text: str = Field(max_length=3000)


class AboutIn(BaseModel):
    headline: str = Field(max_length=160)
    title: str = Field(max_length=120)
    intro: str = Field(max_length=2000)
    sections: list[Item] = Field(max_length=12)
    clinics_intro: str = Field(max_length=2000)
    features: list[Item] = Field(max_length=12)


@router.put("/about")
def save_about(body: AboutIn, _=Depends(superadmin_only), db: Session = Depends(get_db)):
    row = db.get(SiteContent, "about") or SiteContent(key="about")
    row.value, row.updated_at = json.dumps(body.model_dump()), datetime.utcnow()
    db.add(row)
    db.commit()
    return get_about(db)


# ------------------------------------------------------------------ clinics and pharmacies
DEFAULT_PROFILE = {"listed": True, "show_contact": True, "tagline": "", "about": "", "hours": "", "services": [], "locations": []}


def profile_of(c: Clinic) -> dict:
    try:
        saved = json.loads(c.public_profile) if c.public_profile else {}
    except ValueError:
        saved = {}
    return {**DEFAULT_PROFILE, **saved}


def _visible(db, code):
    c = db.query(Clinic).filter(Clinic.code == code.strip().upper(), Clinic.status == "active", Clinic.approved_at.isnot(None)).first()
    if not c or not profile_of(c)["listed"]:
        raise HTTPException(404, "This page does not exist or is not public.")
    return c


def media_of(db, clinic_id):
    rows = db.query(MediaItem).options(defer(MediaItem.blob)).filter(MediaItem.clinic_id == clinic_id).order_by(MediaItem.id).all()
    photos = [{"id": m.id, "caption": m.title} for m in rows if m.kind == "photo"]
    videos = [{"id": m.id, "title": m.title, "source": m.source, "url": m.url if m.source != "file" else None} for m in rows if m.kind == "video"]
    return photos, videos


def _norm(x):
    return (x or "").strip().lower()


def _in_district(c, district, country=None):
    """Is this clinic in the named district? (A clinic's district comes from the position its admin approved.)"""
    return bool(district) and _norm(c.district) == _norm(district) and (not country or not c.country or _norm(c.country) == _norm(country))


def _landing_media(db, kind, per_clinic, total, district=None, country=None):
    """The photos or videos that admins of approved, listed clinics and pharmacies uploaded to their public pages, for the landing page.
    Each clinic contributes its newest few so one busy clinic cannot crowd the others out; a clinic that hides itself, or is not approved, contributes nothing."""
    shown = {c.id: c for c in db.query(Clinic).filter(Clinic.status == "active", Clinic.approved_at.isnot(None)) if profile_of(c)["listed"] and (not district or _in_district(c, district, country))}
    rows = (db.query(MediaItem.id, MediaItem.clinic_id, MediaItem.title, MediaItem.source, MediaItem.url)
            .filter(MediaItem.kind == kind, MediaItem.clinic_id.in_(list(shown) or [0])).order_by(MediaItem.id.desc()).limit(3000).all())
    taken, out = {}, []
    for r in rows:
        if r.clinic_id not in shown or taken.get(r.clinic_id, 0) >= per_clinic:
            continue
        taken[r.clinic_id] = taken.get(r.clinic_id, 0) + 1
        c = shown[r.clinic_id]
        out.append({"id": r.id, "title": r.title, "caption": r.title, "source": r.source, "url": r.url if r.source != "file" else None, "clinic": c.name, "code": c.code})
        if len(out) >= total:
            break
    return out


@router.get("/videos")
def slideshow_videos(district: str | None = None, country: str | None = None, db: Session = Depends(get_db)):
    """The videos admins uploaded (files, YouTube or Vimeo links, direct links) for the landing page tiles; only from one district when it is named."""
    return _landing_media(db, "video", per_clinic=3, total=60, district=district, country=country)


@router.get("/photos")
def slideshow_photos(district: str | None = None, country: str | None = None, db: Session = Depends(get_db)):
    """The photos admins uploaded, for the landing page tiles; only from one district when it is named."""
    return _landing_media(db, "photo", per_clinic=6, total=120, district=district, country=country)


@router.get("/district")
def landing_district(lat: float | None = Query(default=None, ge=-90, le=90), lng: float | None = Query(default=None, ge=-180, le=180), db: Session = Depends(get_db)):
    """The landing page map: the district the visitor is in (worked out from their position), the outline of that district, and every listed
    clinic and pharmacy in it with its exact position. Without a position, the district with the most clinics and pharmacies is shown."""
    listed = [c for c in db.query(Clinic).filter(Clinic.status == "active", Clinic.approved_at.isnot(None)).order_by(Clinic.name) if profile_of(c)["listed"]]
    placed = [c for c in listed if c.latitude is not None and c.longitude is not None]
    place, detected = None, False
    if lat is not None and lng is not None:
        place = geo.visitor_district(lat, lng)
        if not (place and place.get("district")) and placed:        # the lookup service is unreachable: use the district of the nearest clinic or pharmacy
            near = min(placed, key=lambda c: metres(lat, lng, c.latitude, c.longitude))
            place = {"district": near.district, "city": near.city, "country": near.country} if near.district else None
        detected = bool(place and place.get("district"))
    if not (place and place.get("district")):                       # no position (or none worked out): the busiest district
        counts = {}
        for c in listed:
            if c.district:
                counts.setdefault((_norm(c.district), _norm(c.country)), []).append(c)
        best = max(counts.values(), key=len) if counts else None
        place = {"district": best[0].district, "city": best[0].city, "country": best[0].country} if best else {"district": None, "city": None, "country": None}
        detected = False
    district, country = place.get("district"), place.get("country")
    here = [c for c in placed if _in_district(c, district, country)]
    # the picture shown in the pin: the clinic's badge, or else the first photo on its public page
    first_photo = {}
    for m in db.query(MediaItem).options(defer(MediaItem.blob)).filter(MediaItem.clinic_id.in_([c.id for c in here] or [0]), MediaItem.kind == "photo").order_by(MediaItem.id):
        first_photo.setdefault(m.clinic_id, m.id)
    return {"district": district, "city": place.get("city"), "country": country, "detected": detected,
            "boundary": geo.district_boundary(district, country) if district else None,
            "clinics": [{"code": c.code, "name": c.name, "type": "pharmacy" if c.clinic_class == "P" else "clinic", "latitude": c.latitude, "longitude": c.longitude,
                         "address": ", ".join(x for x in [c.address, c.city] if x), "has_badge": bool(c.badge), "photo_id": first_photo.get(c.id)} for c in here]}


@router.get("/badge/{code}")
def clinic_badge(code: str, db: Session = Depends(get_db)):
    """A listed clinic's or pharmacy's badge as a picture, for the pins on the map."""
    import base64
    c = db.query(Clinic).filter(Clinic.code == code, Clinic.status == "active", Clinic.approved_at.isnot(None)).first()
    if not c or not c.badge or not profile_of(c)["listed"] or "," not in c.badge:
        raise HTTPException(404, "No badge.")
    head, data = c.badge.split(",", 1)
    try:
        raw = base64.b64decode(data)
    except Exception:
        raise HTTPException(404, "No badge.")
    return Response(raw, media_type=head[5:].split(";")[0] or "image/png", headers={"Cache-Control": "public, max-age=300"})


@router.get("/clinics")
def clinics(type: str | None = None, q: str | None = None, db: Session = Depends(get_db)):
    covers = {}
    for m in db.query(MediaItem.clinic_id, MediaItem.id).filter(MediaItem.kind == "photo").order_by(MediaItem.id):
        covers.setdefault(m.clinic_id, m.id)
    out, term = [], (q or "").strip().lower()
    for c in db.query(Clinic).filter(Clinic.status == "active", Clinic.approved_at.isnot(None)).order_by(Clinic.name):
        p = profile_of(c)
        kind = "pharmacy" if c.clinic_class == "P" else "clinic"
        if not p["listed"] or (type in ("clinic", "pharmacy") and kind != type):
            continue
        hay = f"{c.name} {c.city or ''} {c.district or ''} {c.country or ''} {p['tagline']} {' '.join(s['name'] for s in p['services'])}".lower()
        if term and term not in hay:
            continue
        out.append({"code": c.code, "name": c.name, "type": kind, "clinic_class": c.clinic_class, "city": c.city, "country": c.country, "tagline": p["tagline"],
                    "cover_id": covers.get(c.id), "services": [s["name"] for s in p["services"][:4]]})
    return out


@router.get("/clinics/{code}")
def clinic_page(code: str, db: Session = Depends(get_db)):
    c = _visible(db, code)
    p = profile_of(c)
    photos, videos = media_of(db, c.id)
    # one location for everything: the position the clinic's admin recorded (the address, town, district and country come from it), never a separately typed one
    locations = [{"label": "Main location", "address": c.address or "", "city": ", ".join(x for x in [c.city, c.district, c.country] if x), "hours": p["hours"], "phone": c.phone or "", "map_url": "", "latitude": c.latitude, "longitude": c.longitude}] if (c.latitude is not None or c.address) else []
    return {"code": c.code, "name": c.name, "type": "pharmacy" if c.clinic_class == "P" else "clinic", "clinic_class": c.clinic_class,
            "tagline": p["tagline"], "about": p["about"] or c.description or "", "hours": p["hours"], "services": p["services"], "locations": locations,
            "contact": {"phone": c.phone, "email": c.email, "website": c.website} if p["show_contact"] else None,
            "address": ", ".join(x for x in [c.address, c.city, c.district, c.country] if x), "photos": photos, "videos": videos}


@router.get("/media/{mid}")
def media(mid: int, request: Request, db: Session = Depends(get_db)):
    m = db.query(MediaItem).filter(MediaItem.id == mid).first()
    c = m and db.get(Clinic, m.clinic_id)
    if not m or not m.blob or not c or c.status != "active":
        raise HTTPException(404, "Not found.")
    data, total = m.blob, len(m.blob)
    headers = {"Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400"}
    rng = request.headers.get("range", "")
    if rng.startswith("bytes="):            # browsers ask for video in pieces so it can be skipped through
        try:
            a, _, b = rng[6:].partition("-")
            start, end = int(a or 0), min(int(b) if b else total - 1, total - 1)
            if start > end or start >= total:
                raise ValueError
            return Response(data[start:end + 1], status_code=206, media_type=m.mime, headers={**headers, "Content-Range": f"bytes {start}-{end}/{total}"})
        except ValueError:
            pass
    return Response(data, media_type=m.mime, headers=headers)
