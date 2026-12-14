"""The laboratory technician's work, following the clinic document.

A laboratory request from the doctor goes through: requested > accepted > collected > received > processing > resulted > verified > released.
A specimen that is not suitable is rejected (with a reason, the doctor is told) and collected again. Results are entered as values with units and
reference intervals; corrections before verification keep every earlier version (an audit trail). A result is verified by someone authorized (another
technician when there is one), then released: the report is saved exactly as released and the doctor is told. A critical result alerts the requesting
doctor at once and stays open until the doctor acknowledges it. A released result is final: nobody, the doctor included, can change it.
Quality control, equipment servicing, laboratory incidents and the daily laboratory report are kept here too (reagents are in the lab stock)."""
import json
import re
from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from ..activity import log
from ..database import get_db
from ..deps import module_guard
from ..models import (Encounter, InventoryItem, LabCritical, LabEquipment, LabEquipmentLog, LabIncident, LabOrder, LabQC, LabReport, LabResultLine, LabVerification,
                      Patient, Specimen, SpecimenEvent, User)
from ..notify import flush_sms, notify
from ..stockkeeping import next_code
from .records import _lab_progress, _pay_lab, ser

router = APIRouter(prefix="/labwork", tags=["laboratory"])
read, write = module_guard("labwork"), module_guard("labwork", write=True)
LAB_STAFF = ("lab_technician", "radiologist", "admin")
LEGACY_STAGE = {"requested": "requested", "in_progress": "processing", "completed": "released"}
STAGES = ["requested", "accepted", "collected", "received", "rejected", "processing", "resulted", "verified", "released"]


def _sees_all(user):
    """The laboratory and the clinic admin see every request; a doctor who is only a doctor sees only the tests they asked for."""
    return user.role in LAB_STAFF


def _now():
    return datetime.utcnow()


def _today():
    return _now().strftime("%Y-%m-%d")


def _clean(v):
    return (v or "").strip() or None


def stage_of(o) -> str:
    return o.stage or LEGACY_STAGE.get(o.status, "requested")


def _order(db, user, oid) -> LabOrder:
    o = db.query(LabOrder).filter(LabOrder.id == oid, LabOrder.clinic_id == user.clinic_id).first()
    if not o:
        raise HTTPException(404, "Laboratory request not found.")
    return o


def _lab_order(db, user, oid) -> LabOrder:
    """An order this person may work on: the laboratory technician works on laboratory tests; the radiologist's imaging requests have their own queue."""
    o = _order(db, user, oid)
    if (o.department or "lab") != "lab":
        raise HTTPException(400, "This is an imaging request. The radiologist handles it from the imaging queue.")
    if user.role not in ("lab_technician", "admin"):
        raise HTTPException(403, "Only a laboratory technician (or the clinic admin) works on laboratory tests.")
    return o


def _must(o, *stages, doing):
    s = stage_of(o)
    if s not in stages:
        raise HTTPException(400, f"You cannot {doing} a test that is at the '{s}' step.")
    return s


def _ev(db, user, o, kind, details=None, specimen=None):
    db.add(SpecimenEvent(clinic_id=o.clinic_id, lab_order_id=o.id, specimen_id=specimen.id if specimen else None, kind=kind, details=(details or "")[:400] or None, user_name=user.full_name))


def _doctor_of(db, o):
    """The doctor who asked for the test: the case's doctor, else the person named on the request."""
    if o.encounter_id:
        enc = db.get(Encounter, o.encounter_id)
        if enc and enc.doctor_id:
            u = db.get(User, enc.doctor_id)
            if u:
                return u
    if o.requested_by:
        return db.query(User).filter(User.clinic_id == o.clinic_id, User.full_name == o.requested_by, User.is_active.is_(True)).first()
    return None


def _patient_name(db, o):
    p = db.get(Patient, o.patient_id) if o.patient_id else None
    return p.full_name if p else "the patient"


# ------------------------------------------------------------------ lists and detail
def _rows(db, user, orders):
    pids = {o.patient_id for o in orders}
    pats = {p.id: p for p in db.query(Patient).filter(Patient.clinic_id == user.clinic_id, Patient.id.in_(pids or {0}))}
    eids = {o.encounter_id for o in orders if o.encounter_id}
    cases = {e.id: e.case_no for e in db.query(Encounter).filter(Encounter.clinic_id == user.clinic_id, Encounter.id.in_(eids or {0}))}
    from ..models import Invoice
    iids = {o.invoice_id for o in orders if o.invoice_id}
    invs = {i.id: i for i in db.query(Invoice).filter(Invoice.clinic_id == user.clinic_id, Invoice.id.in_(iids or {0}))}
    out = []
    for o in orders:
        p, inv = pats.get(o.patient_id), invs.get(o.invoice_id)
        out.append({**ser(o), "result": o.result if (o.status == "completed" or _sees_all(user)) else None, "stage": stage_of(o), "patient_name": p.full_name if p else None, "patient_no": p.patient_no if p else None, "gender": p.gender if p else None, "date_of_birth": p.date_of_birth if p else None,
                    "case_no": cases.get(o.encounter_id), "payment_status": inv.status if inv else None, "balance": ((inv.amount or 0) - (inv.paid or 0)) if inv else None})
    return out


