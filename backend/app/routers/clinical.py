"""The doctor's clinical record of a patient: medical history, clinical notes, diagnoses, treatment plans, referrals, follow-ups and discharge.
Principles from the clinic document: records name the person who made them; a signed record is final (it can only be corrected by an addendum);
nothing is ever deleted; and only users who may write the clinical module (the doctor and the clinic admin) can change anything."""
from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from ..activity import log
from ..database import get_db
from ..deps import module_guard
from ..models import (Appointment, ClinicalNote, Diagnosis, DischargeRecord, Encounter, FollowUp, LabCritical, LabOrder, MedicalHistory, Patient, Prescription,
                      Referral, TreatmentPlan)
from ..notify import flush_sms, notify
from ..stockkeeping import next_code
from .records import ser

router = APIRouter(prefix="/clin", tags=["clinical"])
read, write = module_guard("clinical"), module_guard("clinical", write=True)


def _today():
    return datetime.utcnow().strftime("%Y-%m-%d")


def _clean(v):
    return (v or "").strip() or None


def _patient(db, user, pid) -> Patient:
    p = db.query(Patient).filter(Patient.id == pid, Patient.clinic_id == user.clinic_id).first()
    if not p:
        raise HTTPException(404, "Patient not found.")
    return p


def _enc(db, user, eid):
    if not eid:
        return None
    e = db.query(Encounter).filter(Encounter.id == eid, Encounter.clinic_id == user.clinic_id).first()
    if not e:
        raise HTTPException(404, "Case not found.")
    return e


def _own(user, o, field="created_by"):
    """Only the person who made a record, or the clinic admin, changes it."""
    if user.role != "admin" and getattr(o, field, None) not in (None, user.full_name):
        raise HTTPException(403, f"Only {getattr(o, field)} (who wrote this) or the clinic admin can change it.")


# ------------------------------------------------------------------ the whole clinical record of one patient
@router.get("/patient/{pid}")
def record(pid: int, user=Depends(read), db: Session = Depends(get_db)):
    p, cid = _patient(db, user, pid), user.clinic_id
    q = lambda m: db.query(m).filter(m.clinic_id == cid, m.patient_id == pid)
    hist = q(MedicalHistory).first()
    labs = q(LabOrder).order_by(LabOrder.id.desc()).limit(100).all()
    crit = {c.lab_order_id: c for c in q(LabCritical)}
    return {
        "patient": ser(p), "history": ser(hist) if hist else None,
        "notes": [ser(x) for x in q(ClinicalNote).order_by(ClinicalNote.id.desc()).limit(300)],
        "diagnoses": [ser(x) for x in q(Diagnosis).order_by(Diagnosis.id.desc())],
        "plans": [ser(x) for x in q(TreatmentPlan).order_by(TreatmentPlan.id.desc())],
        "referrals": [ser(x) for x in q(Referral).order_by(Referral.id.desc())],
        "followups": [ser(x) for x in q(FollowUp).order_by(FollowUp.id.desc())],
        "discharges": [ser(x) for x in q(DischargeRecord).order_by(DischargeRecord.id.desc())],
        "cases": [{k: v for k, v in ser(e).items() if k != "final_doc"} for e in q(Encounter).order_by(Encounter.id.desc()).limit(50)],
        "labs": [{**ser(x), "critical_id": crit[x.id].id if x.id in crit else None, "critical_acknowledged": bool(x.id in crit and crit[x.id].acknowledged_at)} for x in labs],
        "prescriptions": [ser(x) for x in q(Prescription).order_by(Prescription.id.desc()).limit(100)],
    }


# ------------------------------------------------------------------ medical history
class HistoryIn(BaseModel):
    past_illnesses: str | None = None
    operations: str | None = None
    allergies: str | None = None
    chronic_conditions: str | None = None
    current_medicines: str | None = None
    family_history: str | None = None
    social_history: str | None = None


@router.put("/history/{pid}")
def save_history(pid: int, body: HistoryIn, user=Depends(write), db: Session = Depends(get_db)):
    p = _patient(db, user, pid)
    h = db.query(MedicalHistory).filter(MedicalHistory.clinic_id == user.clinic_id, MedicalHistory.patient_id == pid).first()
    if not h:
        h = MedicalHistory(clinic_id=user.clinic_id, patient_id=pid)
        db.add(h)
    changed = {}
    for k, v in body.model_dump().items():
        v = _clean(v)
        if getattr(h, k) != v:
            changed[k] = {"from": getattr(h, k), "to": v}
            setattr(h, k, v)
    if changed:
        h.updated_by, h.updated_at = user.full_name, datetime.utcnow()
        if "allergies" in changed:
            p.allergies = h.allergies                       # the patient's allergies are the same everywhere in the clinic
        log(db, user, "clinical", "updated", f"{user.full_name} updated the medical history of {p.full_name}", changed)
    db.commit()
    return ser(h)


