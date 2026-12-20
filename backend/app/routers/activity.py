import json
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import clinic_admin_only
from ..models import Activity, Attendance, CaseEvent, Encounter, InventoryItem, Product, StockAdjustment, User, role_list

router = APIRouter(prefix="/activity", tags=["activity"])


def _item(a):
    return {"id": a.id, "user_id": a.user_id, "user_name": a.user_name, "role": a.role, "module": a.module, "action": a.action,
            "summary": a.summary, "details": json.loads(a.details) if a.details else None, "created_at": a.created_at.isoformat()}


@router.get("")
def feed(module: str | None = None, user_id: int | None = None, limit: int = 200, admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    q = db.query(Activity).filter(Activity.clinic_id == admin.clinic_id)
    if module:
        q = q.filter(Activity.module == module)
    if user_id:
        q = q.filter(Activity.user_id == user_id)
    return {"last_seen": admin.last_seen_activity_id or 0, "items": [_item(a) for a in q.order_by(Activity.id.desc()).limit(min(limit, 500))]}


@router.get("/unread")
def unread(admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    q = db.query(Activity).filter(Activity.clinic_id == admin.clinic_id, Activity.id > (admin.last_seen_activity_id or 0), Activity.user_id != admin.id)
    return {"count": q.count(), "latest": [_item(a) for a in q.order_by(Activity.id.desc()).limit(5)]}


@router.post("/seen")
def seen(admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    admin.last_seen_activity_id = db.query(func.coalesce(func.max(Activity.id), 0)).filter(Activity.clinic_id == admin.clinic_id).scalar()
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ the audit trail: everything every member of staff does, in one timeline
CASE_STEP = {"opened": "patient received", "registered": "patient registered and assigned to a doctor", "doctor_confirmed": "doctor confirmed and called the patient", "nurse_assigned": "nurse, room and bed assigned",
             "lab_started": "lab test started", "lab_completed": "lab test completed", "returned_to_doctor": "results returned to the doctor", "forwarded_to_pharmacy": "sent to the pharmacy",
             "dispensed": "drugs dispensed and sold", "prescription_cancelled": "drug not supplied", "charge_added": "item added to the bill", "billed": "bill generated", "payment": "payment received", "closed": "case completed"}
SOURCE_AREAS = ("journey", "stock", "attendance")      # areas that come from records other than the activity log


def _iso(d):
    return d.isoformat() if d else None


def _parse(text):
    if not text:
        return None
    try:
        v = json.loads(text)
        return v if isinstance(v, dict) else {"note": str(v)}
    except ValueError:
        return {"note": text}


@router.get("/trail")
def audit_trail(start: str | None = None, end: str | None = None, user_id: int | None = None, role: str | None = None, area: str | None = None, q: str | None = None,
                before: str | None = None, limit: int = 100, admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """The audit trail. It combines, newest first: the activity log (every change staff make in every area), each step of every patient journey, every stock movement,
    and clock-ins and clock-outs. Each entry names the person, their role, the area, what happened and when. Nothing here can be edited or deleted."""
    cid = admin.clinic_id
    limit = max(10, min(limit, 500))
    try:
        lo = datetime.strptime(start, "%Y-%m-%d") if start else None
        hi = datetime.strptime(end, "%Y-%m-%d") + timedelta(days=1) if end else None
        if before:
            cut = datetime.fromisoformat(before)
            hi = min(hi, cut) if hi else cut
    except ValueError:
        raise HTTPException(422, "Enter real dates.")
    users = db.query(User).filter(User.clinic_id == cid).all()
    by_id, by_name = {u.id: u for u in users}, {u.full_name: u for u in users}
    who = None                                                   # the people the filters allow (None means everyone)
    if role:
        who = {u.id for u in users if role in role_list(u)}
    if user_id:
        who = {user_id} if who is None or user_id in who else set()
    names = {by_id[i].full_name for i in who if i in by_id} if who is not None else None
    per = limit * 5 if q else limit
    out = []

    def span(query, col):
        if lo:
            query = query.filter(col >= lo)
        if hi:
            query = query.filter(col < hi)
        return query

    if not area or area not in SOURCE_AREAS:                      # the activity log
        aq = span(db.query(Activity).filter(Activity.clinic_id == cid), Activity.created_at)
        if area:
            aq = aq.filter(Activity.module == area)
        if who is not None:
            aq = aq.filter(Activity.user_id.in_(who or {0}))
        for a in aq.order_by(Activity.id.desc()).limit(per):
            out.append({"id": f"a{a.id}", "seq": a.id, "source": "activity", "at": _iso(a.created_at), "user_id": a.user_id, "user_name": a.user_name, "role": a.role, "area": a.module, "action": a.action,
                        "summary": a.summary, "details": _parse(a.details)})
    if not area or area == "journey":                             # each step of each patient's journey
        cq = span(db.query(CaseEvent).filter(CaseEvent.clinic_id == cid), CaseEvent.created_at)
        if who is not None:
            cq = cq.filter(CaseEvent.user_id.in_(who or {0}))
        evs = cq.order_by(CaseEvent.id.desc()).limit(per).all()
        cases = {e.id: e.case_no for e in db.query(Encounter).filter(Encounter.clinic_id == cid, Encounter.id.in_({x.encounter_id for x in evs} or {0}))}
        for e in evs:
            out.append({"id": f"j{e.id}", "seq": 0, "source": "journey", "at": _iso(e.created_at), "user_id": e.user_id, "user_name": e.user_name, "role": e.role, "area": "journey", "action": e.kind,
                        "summary": f"Case {cases.get(e.encounter_id, e.encounter_id)}: {CASE_STEP.get(e.kind, (e.kind or '').replace('_', ' '))}", "details": _parse(e.details)})
    if not area or area == "stock":                               # every movement of stock
        sq = span(db.query(StockAdjustment).filter(StockAdjustment.clinic_id == cid), StockAdjustment.created_at)
        if names is not None:
            sq = sq.filter(StockAdjustment.user_name.in_(names or {""}))
        moves = sq.order_by(StockAdjustment.id.desc()).limit(per).all()
        model = Product if admin.clinic.clinic_class == "P" else InventoryItem
        items = {i.id: i.name for i in db.query(model).filter(model.clinic_id == cid, model.id.in_({m.item_id for m in moves} or {0}))}
        for m in moves:
            u = by_name.get(m.user_name)
            out.append({"id": f"s{m.id}", "seq": 0, "source": "stock", "at": _iso(m.created_at), "user_id": u.id if u else None, "user_name": m.user_name, "role": str(u.role) if u else None, "area": "stock", "action": m.kind,
                        "summary": f"Stock {m.kind}: {'+' if (m.change or 0) > 0 else ''}{(m.change or 0):g} {items.get(m.item_id, 'item')}", "details": {"stock_id": m.stock_no, "before": m.before, "after": m.after, "reason": m.reason}})
    if not area or area == "attendance":                          # clock-ins and clock-outs
        tq = span(db.query(Attendance).filter(Attendance.clinic_id == cid), Attendance.clock_in)
        if who is not None:
            tq = tq.filter(Attendance.user_id.in_(who or {0}))
        for t in tq.order_by(Attendance.id.desc()).limit(per):
            u = by_id.get(t.user_id)
            for when, what in ((t.clock_in, "clocked in"), (t.clock_out, "clocked out")):
                if when and (not lo or when >= lo) and (not hi or when < hi):
                    out.append({"id": f"t{t.id}{what[8]}", "seq": 0, "source": "attendance", "at": _iso(when), "user_id": t.user_id, "user_name": t.user_name, "role": str(u.role) if u else None, "area": "attendance",
                                "action": what.replace(" ", "_"), "summary": f"{t.user_name} {what} at the clinic" + (f" ({round(t.distance_m)} m from the clinic location)" if what == "clocked in" and t.distance_m is not None else ""), "details": None})
    if q:
        needle = q.strip().lower()
        out = [e for e in out if needle in f"{e['user_name']} {e['summary']} {e['area']} {e['action']} {e['role'] or ''}".lower()]
    out.sort(key=lambda e: e["at"], reverse=True)
    more = len(out) > limit
    out = out[:limit]
    areas = sorted({m for (m,) in db.query(Activity.module).filter(Activity.clinic_id == cid).distinct() if m} | set(SOURCE_AREAS))
    return {"items": out, "next": out[-1]["at"] if more and out else None, "areas": areas, "last_seen": admin.last_seen_activity_id or 0}