@router.get("/orders")
def orders(user=Depends(read), db: Session = Depends(get_db)):
    q = db.query(LabOrder).filter(LabOrder.clinic_id == user.clinic_id, LabOrder.department == "lab")
    if not _sees_all(user):                                    # a doctor sees the tests they asked for; the technician and the admin see everything
        q = q.filter(LabOrder.requested_by == user.full_name)
    return _rows(db, user, q.order_by(LabOrder.id.desc()).limit(600).all())


@router.get("/orders/{oid}")
def order_detail(oid: int, user=Depends(read), db: Session = Depends(get_db)):
    o = _order(db, user, oid)
    p = db.get(Patient, o.patient_id)
    lines = db.query(LabResultLine).filter(LabResultLine.lab_order_id == o.id).order_by(LabResultLine.version, LabResultLine.id).all()
    final = o.status == "completed" or _sees_all(user)         # until it is verified and released, a result is the laboratory's working copy
    if not final:
        lines = []
    return {"order": _rows(db, user, [o])[0], "patient": {k: v for k, v in ser(p).items() if k in ("id", "full_name", "patient_no", "gender", "date_of_birth", "phone", "blood_group", "allergies")} if p else None,
            "specimens": [ser(x) for x in db.query(Specimen).filter(Specimen.lab_order_id == o.id).order_by(Specimen.id)],
            "events": [ser(x) for x in db.query(SpecimenEvent).filter(SpecimenEvent.lab_order_id == o.id).order_by(SpecimenEvent.id)],
            "results": [ser(x) for x in lines], "verifications": [ser(x) for x in db.query(LabVerification).filter(LabVerification.lab_order_id == o.id).order_by(LabVerification.id)] if final else [],
            "criticals": [ser(x) for x in db.query(LabCritical).filter(LabCritical.lab_order_id == o.id).order_by(LabCritical.id)],
            "report": ser(db.query(LabReport).filter(LabReport.lab_order_id == o.id).first() or LabReport()) if o.report_no else None}


# ------------------------------------------------------------------ 1. accept the request
@router.post("/orders/{oid}/accept")
def accept(oid: int, user=Depends(write), db: Session = Depends(get_db)):
    o = _lab_order(db, user, oid)
    _must(o, "requested", doing="accept")
    _pay_lab(db, user, o, {"status": "in_progress"})            # the test goes ahead once it is paid for, as before
    o.stage, o.status, o.accepted_by, o.accepted_at = "accepted", "in_progress", user.full_name, _now()
    _ev(db, user, o, "accepted")
    _lab_progress(db, user, o, {"status": {}})
    log(db, user, "labwork", "updated", f"{user.full_name} accepted the lab request {o.test_name} for {_patient_name(db, o)}")
    db.commit()
    return _rows(db, user, [o])[0]


# ------------------------------------------------------------------ 2. specimen collection, identification, reception, rejection
class CollectIn(BaseModel):
    specimen_type: str = Field(min_length=2, max_length=60)
    container: str | None = Field(default=None, max_length=80)
    identity_confirmed: bool
    notes: str | None = Field(default=None, max_length=300)


@router.post("/orders/{oid}/collect")
def collect(oid: int, body: CollectIn, user=Depends(write), db: Session = Depends(get_db)):
    """Records the specimen taken from the patient, after the technician has confirmed who the patient is. The specimen gets its own identification number."""
    o = _lab_order(db, user, oid)
    _must(o, "accepted", "rejected", doing="collect a specimen for")
    if not body.identity_confirmed:
        raise HTTPException(422, "Confirm the patient's identity (name and patient number) before taking the specimen.")
    day = _now().strftime("%y%m%d")
    n = db.query(Specimen).filter(Specimen.clinic_id == o.clinic_id, Specimen.specimen_no.like(f"SPC-{day}-%")).count() + 1
    s = Specimen(clinic_id=o.clinic_id, lab_order_id=o.id, patient_id=o.patient_id, specimen_no=f"SPC-{day}-{n:04d}", specimen_type=body.specimen_type.strip(), container=_clean(body.container),
                 status="collected", identity_confirmed=True, collected_by=user.full_name, collected_at=_now(), notes=_clean(body.notes))
    db.add(s)
    db.flush()
    o.stage, o.specimen_no, o.rejected_reason = "collected", s.specimen_no, None
    _ev(db, user, o, "collected", f"{s.specimen_type}" + (f", {s.container}" if s.container else ""), s)
    _ev(db, user, o, "labelled", f"Specimen number {s.specimen_no}", s)
    log(db, user, "labwork", "created", f"{user.full_name} collected specimen {s.specimen_no} ({s.specimen_type}) for {_patient_name(db, o)}")
    db.commit()
    return _rows(db, user, [o])[0]


class ReceiveIn(BaseModel):
    suitable: bool = True
    reason: str | None = Field(default=None, max_length=300)
    notes: str | None = Field(default=None, max_length=300)


def _current_specimen(db, o):
    s = db.query(Specimen).filter(Specimen.lab_order_id == o.id).order_by(Specimen.id.desc()).first()
    if not s:
        raise HTTPException(400, "No specimen has been collected for this test yet.")
    return s


