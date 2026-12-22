import json
from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Body, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session
from ..activity import log
from ..config import settings
from ..database import get_db
from ..deps import clinic_admin_only, clinic_member
from ..emailer import send_account_activation
from sqlalchemy import func
from ..roles import MONEY_ROLES
from ..models import (Activity, Appointment, Encounter, Product, Sale, SaleLine, StockBatch, ImagingOrder, InventoryItem, Invoice, LabOrder, LeaveRequest, Expense, Patient, Payment,
                      Prescription, User, Visit)
from ..models import role_list
from ..roles import DEFAULT_ROLES, ROLE_LABELS, desc_for, enabled_roles, extra_roles, label_for, module_level, custom_roles
from .. import geo
from ..security import new_link_token

router = APIRouter(prefix="/clinic", tags=["clinic"])

PROFILE_FIELDS = ["name", "registration_number", "license_number", "email", "phone", "website", "po_box", "description"]    # what the admin can type
LOCATION_FIELDS = ["address", "city", "district", "country"]       # never typed: they come from the position the admin approves


def _clinic(c):
    d = {k: getattr(c, k) for k in ["id", "code", "clinic_class", "status", "latitude", "longitude"] + PROFILE_FIELDS + LOCATION_FIELDS}
    d["location_set"] = c.latitude is not None and c.longitude is not None
    d["location_accuracy_m"] = round(c.location_accuracy_m) if c.location_accuracy_m is not None else None
    d["location_set_at"] = c.location_set_at.isoformat() if c.location_set_at else None
    d["location_set_by"] = c.location_set_by
    d["clock_radius_m"] = c.clock_radius_m or 10
    d["badge"] = c.badge
    d["approved_at"] = c.approved_at.isoformat() if c.approved_at else None
    return d


@router.get("/profile")
def profile(user: User = Depends(clinic_member)):
    return _clinic(user.clinic)


def _coord(v, lo, hi, name):
    if v is None or str(v).strip() == "":
        return None
    try:
        x = float(v)
    except (TypeError, ValueError):
        raise HTTPException(400, f"{name} must be a number.")
    if not lo <= x <= hi:
        raise HTTPException(400, f"{name} must be between {lo:g} and {hi:g}.")
    return round(x, 6)