# ------------------------------------------------------------------ clinical notes (never edited or deleted)
class NoteIn(BaseModel):
    patient_id: int
    encounter_id: int | None = None
    kind: Literal["progress", "observation", "decision", "addendum"] = "progress"
    note: str = Field(min_length=2, max_length=4000)


@router.post("/notes", status_code=201)
def add_note(body: NoteIn, user=Depends(write), db: Session = Depends(get_db)):
    p = _patient(db, user, body.patient_id)
    _enc(db, user, body.encounter_id)
    n = ClinicalNote(clinic_id=user.clinic_id, patient_id=p.id, encounter_id=body.encounter_id, kind=body.kind, note=body.note.strip(), created_by=user.full_name, created_by_id=user.id)
    db.add(n)
    log(db, user, "clinical", "created", f"{user.full_name} wrote a clinical note for {p.full_name}", {"kind": body.kind})
    db.commit()
    return ser(n)


# ------------------------------------------------------------------ diagnoses
class DxIn(BaseModel):
    patient_id: int
    encounter_id: int | None = None
    description: str = Field(min_length=2, max_length=300)
    code: str | None = Field(default=None, max_length=20)
    kind: Literal["preliminary", "confirmed"] = "preliminary"
    notes: str | None = Field(default=None, max_length=400)


@router.post("/diagnoses", status_code=201)
def add_dx(body: DxIn, user=Depends(write), db: Session = Depends(get_db)):
    p = _patient(db, user, body.patient_id)
    enc = _enc(db, user, body.encounter_id)
    d = Diagnosis(clinic_id=user.clinic_id, patient_id=p.id, encounter_id=body.encounter_id, description=body.description.strip(), code=(_clean(body.code) or "").upper() or None, kind=body.kind,
                  notes=_clean(body.notes), created_by=user.full_name)
    db.add(d)
    if enc:                                                 # the case shows the diagnoses in its own diagnosis line too
        line = d.description + (f" ({d.code})" if d.code else "") + (" [confirmed]" if d.kind == "confirmed" else "")
        if line not in (enc.diagnosis or ""):
            enc.diagnosis = ((enc.diagnosis + "\n") if enc.diagnosis else "") + line
    log(db, user, "clinical", "created", f"{user.full_name} recorded a {d.kind} diagnosis for {p.full_name}: {d.description}", {"code": d.code})
    db.commit()
    return ser(d)


class DxPatch(BaseModel):
    kind: Literal["preliminary", "confirmed"] | None = None
    status: Literal["active", "resolved", "ruled_out", "entered_in_error"] | None = None
    notes: str | None = Field(default=None, max_length=400)
    code: str | None = Field(default=None, max_length=20)
    description: str | None = Field(default=None, min_length=2, max_length=300)


@router.patch("/diagnoses/{did}")
def edit_dx(did: int, body: DxPatch, user=Depends(write), db: Session = Depends(get_db)):
    d = db.query(Diagnosis).filter(Diagnosis.id == did, Diagnosis.clinic_id == user.clinic_id).first()
    if not d:
        raise HTTPException(404, "Diagnosis not found.")
    if d.status == "entered_in_error":
        raise HTTPException(400, "A diagnosis marked as entered in error is final.")
    changes = {}
    for k, v in body.model_dump(exclude_none=True).items():
        v = v.upper() if k == "code" else v
        if getattr(d, k) != v:
            changes[k] = {"from": getattr(d, k), "to": v}
            setattr(d, k, v)
    if changes:
        d.updated_by, d.updated_at = user.full_name, datetime.utcnow()
        log(db, user, "clinical", "updated", f"{user.full_name} updated the diagnosis {d.description}", changes)
    db.commit()
    return ser(d)


# ------------------------------------------------------------------ treatment plans
class PlanIn(BaseModel):
    patient_id: int
    encounter_id: int | None = None
    diagnosis: str | None = Field(default=None, max_length=300)
    plan: str = Field(min_length=2, max_length=4000)
    procedures: str | None = Field(default=None, max_length=2000)
    recommendations: str | None = Field(default=None, max_length=2000)
    review_date: str | None = None