def _reject(db, user, o, s, reason):
    s.status, s.rejected_by, s.rejected_at, s.rejection_reason = "rejected", user.full_name, _now(), reason
    o.stage, o.rejected_reason = "rejected", reason
    _ev(db, user, o, "rejected", reason, s)
    log(db, user, "labwork", "updated", f"{user.full_name} rejected specimen {s.specimen_no}: {reason}", {"test": o.test_name})
    d = _doctor_of(db, o)
    if d:
        notify(db, "Specimen rejected", f"{_patient_name(db, o)}: the specimen for {o.test_name} was not suitable ({reason}). It will be collected again.", users=[d], link="/app/lab", kind="journey", clinic_id=o.clinic_id)


@router.post("/orders/{oid}/receive")
def receive(oid: int, body: ReceiveIn, user=Depends(write), db: Session = Depends(get_db)):
    """The laboratory receives and inspects the specimen. An unsuitable specimen is rejected with the reason."""
    o = _lab_order(db, user, oid)
    _must(o, "collected", doing="receive a specimen for")
    s = _current_specimen(db, o)
    if not body.suitable:
        if not _clean(body.reason):
            raise HTTPException(422, "Give the reason the specimen is not suitable.")
        _reject(db, user, o, s, body.reason.strip())
    else:
        s.status, s.received_by, s.received_at = "received", user.full_name, _now()
        if body.notes:
            s.notes = ((s.notes + "; ") if s.notes else "") + body.notes.strip()
        o.stage = "received"
        _ev(db, user, o, "received", "Suitable for testing", s)
        log(db, user, "labwork", "updated", f"{user.full_name} received specimen {s.specimen_no}")
    db.commit()
    flush_sms()
    return _rows(db, user, [o])[0]


class RejectIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


@router.post("/orders/{oid}/reject")
def reject(oid: int, body: RejectIn, user=Depends(write), db: Session = Depends(get_db)):
    """Rejects a specimen that turns out to be unsuitable (haemolysed, wrong container, too little...) at any point before results are entered."""
    o = _lab_order(db, user, oid)
    _must(o, "collected", "received", "processing", doing="reject the specimen of")
    _reject(db, user, o, _current_specimen(db, o), body.reason.strip())
    db.commit()
    flush_sms()
    return _rows(db, user, [o])[0]


# ------------------------------------------------------------------ 3. processing and the test
class ProcessIn(BaseModel):
    method: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)


@router.post("/orders/{oid}/process")
def process(oid: int, body: ProcessIn, user=Depends(write), db: Session = Depends(get_db)):
    o = _lab_order(db, user, oid)
    _must(o, "received", "processing", doing="process")
    s = _current_specimen(db, o)
    o.stage, o.method, o.processing_notes, o.processed_by, o.processed_at = "processing", _clean(body.method), _clean(body.notes), user.full_name, _now()
    _ev(db, user, o, "processing", ((body.method or "") + (f" · {body.notes}" if body.notes else "")).strip(" ·"), s)
    log(db, user, "labwork", "updated", f"{user.full_name} started processing {o.test_name} ({o.specimen_no})")
    db.commit()
    return _rows(db, user, [o])[0]


# ------------------------------------------------------------------ 4. enter, correct, verify and release results
class Line(BaseModel):
    parameter: str = Field(min_length=1, max_length=120)
    value: str = Field(min_length=1, max_length=80)
    unit: str | None = Field(default=None, max_length=40)
    reference_range: str | None = Field(default=None, max_length=80)
    flag: Literal["normal", "low", "high", "critical"] | None = None


class ResultIn(BaseModel):
    lines: list[Line] = Field(min_length=1, max_length=60)
    findings: str | None = Field(default=None, max_length=3000)
    fee: float | None = Field(default=None, ge=0)
    correction_reason: str | None = Field(default=None, max_length=300)


def auto_flag(value, ref):
    """Low, high or normal from a numeric value and a reference interval such as 3.9-5.6, <5 or >10. Anything else is left for the technician."""
    try:
        v = float(str(value).replace(",", "").strip())
    except ValueError:
        return None
    ref = (ref or "").replace("–", "-").replace("—", "-").replace(" ", "")
    m = re.match(r"^(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$", ref)
    if m:
        lo, hi = float(m.group(1)), float(m.group(2))
        return "low" if v < lo else "high" if v > hi else "normal"
    m = re.match(r"^<=?(-?\d+(?:\.\d+)?)$", ref)
    if m:
        return "high" if v > float(m.group(1)) else "normal"
    m = re.match(r"^>=?(-?\d+(?:\.\d+)?)$", ref)
    if m:
        return "low" if v < float(m.group(1)) else "normal"
    return None


def _compose(lines, findings):
    parts = []
    for l in lines:
        t = f"{l.parameter}: {l.value}" + (f" {l.unit}" if l.unit else "") + (f" (ref {l.reference_range})" if l.reference_range else "") + (f" [{l.flag.upper()}]" if l.flag and l.flag != "normal" else "")
        parts.append(t)
    if findings:
        parts.append(findings.strip())
    return "\n".join(parts)


def _raise_critical(db, user, o, finding):
    d = _doctor_of(db, o)
    c = LabCritical(clinic_id=o.clinic_id, lab_order_id=o.id, patient_id=o.patient_id, finding=finding[:400], doctor_id=d.id if d else None, doctor_name=d.full_name if d else o.requested_by,
                    found_by=user.full_name, notified_via="system" if d else None, notified_by="System" if d else None, notified_at=_now() if d else None)
    db.add(c)
    if d:
        notify(db, "CRITICAL lab result", f"{_patient_name(db, o)}: {o.test_name}. {finding}. Act now.", users=[d], link="/app/lab", kind="critical", clinic_id=o.clinic_id)
    log(db, user, "labwork", "created", f"{user.full_name} raised a critical result for {_patient_name(db, o)}: {finding}", {"test": o.test_name})
    return c


