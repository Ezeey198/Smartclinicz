"""Attendance: everyone clocks in from the clinic. The phone's position must be within the clinic's clock-in radius (10 metres unless the admin sets another)
of the exact point the admin saved, and the phone must be able to prove it: a reading too vague to tell is refused, not guessed.

Rules, in order: the clinic has a saved point; the phone sent a fresh position; the position is exact enough (within 15 m, or the radius if that is larger);
the distance to the saved point is within the radius; the person is not already clocked in."""
import math
import time
from datetime import datetime, timedelta
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session
from ..activity import log
from ..database import get_db
from ..deps import clinic_admin_only, clinic_member
from ..models import Attendance

router = APIRouter(prefix="/attendance", tags=["attendance"])
DEFAULT_RADIUS_M = 10
MIN_ACCURACY_M = 15        # a reading must be at least this exact (or as exact as the radius, if that is larger)
MAX_AGE_S = 120            # a position older than this is not "here and now"


def radius_of(c):
    return float(c.clock_radius_m or DEFAULT_RADIUS_M)


def metres(lat1, lon1, lat2, lon2):
    """Distance between two points on the earth (haversine)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(a))


def _place(c):
    return "pharmacy" if c.clinic_class == "P" else "clinic"


def _row(a):
    return {"id": a.id, "user_id": a.user_id, "user_name": a.user_name, "clock_in": a.clock_in.isoformat(), "clock_out": a.clock_out.isoformat() if a.clock_out else None,
            "distance_m": round(a.distance_m or 0, 1), "accuracy_m": round(a.accuracy_m) if a.accuracy_m is not None else None}


def _open(db, user):
    return db.query(Attendance).filter(Attendance.user_id == user.id, Attendance.clock_out.is_(None)).order_by(Attendance.id.desc()).first()


def _reading(c, payload):
    """Checks the position the phone sent against the clinic's saved point. Returns (lat, lng, accuracy, distance); raises a plain-language error when it cannot be accepted."""
    if c.latitude is None or c.longitude is None:
        raise HTTPException(400, f"The {_place(c)} admin has not saved the exact location yet, so attendance cannot be taken.")
    try:
        lat, lng = float(payload["latitude"]), float(payload["longitude"])
        acc = float(payload["accuracy"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(422, "Your position was not sent. Allow location access (with precise location on) and try again.")
    if not (-90 <= lat <= 90 and -180 <= lng <= 180) or acc <= 0:
        raise HTTPException(422, "Your phone sent an invalid position. Turn GPS on and try again.")
    ts = payload.get("timestamp")
    if ts is not None:
        try:
            if time.time() - float(ts) / 1000 > MAX_AGE_S:
                raise HTTPException(400, "That position is out of date. Press the button again to take a fresh one.")
        except (TypeError, ValueError):
            pass
    radius = radius_of(c)
    limit = max(MIN_ACCURACY_M, radius)
    if acc > limit:
        raise HTTPException(400, f"Your phone could only find your position to within {acc:.0f} m, but {limit:.0f} m is needed to tell if you are inside the {radius:.0f} m clock-in area. Go outside or near a window, turn GPS (high accuracy) on, wait a few seconds and try again.")
    d = metres(lat, lng, c.latitude, c.longitude)
    if d > radius:
        raise HTTPException(400, f"You are about {d:.0f} m from the exact point of the {_place(c)}. You must be within {radius:.0f} m to clock in.")
    return lat, lng, acc, d


@router.get("/status")
def status(user=Depends(clinic_member), db: Session = Depends(get_db)):
    c = user.clinic
    a = _open(db, user)
    return {"clocked_in": bool(a), "since": a.clock_in.isoformat() if a else None, "location_set": c.latitude is not None and c.longitude is not None, "radius_m": radius_of(c),
            "needed_accuracy_m": max(MIN_ACCURACY_M, radius_of(c))}


@router.post("/check")
def check(payload: dict = Body(...), user=Depends(clinic_member)):
    """Shows how far this phone is from the clinic's exact point, without clocking in. For testing, and so staff can see why a clock-in would be refused."""
    c = user.clinic
    if c.latitude is None or c.longitude is None:
        raise HTTPException(400, f"The {_place(c)} admin has not saved the exact location yet.")
    try:
        lat, lng, acc = float(payload["latitude"]), float(payload["longitude"]), float(payload["accuracy"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(422, "Your position was not sent. Allow location access and try again.")
    d, radius = metres(lat, lng, c.latitude, c.longitude), radius_of(c)
    exact = acc <= max(MIN_ACCURACY_M, radius)
    return {"distance_m": round(d, 1), "accuracy_m": round(acc), "radius_m": radius, "inside": d <= radius, "exact_enough": exact, "would_be_accepted": exact and d <= radius}


@router.post("/clock-in")
def clock_in(payload: dict = Body(...), user=Depends(clinic_member), db: Session = Depends(get_db)):
    c = user.clinic
    lat, lng, acc, d = _reading(c, payload)
    if _open(db, user):
        raise HTTPException(400, "You are already clocked in.")
    a = Attendance(clinic_id=user.clinic_id, user_id=user.id, user_name=user.full_name, latitude=lat, longitude=lng, distance_m=d, accuracy_m=acc)
    db.add(a)
    log(db, user, "attendance", "clock_in", f"{user.full_name} clocked in at the {_place(c)}", {"distance_m": round(d, 1), "accuracy_m": round(acc), "radius_m": radius_of(c)})
    db.commit()
    return _row(a)


@router.post("/clock-out")
def clock_out(user=Depends(clinic_member), db: Session = Depends(get_db)):
    a = _open(db, user)
    if not a:
        raise HTTPException(400, "You are not clocked in.")
    a.clock_out = datetime.utcnow()
    log(db, user, "attendance", "clock_out", f"{user.full_name} clocked out")
    db.commit()
    return _row(a)


@router.get("")
def report(days: int = 14, admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    since = datetime.utcnow() - timedelta(days=min(max(days, 1), 120))
    rows = db.query(Attendance).filter(Attendance.clinic_id == admin.clinic_id, Attendance.clock_in >= since).order_by(Attendance.id.desc()).limit(1000).all()
    return [_row(a) for a in rows]