@router.post("/plans", status_code=201)
def add_plan(body: PlanIn, user=Depends(write), db: Session = Depends(get_db)):
    p = _patient(db, user, body.patient_id)
    _enc(db, user, body.encounter_id)
    t = TreatmentPlan(clinic_id=user.clinic_id, patient_id=p.id, encounter_id=body.encounter_id, diagnosis=_clean(body.diagnosis), plan=body.plan.strip(), procedures=_clean(body.procedures),
                      recommendations=_clean(body.recommendations), review_date=_clean(body.review_date), created_by=user.full_name)
    db.add(t)
    log(db, user, "clinical", "created", f"{user.full_name} wrote a treatment plan for {p.full_name}")
    db.commit()
    return ser(t)


class PlanPatch(BaseModel):
    diagnosis: str | None = None
    plan: str | None = Field(default=None, min_length=2)
    procedures: str | None = None
    recommendations: str | None = None
    review_date: str | None = None
    status: Literal["active", "completed", "stopped"] | None = None


@router.patch("/plans/{tid}")
def edit_plan(tid: int, body: PlanPatch, user=Depends(write), db: Session = Depends(get_db)):
    t = db.query(TreatmentPlan).filter(TreatmentPlan.id == tid, TreatmentPlan.clinic_id == user.clinic_id).first()
    if not t:
        raise HTTPException(404, "Treatment plan not found.")
    data = body.model_dump(exclude_none=True)
    if t.signed_at and set(data) - {"status", "review_date"}:
        raise HTTPException(400, "This plan is signed and final. You can complete or stop it, or write a new plan.")
    for k, v in data.items():
        setattr(t, k, v)
    log(db, user, "clinical", "updated", f"{user.full_name} updated a treatment plan", data)
    db.commit()
    return ser(t)


@router.post("/plans/{tid}/sign")
def sign_plan(tid: int, user=Depends(write), db: Session = Depends(get_db)):
    t = db.query(TreatmentPlan).filter(TreatmentPlan.id == tid, TreatmentPlan.clinic_id == user.clinic_id).first()
    if not t:
        raise HTTPException(404, "Treatment plan not found.")
    if t.signed_at:
        raise HTTPException(400, "Already signed.")
    t.signed_by, t.signed_at = user.full_name, datetime.utcnow()
    log(db, user, "clinical", "approved", f"{user.full_name} signed a treatment plan")
    db.commit()
    return ser(t)


# ------------------------------------------------------------------ referrals
class RefIn(BaseModel):
    patient_id: int
    encounter_id: int | None = None
    destination: str = Field(min_length=2, max_length=200)
    specialty: str | None = Field(default=None, max_length=120)
    reason: str = Field(min_length=3, max_length=3000)
    urgency: Literal["routine", "urgent", "emergency"] = "routine"


@router.post("/referrals", status_code=201)
def add_referral(body: RefIn, user=Depends(write), db: Session = Depends(get_db)):
    p = _patient(db, user, body.patient_id)
    _enc(db, user, body.encounter_id)
    r = Referral(clinic_id=user.clinic_id, patient_id=p.id, encounter_id=body.encounter_id, ref_no=next_code(db, Referral, Referral.ref_no, user.clinic_id, "REF"), destination=body.destination.strip(),
                 specialty=_clean(body.specialty), reason=body.reason.strip(), urgency=body.urgency, created_by=user.full_name)
    db.add(r)
    log(db, user, "clinical", "created", f"{user.full_name} referred {p.full_name} to {r.destination}", {"urgency": r.urgency})
    notify(db, "You have been referred", f"Your doctor referred you to {r.destination}.", patient=p, link="/patient", kind="journey")
    db.commit()
    flush_sms()
    return ser(r)


class RefPatch(BaseModel):
    status: Literal["sent", "seen", "closed", "cancelled"] | None = None
    outcome: str | None = Field(default=None, max_length=3000)


@router.patch("/referrals/{rid}")
def edit_referral(rid: int, body: RefPatch, user=Depends(write), db: Session = Depends(get_db)):
    r = db.query(Referral).filter(Referral.id == rid, Referral.clinic_id == user.clinic_id).first()
    if not r:
        raise HTTPException(404, "Referral not found.")
    if r.status == "closed" and body.status and body.status != "closed":
        raise HTTPException(400, "A closed referral cannot be reopened. Write a new referral.")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(r, k, v)
    r.updated_by = user.full_name
    log(db, user, "clinical", "updated", f"{user.full_name} updated referral {r.ref_no}", body.model_dump(exclude_none=True))
    db.commit()
    return ser(r)