@router.post("/orders/{oid}/result")
def enter_result(oid: int, body: ResultIn, user=Depends(write), db: Session = Depends(get_db)):
    """Enters the findings: each value with its unit and reference interval. Until the result is verified it can be corrected; every earlier version is kept."""
    o = _lab_order(db, user, oid)
    s = _must(o, "received", "processing", "resulted", doing="enter results for")
    correction = (o.result_version or 0) > 0
    if correction and not _clean(body.correction_reason):
        raise HTTPException(422, "Give the reason for correcting the result.")
    for l in body.lines:
        l.flag = l.flag or auto_flag(l.value, l.reference_range)
    version = (o.result_version or 0) + 1
    if correction:
        db.query(LabResultLine).filter(LabResultLine.lab_order_id == o.id, LabResultLine.superseded.is_(False)).update({"superseded": True})
    for i, l in enumerate(body.lines):
        db.add(LabResultLine(clinic_id=o.clinic_id, lab_order_id=o.id, version=version, parameter=l.parameter.strip(), value=l.value.strip(), unit=_clean(l.unit), reference_range=_clean(l.reference_range), flag=l.flag,
                             findings=_clean(body.findings) if i == 0 else None, correction_reason=_clean(body.correction_reason) if correction else None, entered_by=user.full_name))
    o.result = _compose(body.lines, body.findings)
    o.result_version, o.result_by, o.result_by_id, o.result_at, o.stage, o.status = version, user.full_name, user.id, _now(), "resulted", "in_progress"
    if body.fee is not None:
        o.fee = round(body.fee, 2)
        _lab_progress(db, user, o, {"fee": {}})
    crit = [l for l in body.lines if l.flag == "critical"]
    o.critical = bool(crit)
    _ev(db, user, o, "result_corrected" if correction else "result_entered", (f"Version {version}. " + (body.correction_reason or "")).strip())
    if crit:
        _raise_critical(db, user, o, "; ".join(f"{l.parameter} {l.value}{(' ' + l.unit) if l.unit else ''}" for l in crit))
    log(db, user, "labwork", "updated", f"{user.full_name} {'corrected' if correction else 'entered'} the result of {o.test_name} for {_patient_name(db, o)} (version {version})", {"critical": bool(crit)})
    db.commit()
    flush_sms()
    return _rows(db, user, [o])[0]


class VerifyIn(BaseModel):
    comment: str | None = Field(default=None, max_length=300)


@router.post("/orders/{oid}/verify")
def verify(oid: int, body: VerifyIn, user=Depends(write), db: Session = Depends(get_db)):
    """Checks the result for accuracy and completeness. Another technician verifies when the clinic has one; a lone technician may verify their own work (it is recorded as such)."""
    o = _lab_order(db, user, oid)
    _must(o, "resulted", doing="verify")
    same = o.result_by_id == user.id
    if same:
        others = [u for u in db.query(User).filter(User.clinic_id == o.clinic_id, User.is_active.is_(True), User.id != user.id) if u.role == "lab_technician"]
        if others:
            raise HTTPException(403, "You entered this result, so another laboratory technician must verify it.")
    db.add(LabVerification(clinic_id=o.clinic_id, lab_order_id=o.id, result_version=o.result_version, action="verified", comment=_clean(body.comment), self_verified=same, verified_by=user.full_name))
    o.stage, o.verified_by, o.verified_at = "verified", user.full_name, _now()
    _ev(db, user, o, "verified", ("Verified by the same person who entered it. " if same else "") + (body.comment or ""))
    log(db, user, "labwork", "approved", f"{user.full_name} verified the result of {o.test_name} for {_patient_name(db, o)}", {"self_verified": same})
    db.commit()
    return _rows(db, user, [o])[0]


class FeeIn(BaseModel):
    fee: float = Field(ge=0)


@router.post("/orders/{oid}/fee")
def set_fee(oid: int, body: FeeIn, user=Depends(write), db: Session = Depends(get_db)):
    """The fee for the test (it can be 0). It goes on the patient's bill. It can be set until the result is released."""
    o = _lab_order(db, user, oid)
    _must(o, "resulted", "verified", doing="set the fee of")
    o.fee = round(body.fee, 2)
    _lab_progress(db, user, o, {"fee": {}})
    log(db, user, "labwork", "updated", f"{user.full_name} set the fee of {o.test_name} to UGX {o.fee:,.0f}")
    db.commit()
    return _rows(db, user, [o])[0]


@router.post("/orders/{oid}/return")
def return_for_correction(oid: int, body: VerifyIn, user=Depends(write), db: Session = Depends(get_db)):
    """Sends a result back for correction (before it is released)."""
    o = _lab_order(db, user, oid)
    _must(o, "resulted", "verified", doing="return")
    if not _clean(body.comment):
        raise HTTPException(422, "Say what needs to be corrected.")
    db.add(LabVerification(clinic_id=o.clinic_id, lab_order_id=o.id, result_version=o.result_version, action="returned", comment=body.comment.strip(), verified_by=user.full_name))
    o.stage, o.verified_by, o.verified_at = "resulted", None, None
    _ev(db, user, o, "returned", body.comment.strip())
    db.commit()
    return _rows(db, user, [o])[0]