@router.patch("/profile")
def update_profile(payload: dict = Body(...), user: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """The clinic's typed details. The location is not here: it can only be set by detecting the device's position (POST /clinic/location)."""
    c = user.clinic
    for k in PROFILE_FIELDS:
        if k in payload and (k != "name" or payload[k]):
            setattr(c, k, payload[k] or None)
    log(db, user, "settings", "updated", f"{user.full_name} updated the clinic profile", {k: payload[k] for k in PROFILE_FIELDS if k in payload})
    db.commit()
    return _clinic(c)


BADGE_TYPES = ("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")
BADGE_MAX = 300_000                                         # characters; the website shrinks the picture to about 256 pixels first, so this is generous


@router.put("/badge")
def set_badge(payload: dict = Body(...), user: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """The clinic's badge (logo). It replaces the ClinicPro name and icon at the top left of every account of this clinic or pharmacy."""
    img = payload.get("image") or ""
    if not isinstance(img, str) or not img.startswith(BADGE_TYPES):
        raise HTTPException(422, "Choose a PNG, JPG or WebP picture for the badge.")
    if len(img) > BADGE_MAX:
        raise HTTPException(413, "That picture is too large. Choose a smaller one.")
    user.clinic.badge = img
    log(db, user, "settings", "updated", f"{user.full_name} changed the {'pharmacy' if user.clinic.clinic_class == 'P' else 'clinic'} badge")
    db.commit()
    return {"badge": user.clinic.badge}


@router.delete("/badge")
def remove_badge(user: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    user.clinic.badge = None
    log(db, user, "settings", "updated", f"{user.full_name} removed the badge")
    db.commit()
    return {"badge": None}


def _detected(payload):
    """The position the browser reported: latitude, longitude and how exact it is. A position that is not exact enough is refused."""
    lat, lng = _coord(payload.get("latitude"), -90, 90, "Latitude"), _coord(payload.get("longitude"), -180, 180, "Longitude")
    if lat is None or lng is None:
        raise HTTPException(400, "Your position was not received. Press Use my location and allow location access.")
    try:
        acc = float(payload.get("accuracy"))
    except (TypeError, ValueError):
        raise HTTPException(400, "Your device did not say how exact the position is. Press Use my location again.")
    if acc > geo.MAX_ACCURACY_M:
        raise HTTPException(422, f"Your position is only accurate to about {round(acc)} m. For the exact location, press Use my location again from a phone with GPS turned on, standing at the pharmacy or clinic.")
    return lat, lng, acc


@router.post("/location/preview")
def location_preview(payload: dict = Body(...), user: User = Depends(clinic_admin_only)):
    """Shows what the system works out from the detected position, so the admin can check it before approving it."""
    lat, lng, acc = _detected(payload)
    found = geo.reverse_geocode(lat, lng)
    return {"latitude": lat, "longitude": lng, "accuracy_m": round(acc), "found": bool(found), **(found or {"address": None, "city": None, "district": None, "country": None})}


@router.post("/location")
def set_location(payload: dict = Body(...), user: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """The admin approves the detected position. The address, town, district and country are filled in from it, not typed."""
    c = user.clinic
    lat, lng, acc = _detected(payload)
    found = geo.reverse_geocode(lat, lng)
    had = c.latitude is not None
    c.latitude, c.longitude = lat, lng
    c.location_accuracy_m, c.location_set_at, c.location_set_by = acc, datetime.utcnow(), user.full_name
    if found:
        for k in LOCATION_FIELDS:
            setattr(c, k, found.get(k))
    log(db, user, "settings", "updated", f"{user.full_name} {'changed' if had else 'set'} the location of the {'pharmacy' if c.clinic_class == 'P' else 'clinic'} using their device's position",
        {"latitude": lat, "longitude": lng, "accuracy_m": round(acc), "address_found": bool(found)})
    db.commit()
    return {**_clinic(c), "address_found": bool(found)}


@router.patch("/clock-radius")
def set_clock_radius(payload: dict = Body(...), user: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """How close to the saved point staff must be to clock in. 10 metres by default; the admin can allow more for a large site."""
    try:
        r = float(payload.get("radius_m"))
    except (TypeError, ValueError):
        raise HTTPException(422, "Enter the radius in metres.")
    if not 5 <= r <= 100:
        raise HTTPException(422, "The clock-in radius must be between 5 and 100 metres.")
    c = user.clinic
    old = c.clock_radius_m or 10
    c.clock_radius_m = round(r)
    log(db, user, "settings", "updated", f"{user.full_name} changed the clock-in radius from {old:g} m to {r:g} m", {"radius_m": r})
    db.commit()
    return _clinic(c)


@router.post("/location/refresh-address")
def refresh_address(user: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """Looks the address up again from the saved position (for when the lookup service was unreachable when the location was saved)."""
    c = user.clinic
    if c.latitude is None or c.longitude is None:
        raise HTTPException(400, "The location has not been set yet.")
    found = geo.reverse_geocode(c.latitude, c.longitude)
    if not found:
        raise HTTPException(503, "The address lookup service could not be reached. Try again in a moment.")
    for k in LOCATION_FIELDS:
        setattr(c, k, found.get(k))
    db.commit()
    return {**_clinic(c), "address_found": True}


@router.get("/roles")
def roles(user: User = Depends(clinic_member)):
    cls = user.clinic.clinic_class
    return [{"value": r, "label": label_for(r, cls), "description": desc_for(r, cls)} for r in enabled_roles(user.clinic)]


@router.get("/role-settings")
def role_settings(admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """Default roles (always on) and the custom roles the admin can switch on (none defined yet), with how many people hold each."""
    c = admin.clinic
    on, cls = enabled_roles(c), c.clinic_class
    staff_all = db.query(User).filter(User.clinic_id == c.id).all()
    people = lambda r: sum(1 for u in staff_all if r in role_list(u))        # everyone who holds the role, as their main role or one of their other roles
    row = lambda r, default: {"value": r, "label": label_for(r, cls), "description": desc_for(r, cls), "default": default,
                              "enabled": r in on, "people": people(r)}
    return {"defaults": [row(r, True) for r in DEFAULT_ROLES] if cls != "P" else [],
            "custom": [row(r, False) for r in custom_roles(cls)]}


class RolesIn(BaseModel):
    extra_roles: list[str]


@router.put("/role-settings")
def save_role_settings(body: RolesIn, admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    c = admin.clinic
    allowed = custom_roles(c.clinic_class)
    bad = [r for r in body.extra_roles if r not in allowed]
    if bad:
        raise HTTPException(400, f"{ROLE_LABELS.get(bad[0], bad[0])} is not an available custom role.")
    keep = [r for r in allowed if r in body.extra_roles]
    for r in allowed:
        if r not in keep and any(r in role_list(u) for u in db.query(User).filter(User.clinic_id == c.id)):
            raise HTTPException(400, f"{ROLE_LABELS[r]} still has staff. Change or delete those accounts before switching the role off.")
    before = extra_roles(c)
    c.extra_roles = json.dumps(keep)
    if keep != before:
        log(db, admin, "settings", "updated", f"{admin.full_name} changed the custom roles to: {', '.join(ROLE_LABELS[r] for r in keep) or 'none'}", {"extra_roles": keep})
    db.commit()
    return role_settings(admin, db)


@router.get("/staff")
def staff(role: str | None = None, user: User = Depends(clinic_member), db: Session = Depends(get_db)):
    q = db.query(User).filter(User.clinic_id == user.clinic_id, User.is_active.is_(True))
    rows = [u for u in q.order_by(User.full_name) if not role or u.role == role]      # a person with several roles is found under each of them
    return [{"id": u.id, "full_name": u.full_name, "role": str(u.role), "roles": role_list(u)} for u in rows]


def _urow(u: User):
    state = "locked" if u.locked_at else "active" if u.is_active else ("pending" if not u.password_hash else "inactive")
    roles = role_list(u)
    return {"id": u.id, "full_name": u.full_name, "email": u.email, "phone": u.phone, "role": str(u.role), "roles": roles, "qualification": u.qualification, "job_title": u.job_title, "discount_pct": u.discount_pct or 0,
            "role_label": " + ".join(label_for(r, u.clinic.clinic_class) for r in roles), "state": state, "failed_logins": u.failed_logins or 0,
            "created_at": u.created_at.isoformat() if u.created_at else None}


@router.get("/users")
def list_users(user: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    return [_urow(u) for u in db.query(User).filter(User.clinic_id == user.clinic_id).order_by(User.id)]


class UserIn(BaseModel):
    full_name: str = Field(min_length=2)
    email: EmailStr
    phone: str | None = None
    role: str
    qualification: str | None = None
    job_title: str | None = None
    discount_pct: float | None = Field(default=None, ge=0, le=100)
    extra_roles: list[str] = []       # a person can hold more than one role; their sidebars are combined


def _check_role(clinic, role):
    if role not in enabled_roles(clinic):
        raise HTTPException(400, f"{ROLE_LABELS.get(role, role)} is not switched on for this clinic. Turn it on under Staff > Roles first.")


def _check_roles(clinic, roles):
    """The main role first, then any extra roles. Every one must be switched on for the clinic; only the main role can be admin."""
    for i, r in enumerate(roles):
        _check_role(clinic, r)
        if r == "admin" and i > 0:
            raise HTTPException(400, "Admin can only be a person's main role.")
    if len(set(roles)) != len(roles):
        raise HTTPException(400, "A role was chosen twice.")


def _own(db, admin, uid) -> User:
    u = db.query(User).filter(User.id == uid, User.clinic_id == admin.clinic_id).first()
    if not u:
        raise HTTPException(404, "User not found.")
    return u


@router.post("/users", status_code=201)
def create_user(body: UserIn, admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    _check_roles(admin.clinic, [body.role, *body.extra_roles])
    email = body.email.lower()
    if db.query(User).filter(User.clinic_id == admin.clinic_id, User.email == email).first():
        raise HTTPException(400, "Someone at this clinic already uses that email.")
    u = User(clinic_id=admin.clinic_id, full_name=body.full_name, email=email, phone=body.phone, role=body.role, extra_roles=json.dumps(body.extra_roles), qualification=(body.qualification or "").strip() or None, job_title=(body.job_title or "").strip() or None, discount_pct=body.discount_pct or 0,
             is_active=False, activation_token=new_link_token(),
             token_expires=datetime.utcnow() + timedelta(days=settings.INVITE_DAYS))
    db.add(u)
    log(db, admin, "staff", "created", f"{admin.full_name} added {u.full_name} as {label_for(body.role, admin.clinic.clinic_class)}", {"email": email, "role": body.role})
    db.commit()
    mail = send_account_activation(db, u, admin.clinic)
    return {**_urow(u), "email": mail}


@router.patch("/users/{uid}")
def update_user(uid: int, payload: dict = Body(...), admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    u = _own(db, admin, uid)
    if "roles" in payload or ("role" in payload and payload["role"] != u.role):
        roles = [r for r in (payload.get("roles") or [payload["role"]]) if r]
        if not roles:
            raise HTTPException(422, "Choose at least one role.")
        if u.id == admin.id and roles[0] != "admin":
            raise HTTPException(400, "You cannot change your own main role.")
        _check_roles(admin.clinic, roles)
        u.role, u.extra_roles = roles[0], json.dumps(roles[1:])
    if payload.get("full_name"):
        u.full_name = payload["full_name"]
    if "phone" in payload:
        u.phone = payload["phone"] or None
    for k in ("qualification", "job_title"):
        if k in payload:
            setattr(u, k, (payload[k] or "").strip() or None)
    if "discount_pct" in payload:                       # a seller's discount permission, 0 to 100 percent
        try:
            u.discount_pct = min(100.0, max(0.0, float(payload["discount_pct"] or 0)))
        except (TypeError, ValueError):
            raise HTTPException(422, "The discount must be a number between 0 and 100.")
    log(db, admin, "staff", "updated", f"{admin.full_name} edited the account of {u.full_name}", {k: payload[k] for k in ("full_name", "phone", "role", "roles", "qualification", "job_title", "discount_pct") if k in payload})
    db.commit()
    return _urow(u)


@router.post("/users/{uid}/toggle")
def toggle_user(uid: int, admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    u = _own(db, admin, uid)
    if u.id == admin.id:
        raise HTTPException(400, "You cannot deactivate your own account.")
    if u.role not in ROLE_LABELS:
        raise HTTPException(400, "This role no longer exists. Change their role first.")
    if not u.is_active and not u.password_hash:
        raise HTTPException(400, "This person has not approved their account by email yet. Resend the activation link instead.")
    u.is_active = not u.is_active
    log(db, admin, "staff", "activated" if u.is_active else "deactivated", f"{admin.full_name} {'reactivated' if u.is_active else 'deactivated'} {u.full_name}", {"role": u.role})
    db.commit()
    return _urow(u)


@router.post("/users/{uid}/unlock")
def unlock_user(uid: int, admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """Unlocks an account that was locked after three wrong passwords."""
    u = _own(db, admin, uid)
    u.failed_logins, u.locked_at = 0, None
    log(db, admin, "staff", "unlocked", f"{admin.full_name} unlocked the account of {u.full_name}")
    db.commit()
    return _urow(u)


@router.post("/users/{uid}/resend")
def resend_user(uid: int, admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    u = _own(db, admin, uid)
    u.activation_token = new_link_token()
    u.token_expires = datetime.utcnow() + timedelta(days=settings.INVITE_DAYS)
    db.commit()
    return {"ok": True, "email": send_account_activation(db, u, admin.clinic)}


@router.delete("/users/{uid}")
def delete_user(uid: int, admin: User = Depends(clinic_admin_only), db: Session = Depends(get_db)):
    u = _own(db, admin, uid)
    if u.id == admin.id:
        raise HTTPException(400, "You cannot delete your own account.")
    db.query(LeaveRequest).filter(LeaveRequest.staff_id == uid).delete()
    log(db, admin, "staff", "deleted", f"{admin.full_name} deleted the account of {u.full_name}", {"role": u.role, "email": u.email})
    db.delete(u)
    db.commit()
    return {"ok": True}


@router.get("/dashboard")
def dashboard(user: User = Depends(clinic_member), db: Session = Depends(get_db)):
    cid, cls = user.clinic_id, user.clinic.clinic_class
    can = lambda m: module_level(cls, user.role, m)
    now = datetime.utcnow()
    today, start = now.strftime("%Y-%m-%d"), now.replace(hour=0, minute=0, second=0, microsecond=0)
    count = lambda model, *f: db.query(model).filter(model.clinic_id == cid, *f).count()
    total = lambda col, model, *f: float(db.query(func.coalesce(func.sum(col), 0)).filter(model.clinic_id == cid, *f).scalar() or 0)
    out = {}
    if cls == "P":
        return _pharmacy_dashboard(db, user, start)
    if can("patients"):
        out["patients"] = count(Patient)
    if can("appointments"):
        rows = db.query(Appointment).filter(Appointment.clinic_id == cid, Appointment.scheduled_at.like(f"{today}%")).order_by(Appointment.scheduled_at).all()
        names = {p.id: p.full_name for p in db.query(Patient).filter(Patient.clinic_id == cid)}
        fmt = lambda xs: [{"id": a.id, "time": (a.scheduled_at or "")[11:16], "patient_name": names.get(a.patient_id),
                           "doctor_name": a.doctor_name, "reason": a.reason, "status": a.status} for a in xs]
        out["appointments_today"] = len(rows)
        out["checked_in"] = sum(1 for a in rows if a.status == "checked_in")
        out["today_list"] = fmt(rows[:8])
        if user.role == "doctor":
            mine = [a for a in rows if a.doctor_name == user.full_name]
            out["my_appointments"], out["my_list"] = len(mine), fmt(mine[:8])
    if can("visits"):
        out["visits_today"] = count(Visit, Visit.created_at >= start)
    if can("lab"):
        out["lab_open"] = count(LabOrder, LabOrder.status != "completed")
        out["lab_completed"] = count(LabOrder, LabOrder.status == "completed")
    if can("pharmacy"):
        out["rx_pending"] = count(Prescription, Prescription.status == "pending")
        out["rx_dispensed"] = count(Prescription, Prescription.status == "dispensed")
    if can("inventory"):
        low = db.query(InventoryItem).filter(InventoryItem.clinic_id == cid, InventoryItem.reorder_level.isnot(None),
                                             InventoryItem.quantity <= InventoryItem.reorder_level)
        out["stock_items"] = count(InventoryItem)
        out["low_stock"] = low.count()
        out["low_list"] = [{"id": i.id, "name": i.name, "quantity": i.quantity, "unit": i.unit, "reorder_level": i.reorder_level} for i in low.limit(8)]
    if can("imaging"):
        out["imaging_open"] = count(ImagingOrder, ImagingOrder.status != "reported")
        out["imaging_reported"] = count(ImagingOrder, ImagingOrder.status == "reported")
    if can("billing") or can("accounts"):
        out["invoices_unpaid"] = count(Invoice, Invoice.status != "paid")
    if user.role in ("admin", "accountant") and can("billing"):
        out["collected"] = total(Invoice.paid, Invoice)
        out["outstanding"] = total(Invoice.amount, Invoice) - out["collected"]
    if user.role in ("admin", "accountant", "pharmacist") and can("billing"):
        out["payments_today"] = total(Payment.amount, Payment, Payment.created_at >= start)
    if user.role in MONEY_ROLES:
        out["wallet_balance"] = user.clinic.wallet_balance or 0
    if user.role == "admin":
        out["alerts"] = count(Activity, Activity.id > (user.last_seen_activity_id or 0), Activity.user_id != user.id)
    if can("accounts") and user.role in ("admin", "accountant"):
        out["expenses_total"] = total(Expense.amount, Expense)
    if can("cases"):
        stage = lambda s: count(Encounter, Encounter.stage == s)
        out["cases_with_doctor"], out["cases_back"], out["cases_lab"] = stage("with_doctor"), stage("back_to_doctor"), stage("at_lab")
        out["cases_pharmacy"], out["cases_unpaid"] = stage("at_pharmacy"), stage("awaiting_payment")
        out["cases_done_today"] = count(Encounter, Encounter.stage == "completed", Encounter.closed_at >= start)
    if can("hr"):
        out["leave_pending"] = count(LeaveRequest, LeaveRequest.status == "pending")
        out["on_leave"] = count(LeaveRequest, LeaveRequest.status == "approved", LeaveRequest.start_date <= today, LeaveRequest.end_date >= today)
    if user.role == "admin":
        out["staff"] = count(User)
        out["staff_pending"] = count(User, User.is_active.is_(False))
    from ..opsflow import dashboard_numbers
    out.update(dashboard_numbers(db, user))
    if can("labwork") or can("clinical"):          # the doctor's and the laboratory's own numbers: lab workflow stages, critical results, follow-ups due
        from .labwork import dashboard_extra as lab_numbers
        out.update(lab_numbers(db, user))
    return out


def _pharmacy_dashboard(db, user, start):
    cid, admin = user.clinic_id, user.role == "admin"
    today = start.strftime("%Y-%m-%d")
    soon = (start + timedelta(days=90)).strftime("%Y-%m-%d")
    q = db.query(Sale).filter(Sale.clinic_id == cid, Sale.status == "completed", Sale.created_at >= start)
    if not admin:
        q = q.filter(Sale.sold_by_id == user.id)
    sales = q.all()
    out = {"sales_today": len(sales), "revenue_today": sum(s.total or 0 for s in sales)}
    if not admin:
        ids = [s.id for s in sales] or [0]
        out["items_today"] = float(db.query(func.coalesce(func.sum(SaleLine.quantity), 0)).filter(SaleLine.sale_id.in_(ids)).scalar() or 0)
    else:
        month = db.query(Sale).filter(Sale.clinic_id == cid, Sale.status == "completed", Sale.created_at >= start.replace(day=1)).all()
        out["revenue_month"] = sum(s.total or 0 for s in month)
        out["staff"] = db.query(User).filter(User.clinic_id == cid).count()
        out["wallet_balance"] = user.clinic.wallet_balance or 0
        out["alerts"] = db.query(Activity).filter(Activity.clinic_id == cid, Activity.id > (user.last_seen_activity_id or 0), Activity.user_id != user.id).count()
    products = db.query(Product).filter(Product.clinic_id == cid).all()
    totals, expired, expiring, value = {}, 0, 0, 0.0
    for b in db.query(StockBatch).filter(StockBatch.clinic_id == cid, StockBatch.quantity > 0):
        value += (b.quantity or 0) * (b.cost_price or 0)
        if b.expiry_date and b.expiry_date < today:
            expired += 1
        else:
            totals[b.product_id] = totals.get(b.product_id, 0) + b.quantity
            if b.expiry_date and b.expiry_date <= soon:
                expiring += 1
    low = [p for p in products if p.reorder_level is not None and totals.get(p.id, 0) <= p.reorder_level]
    out.update({"products": len(products), "low_stock": len(low), "expiring_soon": expiring, "expired_batches": expired,
                "low_list": [{"id": p.id, "name": p.name, "quantity": totals.get(p.id, 0), "unit": p.unit, "reorder_level": p.reorder_level} for p in low[:8]]})
    if admin:
        out["stock_value"] = value
    from .phops import dashboard_extra
    out.update(dashboard_extra(db, user))
    return out