# ------------------------------------------------------------------ follow-ups
class FuIn(BaseModel):
    patient_id: int
    encounter_id: int | None = None
    due_date: str
    reason: str = Field(min_length=2, max_length=300)
    book_appointment: bool = True


@router.post("/followups", status_code=201)
def add_followup(body: FuIn, user=Depends(write), db: Session = Depends(get_db)):
    p = _patient(db, user, body.patient_id)
    _enc(db, user, body.encounter_id)
    try:
        due = datetime.strptime(body.due_date, "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        raise HTTPException(422, "Enter a real review date.")
    if due < _today():
        raise HTTPException(422, "The review date cannot be in the past.")
    f = FollowUp(clinic_id=user.clinic_id, patient_id=p.id, encounter_id=body.encounter_id, due_date=due, reason=body.reason.strip(), created_by=user.full_name)
    db.add(f)
    db.flush()
    if body.book_appointment:                                # the review is also booked as an appointment so it appears in the doctor's and reception's diaries
        a = Appointment(clinic_id=user.clinic_id, patient_id=p.id, doctor_name=user.full_name, scheduled_at=f"{due}T09:00", reason=f"Follow-up: {f.reason}", status="scheduled")
        db.add(a)
        db.flush()
        f.appointment_id = a.id
    log(db, user, "clinical", "created", f"{user.full_name} scheduled a follow-up for {p.full_name} on {due}", {"reason": f.reason})
    notify(db, "Your review appointment", f"Please come back on {due}: {f.reason}.", patient=p, link="/patient", kind="journey")
    db.commit()
    flush_sms()
    return ser(f)


class FuPatch(BaseModel):
    status: Literal["scheduled", "done", "missed", "cancelled"] | None = None
    progress: str | None = Field(default=None, max_length=3000)
    due_date: str | None = None


@router.patch("/followups/{fid}")
def edit_followup(fid: int, body: FuPatch, user=Depends(write), db: Session = Depends(get_db)):
    f = db.query(FollowUp).filter(FollowUp.id == fid, FollowUp.clinic_id == user.clinic_id).first()
    if not f:
        raise HTTPException(404, "Follow-up not found.")
    data = body.model_dump(exclude_none=True)
    if f.status == "done" and "progress" in data and f.progress:
        raise HTTPException(400, "The review has been written up. Add a clinical note to add to it.")
    for k, v in data.items():
        setattr(f, k, v)
    f.updated_by = user.full_name
    if f.appointment_id and data.get("status") in ("done", "cancelled"):
        a = db.get(Appointment, f.appointment_id)
        if a:
            a.status = "completed" if data["status"] == "done" else "cancelled"
    log(db, user, "clinical", "updated", f"{user.full_name} updated a follow-up", data)
    db.commit()
    return ser(f)


@router.get("/followups/due")
def due_followups(user=Depends(read), db: Session = Depends(get_db)):
    """Reviews due in the next week, and overdue ones. A doctor sees their own; the clinic admin sees all."""
    soon = (datetime.utcnow() + timedelta(days=7)).strftime("%Y-%m-%d")
    q = db.query(FollowUp).filter(FollowUp.clinic_id == user.clinic_id, FollowUp.status == "scheduled", FollowUp.due_date <= soon)
    if user.role != "admin":
        q = q.filter(FollowUp.created_by == user.full_name)
    names = {p.id: p.full_name for p in db.query(Patient).filter(Patient.clinic_id == user.clinic_id)}
    return [{**ser(f), "patient_name": names.get(f.patient_id), "overdue": f.due_date < _today()} for f in q.order_by(FollowUp.due_date).limit(100)]


# ------------------------------------------------------------------ discharge
class DisIn(BaseModel):
    patient_id: int
    encounter_id: int | None = None
    summary: str = Field(min_length=3, max_length=4000)
    condition: str | None = Field(default=None, max_length=200)
    instructions: str | None = Field(default=None, max_length=4000)
    follow_up: str | None = Field(default=None, max_length=300)


@router.post("/discharges", status_code=201)
def add_discharge(body: DisIn, user=Depends(write), db: Session = Depends(get_db)):
    p = _patient(db, user, body.patient_id)
    _enc(db, user, body.encounter_id)
    d = DischargeRecord(clinic_id=user.clinic_id, patient_id=p.id, encounter_id=body.encounter_id, summary=body.summary.strip(), condition=_clean(body.condition), instructions=_clean(body.instructions),
                        follow_up=_clean(body.follow_up), created_by=user.full_name)
    db.add(d)
    log(db, user, "clinical", "created", f"{user.full_name} wrote a discharge summary for {p.full_name}")
    db.commit()
    return ser(d)


@router.patch("/discharges/{did}")
def edit_discharge(did: int, body: DisIn, user=Depends(write), db: Session = Depends(get_db)):
    d = db.query(DischargeRecord).filter(DischargeRecord.id == did, DischargeRecord.clinic_id == user.clinic_id).first()
    if not d:
        raise HTTPException(404, "Discharge record not found.")
    if d.signed_at:
        raise HTTPException(400, "This discharge record is signed and final. Add a clinical note (addendum) to correct or add to it.")
    _own(user, d)
    d.summary, d.condition, d.instructions, d.follow_up = body.summary.strip(), _clean(body.condition), _clean(body.instructions), _clean(body.follow_up)
    log(db, user, "clinical", "updated", f"{user.full_name} updated a discharge summary")
    db.commit()
    return ser(d)


@router.post("/discharges/{did}/sign")
def sign_discharge(did: int, user=Depends(write), db: Session = Depends(get_db)):
    d = db.query(DischargeRecord).filter(DischargeRecord.id == did, DischargeRecord.clinic_id == user.clinic_id).first()
    if not d:
        raise HTTPException(404, "Discharge record not found.")
    if d.signed_at:
        raise HTTPException(400, "Already signed.")
    d.signed_by, d.signed_at = user.full_name, datetime.utcnow()
    log(db, user, "clinical", "approved", f"{user.full_name} signed the discharge summary")
    db.commit()
    return ser(d)


# ------------------------------------------------------------------ clinical report
@router.get("/report")
def clinical_report(start: str | None = None, end: str | None = None, user=Depends(read), db: Session = Depends(get_db)):
    """A doctor's own clinical activity for a period (the clinic admin sees everyone's)."""
    try:
        a = datetime.strptime(start or _today(), "%Y-%m-%d")
        b = datetime.strptime(end or start or _today(), "%Y-%m-%d") + timedelta(days=1)
    except ValueError:
        raise HTTPException(422, "Enter real dates.")
    cid, me, admin = user.clinic_id, user.full_name, user.role == "admin"
    def rng(m, who=None, field=None):
        q = db.query(m).filter(m.clinic_id == cid, m.created_at >= a, m.created_at < b)
        return q.filter(getattr(m, field) == me) if who and not admin else q
    enc_q = db.query(Encounter).filter(Encounter.clinic_id == cid, Encounter.created_at >= a, Encounter.created_at < b)
    if not admin:
        enc_q = enc_q.filter(Encounter.doctor_id == user.id)
    dx = rng(Diagnosis, True, "created_by").all()
    top = {}
    for d in dx:
        if d.status != "entered_in_error":
            top[d.description] = top.get(d.description, 0) + 1
    labs = rng(LabOrder, True, "requested_by").all()
    return {
        "start": a.strftime("%Y-%m-%d"), "end": (b - timedelta(days=1)).strftime("%Y-%m-%d"), "scope": "all doctors" if admin else me,
        "consultations": enc_q.count(), "completed_cases": enc_q.filter(Encounter.stage == "completed").count(),
        "diagnoses": len([d for d in dx if d.status != "entered_in_error"]), "top_diagnoses": sorted(({"description": k, "count": v} for k, v in top.items()), key=lambda x: -x["count"])[:8],
        "lab_requests": len(labs), "lab_results_ready": sum(1 for l in labs if l.status == "completed"), "critical_results": sum(1 for l in labs if l.critical),
        "prescriptions": rng(Prescription, True, "prescribed_by").count(), "treatment_plans": rng(TreatmentPlan, True, "created_by").count(),
        "referrals": rng(Referral, True, "created_by").count(), "follow_ups_scheduled": rng(FollowUp, True, "created_by").count(),
        "discharges": rng(DischargeRecord, True, "created_by").count(), "notes": rng(ClinicalNote, True, "created_by").count(),
    }