@router.post("/orders/{oid}/release")
def release(oid: int, user=Depends(write), db: Session = Depends(get_db)):
    """Releases the verified result to the requesting doctor. The report is saved exactly as released and can no longer be changed."""
    o = _lab_order(db, user, oid)
    _must(o, "verified", doing="release")
    if o.encounter_id and o.fee is None:
        raise HTTPException(400, "Enter the fee first (it can be 0) before releasing the result.")
    _pay_lab(db, user, o, {"status": "completed"})
    p = db.get(Patient, o.patient_id)
    lines = db.query(LabResultLine).filter(LabResultLine.lab_order_id == o.id, LabResultLine.superseded.is_(False)).order_by(LabResultLine.id).all()
    s = _current_specimen(db, o)
    report_no = next_code(db, LabReport, LabReport.report_no, o.clinic_id, "LR")
    snap = {"report_no": report_no, "test": o.test_name, "patient": {"name": p.full_name if p else None, "patient_no": p.patient_no if p else None, "gender": p.gender if p else None, "date_of_birth": p.date_of_birth if p else None},
            "requested_by": o.requested_by, "requested_at": o.created_at.isoformat() if o.created_at else None, "specimen": {"number": s.specimen_no, "type": s.specimen_type, "collected_by": s.collected_by,
            "collected_at": s.collected_at.isoformat() if s.collected_at else None, "received_by": s.received_by}, "method": o.method, "lines": [{"parameter": l.parameter, "value": l.value, "unit": l.unit,
            "reference_range": l.reference_range, "flag": l.flag} for l in lines], "findings": next((l.findings for l in lines if l.findings), None), "critical": bool(o.critical), "result_by": o.result_by,
            "verified_by": o.verified_by, "verified_at": o.verified_at.isoformat() if o.verified_at else None, "released_by": user.full_name, "released_at": _now().isoformat()}
    db.add(LabReport(clinic_id=o.clinic_id, report_no=report_no, lab_order_id=o.id, patient_id=o.patient_id, content=json.dumps(snap), released_by=user.full_name))
    o.stage, o.status, o.released_by, o.released_at, o.report_no = "released", "completed", user.full_name, _now(), report_no
    _ev(db, user, o, "released", f"Report {report_no}")
    db.flush()
    _lab_progress(db, user, o, {"status": {}})                  # adds the case event and, when it is the last result, returns the case to the doctor and tells the doctor and patient
    d = _doctor_of(db, o)
    if d:
        notify(db, "Lab result ready", f"{_patient_name(db, o)}: {o.test_name} ({report_no}).", users=[d], link="/app/lab", kind="journey", clinic_id=o.clinic_id)
    log(db, user, "labwork", "approved", f"{user.full_name} released the lab report {report_no} for {_patient_name(db, o)}")
    db.commit()
    flush_sms()
    return _rows(db, user, [o])[0]


@router.get("/orders/{oid}/report")
def report_of(oid: int, user=Depends(read), db: Session = Depends(get_db)):
    o = _order(db, user, oid)
    r = db.query(LabReport).filter(LabReport.lab_order_id == o.id, LabReport.clinic_id == user.clinic_id).first()
    if not r:
        raise HTTPException(404, "This result has not been released yet.")
    return {**json.loads(r.content), "id": r.id, "order_id": o.id}


# ------------------------------------------------------------------ critical results
@router.post("/orders/{oid}/critical")
def raise_critical(oid: int, body: RejectIn, user=Depends(write), db: Session = Depends(get_db)):
    """Raises a critical finding by hand (for example one that is discovered while testing)."""
    o = _lab_order(db, user, oid)
    c = _raise_critical(db, user, o, body.reason.strip())
    o.critical = True
    db.commit()
    flush_sms()
    return ser(c)


@router.get("/criticals")
def criticals(open_only: bool = False, user=Depends(read), db: Session = Depends(get_db)):
    q = db.query(LabCritical).filter(LabCritical.clinic_id == user.clinic_id)
    if not _sees_all(user):
        q = q.filter(LabCritical.doctor_id == user.id)
    if open_only:
        q = q.filter(LabCritical.acknowledged_at.is_(None))
    rows = q.order_by(LabCritical.id.desc()).limit(200).all()
    pats = {p.id: p.full_name for p in db.query(Patient).filter(Patient.clinic_id == user.clinic_id, Patient.id.in_({c.patient_id for c in rows} or {0}))}
    tests = {o.id: o.test_name for o in db.query(LabOrder).filter(LabOrder.clinic_id == user.clinic_id, LabOrder.id.in_({c.lab_order_id for c in rows} or {0}))}
    return [{**ser(c), "patient_name": pats.get(c.patient_id), "test_name": tests.get(c.lab_order_id)} for c in rows]


class NotifiedIn(BaseModel):
    via: Literal["phone", "in person", "message"]
    spoke_to: str = Field(min_length=2, max_length=150)


@router.post("/criticals/{cid}/notify")
def critical_notified(cid: int, body: NotifiedIn, user=Depends(write), db: Session = Depends(get_db)):
    """The technician records that they told the doctor (by phone or in person), as the document requires."""
    c = db.query(LabCritical).filter(LabCritical.id == cid, LabCritical.clinic_id == user.clinic_id).first()
    if not c:
        raise HTTPException(404, "Critical result not found.")
    c.notified_via, c.notified_by, c.notified_at, c.spoke_to = body.via, user.full_name, _now(), body.spoke_to.strip()
    log(db, user, "labwork", "updated", f"{user.full_name} told {c.spoke_to} about a critical result ({body.via})")
    db.commit()
    return ser(c)


@router.post("/criticals/{cid}/ack")
def critical_ack(cid: int, user=Depends(read), db: Session = Depends(get_db)):
    """The doctor confirms they have seen the critical result."""
    if user.role not in ("doctor", "admin"):
        raise HTTPException(403, "Only the doctor (or the clinic admin) acknowledges a critical result.")
    c = db.query(LabCritical).filter(LabCritical.id == cid, LabCritical.clinic_id == user.clinic_id).first()
    if not c:
        raise HTTPException(404, "Critical result not found.")
    if c.acknowledged_at:
        raise HTTPException(400, "Already acknowledged.")
    if user.role != "admin" and c.doctor_id not in (None, user.id):
        raise HTTPException(403, "This critical result was sent to another doctor.")
    c.acknowledged_by, c.acknowledged_at = user.full_name, _now()
    log(db, user, "labwork", "updated", f"{user.full_name} acknowledged a critical lab result")
    db.commit()
    return ser(c)


# ------------------------------------------------------------------ specimen register
@router.get("/specimens")
def specimens(start: str | None = None, end: str | None = None, user=Depends(read), db: Session = Depends(get_db)):
    a = datetime.strptime(start or _today(), "%Y-%m-%d")
    b = datetime.strptime(end or start or _today(), "%Y-%m-%d") + timedelta(days=1)
    rows = db.query(Specimen).filter(Specimen.clinic_id == user.clinic_id, Specimen.collected_at >= a, Specimen.collected_at < b).order_by(Specimen.id.desc()).limit(500).all()
    pats = {p.id: p.full_name for p in db.query(Patient).filter(Patient.clinic_id == user.clinic_id, Patient.id.in_({s.patient_id for s in rows} or {0}))}
    tests = {o.id: o.test_name for o in db.query(LabOrder).filter(LabOrder.clinic_id == user.clinic_id, LabOrder.id.in_({s.lab_order_id for s in rows} or {0}))}
    return [{**ser(s), "patient_name": pats.get(s.patient_id), "test_name": tests.get(s.lab_order_id)} for s in rows]


# ------------------------------------------------------------------ quality control
class QcIn(BaseModel):
    qc_date: str | None = None
    test: str = Field(min_length=2, max_length=120)
    control: str | None = Field(default=None, max_length=120)
    expected: str | None = Field(default=None, max_length=60)
    observed: str | None = Field(default=None, max_length=60)
    result: Literal["pass", "fail"]
    corrective_action: str | None = Field(default=None, max_length=2000)


@router.get("/qc")
def qc_list(start: str | None = None, end: str | None = None, user=Depends(read), db: Session = Depends(get_db)):
    q = db.query(LabQC).filter(LabQC.clinic_id == user.clinic_id)
    if start:
        q = q.filter(LabQC.qc_date >= start)
    if end:
        q = q.filter(LabQC.qc_date <= end)
    return [ser(x) for x in q.order_by(LabQC.id.desc()).limit(300)]


@router.post("/qc", status_code=201)
def qc_add(body: QcIn, user=Depends(write), db: Session = Depends(get_db)):
    if body.result == "fail" and not _clean(body.corrective_action):
        raise HTTPException(422, "A quality control check that failed needs the corrective action taken.")
    try:
        day = datetime.strptime(body.qc_date, "%Y-%m-%d").strftime("%Y-%m-%d") if body.qc_date else _today()
    except ValueError:
        raise HTTPException(422, "Enter a real date.")
    x = LabQC(clinic_id=user.clinic_id, qc_date=day, test=body.test.strip(), control=_clean(body.control), expected=_clean(body.expected), observed=_clean(body.observed), result=body.result,
              corrective_action=_clean(body.corrective_action), done_by=user.full_name)
    db.add(x)
    log(db, user, "labwork", "created", f"{user.full_name} recorded a quality control check for {x.test}: {x.result}")
    if x.result == "fail":
        notify(db, "Quality control failed", f"{x.test}: {x.corrective_action}", users=[u for u in db.query(User).filter(User.clinic_id == user.clinic_id, User.is_active.is_(True)) if u.role == "admin"], link="/app/lab-quality", kind="journey", clinic_id=user.clinic_id)
    db.commit()
    return ser(x)


# ------------------------------------------------------------------ equipment
class EquipIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    model: str | None = Field(default=None, max_length=120)
    serial_no: str | None = Field(default=None, max_length=80)
    location: str | None = Field(default=None, max_length=100)
    next_service: str | None = None
    next_calibration: str | None = None
    notes: str | None = Field(default=None, max_length=300)


def _equip(e):
    today = _today()
    due = [k for k, d in (("service", e.next_service), ("calibration", e.next_calibration)) if d and d <= today]
    return {**ser(e), "due": due}


@router.get("/equipment")
def equipment(user=Depends(read), db: Session = Depends(get_db)):
    return [_equip(e) for e in db.query(LabEquipment).filter(LabEquipment.clinic_id == user.clinic_id).order_by(LabEquipment.name)]


@router.post("/equipment", status_code=201)
def equipment_add(body: EquipIn, user=Depends(write), db: Session = Depends(get_db)):
    e = LabEquipment(clinic_id=user.clinic_id, **{k: (v.strip() if isinstance(v, str) and v.strip() else None) for k, v in body.model_dump().items()})
    db.add(e)
    log(db, user, "labwork", "created", f"{user.full_name} added the laboratory equipment {e.name}")
    db.commit()
    return _equip(e)


class EquipPatch(BaseModel):
    condition: Literal["working", "needs_service", "out_of_use"] | None = None
    next_service: str | None = None
    next_calibration: str | None = None
    location: str | None = None
    notes: str | None = Field(default=None, max_length=300)


@router.patch("/equipment/{eid}")
def equipment_edit(eid: int, body: EquipPatch, user=Depends(write), db: Session = Depends(get_db)):
    e = db.query(LabEquipment).filter(LabEquipment.id == eid, LabEquipment.clinic_id == user.clinic_id).first()
    if not e:
        raise HTTPException(404, "Equipment not found.")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(e, k, v)
    log(db, user, "labwork", "updated", f"{user.full_name} updated the equipment {e.name}", body.model_dump(exclude_none=True))
    db.commit()
    return _equip(e)


class EquipLogIn(BaseModel):
    kind: Literal["service", "calibration", "fault", "repair"]
    log_date: str | None = None
    details: str = Field(min_length=3, max_length=2000)
    cost: float | None = Field(default=None, ge=0)
    next_due: str | None = None


@router.post("/equipment/{eid}/log", status_code=201)
def equipment_log(eid: int, body: EquipLogIn, user=Depends(write), db: Session = Depends(get_db)):
    """Records servicing, calibration, a fault or a repair. Servicing and calibration update the equipment's dates; a fault marks it as needing service."""
    e = db.query(LabEquipment).filter(LabEquipment.id == eid, LabEquipment.clinic_id == user.clinic_id).first()
    if not e:
        raise HTTPException(404, "Equipment not found.")
    day = body.log_date or _today()
    db.add(LabEquipmentLog(clinic_id=user.clinic_id, equipment_id=e.id, kind=body.kind, log_date=day, details=body.details.strip(), cost=body.cost, done_by=user.full_name))
    if body.kind == "service":
        e.last_service, e.next_service, e.condition = day, body.next_due or e.next_service, "working"
    elif body.kind == "calibration":
        e.last_calibration, e.next_calibration = day, body.next_due or e.next_calibration
    elif body.kind == "fault":
        e.condition = "needs_service"
    elif body.kind == "repair":
        e.condition = "working"
    log(db, user, "labwork", "updated", f"{user.full_name} recorded {body.kind} of {e.name}", {"details": body.details})
    db.commit()
    return _equip(e)


@router.get("/equipment/{eid}/logs")
def equipment_logs(eid: int, user=Depends(read), db: Session = Depends(get_db)):
    return [ser(x) for x in db.query(LabEquipmentLog).filter(LabEquipmentLog.equipment_id == eid, LabEquipmentLog.clinic_id == user.clinic_id).order_by(LabEquipmentLog.id.desc())]


# ------------------------------------------------------------------ laboratory incidents
class IncidentIn(BaseModel):
    incident_date: str | None = None
    kind: Literal["error", "accident", "spill", "needle_stick", "equipment", "other"]
    description: str = Field(min_length=3, max_length=3000)
    corrective_action: str | None = Field(default=None, max_length=3000)


@router.get("/incidents")
def incidents(user=Depends(read), db: Session = Depends(get_db)):
    return [ser(x) for x in db.query(LabIncident).filter(LabIncident.clinic_id == user.clinic_id).order_by(LabIncident.id.desc()).limit(300)]


@router.post("/incidents", status_code=201)
def incident_add(body: IncidentIn, user=Depends(write), db: Session = Depends(get_db)):
    i = LabIncident(clinic_id=user.clinic_id, incident_date=body.incident_date or _today(), kind=body.kind, description=body.description.strip(), corrective_action=_clean(body.corrective_action), reported_by=user.full_name)
    db.add(i)
    log(db, user, "labwork", "created", f"{user.full_name} reported a laboratory incident ({body.kind})")
    admins = [u for u in db.query(User).filter(User.clinic_id == user.clinic_id, User.is_active.is_(True)) if u.role == "admin"]
    if admins:
        notify(db, "Laboratory incident reported", f"{body.kind.replace('_', ' ').capitalize()}: {body.description[:120]}", users=admins, link="/app/lab-quality", kind="journey", clinic_id=user.clinic_id)
    db.commit()
    flush_sms()
    return ser(i)


class CloseIn(BaseModel):
    corrective_action: str = Field(min_length=3, max_length=3000)


@router.post("/incidents/{iid}/close")
def incident_close(iid: int, body: CloseIn, user=Depends(write), db: Session = Depends(get_db)):
    i = db.query(LabIncident).filter(LabIncident.id == iid, LabIncident.clinic_id == user.clinic_id).first()
    if not i:
        raise HTTPException(404, "Incident not found.")
    if i.status == "closed":
        raise HTTPException(400, "Already closed.")
    i.corrective_action, i.status, i.closed_by = body.corrective_action.strip(), "closed", user.full_name
    log(db, user, "labwork", "updated", f"{user.full_name} closed a laboratory incident")
    db.commit()
    return ser(i)


# ------------------------------------------------------------------ reports
@router.get("/report")
def lab_report(start: str | None = None, end: str | None = None, user=Depends(read), db: Session = Depends(get_db)):
    """The daily laboratory report for one day or a range: tests received, completed, pending and rejected, how long they took, and who did them."""
    try:
        a = datetime.strptime(start or _today(), "%Y-%m-%d")
        b = datetime.strptime(end or start or _today(), "%Y-%m-%d") + timedelta(days=1)
    except ValueError:
        raise HTTPException(422, "Enter real dates.")
    cid = user.clinic_id
    base = db.query(LabOrder).filter(LabOrder.clinic_id == cid, LabOrder.department == "lab")
    received = base.filter(LabOrder.created_at >= a, LabOrder.created_at < b).all()
    released = base.filter(LabOrder.released_at >= a, LabOrder.released_at < b).all()
    pending = [o for o in base.filter(LabOrder.status != "completed").all()]
    rejected = db.query(Specimen).filter(Specimen.clinic_id == cid, Specimen.rejected_at >= a, Specimen.rejected_at < b).all()
    mins = [(o.released_at - o.created_at).total_seconds() / 60 for o in released if o.released_at and o.created_at]
    by_test, by_tech = {}, {}
    for o in released:
        by_test[o.test_name] = by_test.get(o.test_name, 0) + 1
        by_tech[o.result_by or "-"] = by_tech.get(o.result_by or "-", 0) + 1
    stages = {}
    for o in pending:
        stages[stage_of(o)] = stages.get(stage_of(o), 0) + 1
    qc = db.query(LabQC).filter(LabQC.clinic_id == cid, LabQC.qc_date >= a.strftime("%Y-%m-%d"), LabQC.qc_date < b.strftime("%Y-%m-%d")).all()
    return {"start": a.strftime("%Y-%m-%d"), "end": (b - timedelta(days=1)).strftime("%Y-%m-%d"), "received": len(received), "completed": len(released), "pending": len(pending), "pending_by_stage": stages,
            "rejected_specimens": len(rejected), "critical_results": sum(1 for o in released if o.critical), "average_turnaround_minutes": round(sum(mins) / len(mins)) if mins else None,
            "urgent_received": sum(1 for o in received if (o.priority or "") == "urgent"), "top_tests": sorted(({"test": k, "count": v} for k, v in by_test.items()), key=lambda x: -x["count"])[:10],
            "by_technician": sorted(({"name": k, "count": v} for k, v in by_tech.items()), key=lambda x: -x["count"]), "qc_checks": len(qc), "qc_failed": sum(1 for x in qc if x.result == "fail"),
            "rejections": [{"specimen_no": s.specimen_no, "type": s.specimen_type, "reason": s.rejection_reason, "by": s.rejected_by} for s in rejected]}


# ------------------------------------------------------------------ numbers for the dashboards
def dashboard_extra(db, user):
    cid, today = user.clinic_id, _today()
    out = {}
    if user.role in ("lab_technician", "admin"):
        orders = db.query(LabOrder).filter(LabOrder.clinic_id == cid, LabOrder.department == "lab", LabOrder.status != "completed").all()
        c = lambda *st: sum(1 for o in orders if stage_of(o) in st)
        out.update(lab_new=c("requested"), lab_to_collect=c("accepted", "rejected"), lab_to_receive=c("collected"), lab_processing=c("received", "processing"), lab_to_verify=c("resulted"), lab_to_release=c("verified"))
        out["equipment_due"] = sum(1 for e in db.query(LabEquipment).filter(LabEquipment.clinic_id == cid) if (e.next_service and e.next_service <= today) or (e.next_calibration and e.next_calibration <= today))
        week = (_now() - timedelta(days=7)).strftime("%Y-%m-%d")
        out["qc_failed_week"] = db.query(LabQC).filter(LabQC.clinic_id == cid, LabQC.qc_date >= week, LabQC.result == "fail").count()
        out["lab_incidents_open"] = db.query(LabIncident).filter(LabIncident.clinic_id == cid, LabIncident.status == "open").count()
    if user.role in ("doctor", "admin", "lab_technician"):
        q = db.query(LabCritical).filter(LabCritical.clinic_id == cid, LabCritical.acknowledged_at.is_(None))
        if not _sees_all(user):
            q = q.filter(LabCritical.doctor_id == user.id)
        out["critical_open"] = q.count()
    if user.role in ("doctor", "admin"):
        from ..models import FollowUp
        soon = (_now() + timedelta(days=7)).strftime("%Y-%m-%d")
        fq = db.query(FollowUp).filter(FollowUp.clinic_id == cid, FollowUp.status == "scheduled", FollowUp.due_date <= soon)
        if user.role != "admin":
            fq = fq.filter(FollowUp.created_by == user.full_name)
        out["followups_due"] = fq.count()
        rq = db.query(LabOrder).filter(LabOrder.clinic_id == cid, LabOrder.department == "lab", LabOrder.status == "completed", LabOrder.released_at >= _now() - timedelta(days=3))
        if user.role != "admin":
            rq = rq.filter(LabOrder.requested_by == user.full_name)
        out["lab_ready"] = rq.count()
    return out
