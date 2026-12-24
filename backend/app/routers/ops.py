"""Records and workflows of the nurse, the receptionist and the accountant (from the clinic's role document).

  * nurse: nursing assessments, medication administration, injections and vaccinations, wound care, procedures, specimen collection, nursing notes
    (monitoring, education, emergency, follow-ups), referrals, the patient queue and the nursing report;
  * receptionist: the patient queue, complaints, referrals (administrative), exit and follow-up booking, appointment reminders and the reception report;
  * accountant: suppliers and their bills, bank accounts and entries, budgets, refunds, payroll sheets (prepared here, authorized by the clinic admin, then paid).

Every record names the person who made it and the time (the same rules as the other modules), nothing a staff member did is hidden from the clinic admin,
and every person can read their own activity log."""
import json
from datetime import datetime, timedelta
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..activity import log
from ..database import get_db
from ..deps import clinic_member, module_guard
from ..models import (Activity, Appointment, Complaint, ExitRecord, Injection, Invoice, MedAdmin, NurseProcedure, NurseSpecimen, NursingAssessment, NursingNote, Patient,
                      Prescription, QueueEntry, Referral, Refund, SalaryPayment, SupplierBill, User, Visit, WoundCare, PayrollSheet, BankAccount, BankEntry, Budget, StockRequest, InventoryItem, PharmPurchase, PharmPurchaseLine)
from ..notify import notify
from ..opsflow import add_to_queue, today, tell_staff
from ..wallet import wallet_post
from .records import _invoice, make_router, ser

now = datetime.utcnow


# ------------------------------------------------------------------ hooks
def _given_now(o):
    if getattr(o, "status", None) in ("given", None) and not getattr(o, "given_at", None):
        o.given_at = now().strftime("%Y-%m-%dT%H:%M")


def _med_checked(db, user, o, data):
    """Safety first: the drug is filled in from the prescription, and a medicine the patient is allergic to is not given."""
    if o.prescription_id:
        rx = db.query(Prescription).filter(Prescription.id == o.prescription_id, Prescription.clinic_id == user.clinic_id).first()
        if not rx:
            raise HTTPException(422, "Choose a prescription from this clinic.")
        o.drug, o.dose = o.drug or rx.drug, o.dose or rx.dosage
        o.patient_id = o.patient_id or rx.patient_id
    if not o.drug:
        raise HTTPException(422, "Drug is required.")
    p = db.get(Patient, o.patient_id) if o.patient_id else None
    if p and o.status == "given" and p.allergies and o.drug.strip().lower() in p.allergies.lower():
        raise HTTPException(409, f"{p.full_name} has a recorded allergy that matches {o.drug}. Do not give it: record it as withheld and tell the doctor.")


def _complaint_updated(db, user, o, changes):
    if o.status in ("resolved", "closed") and not o.resolved_at:
        o.resolved_at, o.resolved_by = now(), user.full_name


def _queue_hook(o):
    o.queue_date = o.queue_date or today()


def _queue_created(db, user, o, data):
    o.queue_no = o.queue_no or f"Q{(db.query(func.count(type(o).id)).filter(type(o).clinic_id == o.clinic_id, type(o).queue_date == o.queue_date).scalar() or 1):03d}"
    p = db.get(Patient, o.patient_id) if o.patient_id else None
    if o.department != "reception":
        tell_staff(db, user.clinic_id, ("nurse",) if o.department == "triage" else ("doctor",) if o.department == "doctor" else (), "Patient in the queue",
                   f"{p.full_name if p else 'A patient'} ({o.queue_no}) is waiting for {o.department}.", link="/app/queue")


def _queue_updated(db, user, o, changes):
    if "status" in changes and o.status == "called":
        o.called_at, o.called_by = now(), user.full_name
        p = db.get(Patient, o.patient_id) if o.patient_id else None
        if p:
            notify(db, "You are being called", f"Please go to {o.department} ({o.queue_no}).", patient=p, link="/patient", text_sms=False)


def _exit_created(db, user, o, data):
    """The patient leaves: today's queue entries are closed, and a follow-up appointment is booked when a date was given."""
    for q in db.query(QueueEntry).filter(QueueEntry.clinic_id == user.clinic_id, QueueEntry.patient_id == o.patient_id, QueueEntry.queue_date == today(),
                                         QueueEntry.status.in_(("waiting", "called", "in_service"))):
        q.status = "done"
    o.exit_time = o.exit_time or now().strftime("%Y-%m-%dT%H:%M")
    p = db.get(Patient, o.patient_id)
    if o.follow_up_date:
        a = Appointment(clinic_id=user.clinic_id, patient_id=o.patient_id, scheduled_at=f"{o.follow_up_date}T09:00", reason=o.follow_up_reason or "Follow-up visit", status="scheduled")
        db.add(a)
        db.flush()
        o.appointment_id = a.id
        if p:
            notify(db, "Your follow-up appointment", f"Please come back on {o.follow_up_date}. {o.follow_up_reason or ''}".strip(), patient=p, link="/patient")


def _referral_created(db, user, o, data):
    if o.urgency in ("urgent", "emergency"):
        p = db.get(Patient, o.patient_id)
        tell_staff(db, user.clinic_id, ("doctor", "admin"), f"{o.urgency.capitalize()} referral", f"{p.full_name if p else 'A patient'} was referred to {o.destination or 'another facility'}.", link="/app/referrals", kind="alert")


def _referral_updated(db, user, o, changes):
    o.updated_by = user.full_name


def _bill(o):
    amt, paid = o.amount or 0, o.paid or 0
    o.status = "paid" if amt > 0 and paid >= amt else "partial" if paid > 0 else "unpaid"


def _bill_gate(db, user, o, data):
    if (o.paid or 0) > 0 and "amount" in data and (data["amount"] or 0) < o.paid:
        raise HTTPException(400, "The bill cannot be less than what was already paid.")


def _entry_updated(db, user, o, changes):
    if "reconciled" in changes:
        o.reconciled_by, o.reconciled_at = (user.full_name, now()) if o.reconciled else (None, None)


def _refund_created(db, user, o, data):
    inv = db.query(Invoice).filter(Invoice.id == o.invoice_id, Invoice.clinic_id == user.clinic_id).first()
    if not inv:
        raise HTTPException(422, "Choose an invoice from this clinic.")
    if (o.amount or 0) <= 0 or o.amount > (inv.paid or 0) + 0.001:
        raise HTTPException(422, f"The refund must be more than zero and no more than what was paid on {inv.invoice_no} (UGX {(inv.paid or 0):,.0f}).")
    o.patient_id, o.status = inv.patient_id, "requested"
    tell_staff(db, user.clinic_id, ("admin",), "Refund to approve", f"{user.full_name} asked to refund UGX {o.amount:,.0f} on {inv.invoice_no}.", link="/app/approvals")


def _refund_gate(db, user, o, data):
    if o.status != "requested":
        raise HTTPException(400, "Only a refund that is still waiting for approval can be changed.")


def _sheet_hook(o):
    o.net = (o.basic or 0) + (o.allowances or 0) - (o.deductions or 0)


def _sheet_created(db, user, o, data):
    if (o.net or 0) <= 0:
        raise HTTPException(422, "The net pay must be more than zero.")
    if db.query(PayrollSheet).filter(PayrollSheet.clinic_id == user.clinic_id, PayrollSheet.staff_id == o.staff_id, PayrollSheet.month == o.month, PayrollSheet.id != o.id).first():
        raise HTTPException(409, "A payroll sheet for this person and month already exists.")
    o.status = "draft"
    tell_staff(db, user.clinic_id, ("admin",), "Payroll to authorize", f"{user.full_name} prepared a payroll sheet for {o.month}.", link="/app/approvals")


def _sheet_gate(db, user, o, data):
    if o.status != "draft":
        raise HTTPException(400, "Only a draft payroll sheet can be changed. Ask the clinic admin to return it if it must be corrected.")


def _stock_request_created(db, user, o, data):
    it = db.query(InventoryItem).filter(InventoryItem.id == o.item_id, InventoryItem.clinic_id == user.clinic_id).first()
    if not it:
        raise HTTPException(422, "Choose a medicine or supply from the stock list. If it is new, add it on the Stock page first.")
    if (o.quantity or 0) <= 0:
        raise HTTPException(422, "Enter how many are needed.")
    o.item_name, o.unit, o.status = it.name, it.unit, "requested"
    tell_staff(db, user.clinic_id, ("admin",), "Stock requested", f"{user.full_name} asked for {o.quantity:g} {it.unit or ''} {it.name}.".replace("  ", " "), link="/app/approvals", kind="pharmacy")


def _stock_request_gate(db, user, o, data):
    if o.status != "requested":
        raise HTTPException(400, "Only a request that is still waiting can be changed.")


routers = [
    make_router("stock_requests", StockRequest, {"item_id": "int", "quantity": "float", "urgency": "str", "reason": "str"},
                required=["item_id", "quantity"], author="recorded_by", noun="stock request", after_create=_stock_request_created, gate=_stock_request_gate),
    # ---------------------------------------------------------------- nurse
    make_router("nursing_assess", NursingAssessment,
                {"patient_id": "int", "encounter_id": "int", "complaints": "str", "general_condition": "str", "consciousness": "str", "pain_score": "str", "mobility": "str", "skin": "str",
                 "nursing_diagnosis": "str", "care_plan": "str", "notes": "str"}, required=["patient_id"], author="recorded_by", noun="nursing assessment"),
    make_router("med_admin", MedAdmin,
                {"patient_id": "int", "prescription_id": "int", "drug": "str", "dose": "str", "route": "str", "scheduled_time": "str", "given_at": "str", "status": "str", "reason": "str", "notes": "str"},
                required=["patient_id"], author="recorded_by", noun="medication record", hook=_given_now, after_create=_med_checked),
    make_router("injections", Injection,
                {"patient_id": "int", "kind": "str", "name": "str", "dose": "str", "route": "str", "site": "str", "batch_no": "str", "expiry": "str", "given_at": "str", "next_due": "str", "status": "str", "notes": "str"},
                required=["patient_id", "name"], author="recorded_by", noun="injection or vaccination record", hook=_given_now),
    make_router("wound_care", WoundCare,
                {"patient_id": "int", "wound_site": "str", "wound_type": "str", "size": "str", "appearance": "str", "dressing": "str", "procedure_notes": "str", "next_dressing": "str", "status": "str"},
                required=["patient_id", "wound_site"], author="recorded_by", noun="wound care record"),
    make_router("procedures", NurseProcedure,
                {"patient_id": "int", "procedure_name": "str", "details": "str", "outcome": "str", "authorized_by": "str", "status": "str"},
                required=["patient_id", "procedure_name"], author="recorded_by", noun="nursing procedure"),
    make_router("specimens_nurse", NurseSpecimen,
                {"patient_id": "int", "specimen_type": "str", "test_requested": "str", "container_label": "str", "collected_at": "str", "status": "str", "notes": "str"},
                required=["patient_id", "specimen_type"], author="recorded_by", noun="specimen collection", hook=lambda o: setattr(o, "collected_at", o.collected_at or now().strftime("%Y-%m-%dT%H:%M"))),
    make_router("nursing_notes", NursingNote,
                {"patient_id": "int", "kind": "str", "note": "str", "follow_up_date": "str", "follow_up_done": "bool"},
                required=["patient_id", "note"], author="recorded_by", noun="nursing note"),
    # ---------------------------------------------------------------- reception and the shared queue
    make_router("queue", QueueEntry,
                {"patient_id": "int", "department": "str", "priority": "str", "status": "str", "notes": "str"},
                required=["patient_id"], author="added_by", noun="queue entry", hook=_queue_hook, after_create=_queue_created, after_update=_queue_updated),
    make_router("complaints", Complaint,
                {"patient_id": "int", "complainant": "str", "channel": "str", "subject": "str", "details": "str", "status": "str", "resolution": "str"},
                required=["subject"], author="recorded_by", noun="complaint", after_update=_complaint_updated),
    make_router("exits", ExitRecord,
                {"patient_id": "int", "instructions": "str", "follow_up_date": "str", "follow_up_reason": "str"},
                required=["patient_id"], author="recorded_by", noun="patient exit", after_create=_exit_created),
    make_router("referral_desk", Referral,
                {"patient_id": "int", "destination": "str", "specialty": "str", "reason": "str", "urgency": "str", "status": "str", "outcome": "str"},
                required=["patient_id", "destination"], author="created_by", number=("ref_no", "REF"), noun="referral", after_create=_referral_created, after_update=_referral_updated),
    # ---------------------------------------------------------------- accountant
    make_router("supplier_bills", SupplierBill,
                {"supplier_id": "int", "bill_no": "str", "description": "str", "bill_date": "str", "due_date": "str", "amount": "float"},
                required=["supplier_id", "amount"], author="recorded_by", noun="supplier bill", hook=_bill, gate=_bill_gate),
    make_router("bank_accounts", BankAccount, {"name": "str", "bank": "str", "account_no": "str", "currency": "str", "opening_balance": "float", "status": "str"},
                required=["name"], author="recorded_by", noun="bank account"),
    make_router("bank_entries", BankEntry,
                {"bank_account_id": "int", "entry_date": "str", "description": "str", "reference": "str", "money_in": "float", "money_out": "float", "reconciled": "bool"},
                required=["bank_account_id", "entry_date"], author="recorded_by", noun="bank entry", after_update=_entry_updated),
    make_router("budgets", Budget, {"category": "str", "period": "str", "amount": "float", "notes": "str"},
                required=["category", "period", "amount"], author="recorded_by", noun="budget line"),
    make_router("refunds", Refund, {"invoice_id": "int", "amount": "float", "method": "str", "reason": "str"},
                required=["invoice_id", "amount", "reason"], author="recorded_by", noun="refund", after_create=_refund_created, gate=_refund_gate),
    make_router("payroll_sheets", PayrollSheet, {"staff_id": "int", "month": "str", "basic": "float", "allowances": "float", "deductions": "float", "note": "str"},
                required=["staff_id", "month", "basic"], author="recorded_by", noun="payroll sheet", hook=_sheet_hook, after_create=_sheet_created, gate=_sheet_gate),
]

router = APIRouter(tags=["ops"])
admin_only = lambda user: (_ for _ in ()).throw(HTTPException(403, "Only the clinic admin can do this.")) if user.role != "admin" else None


# ------------------------------------------------------------------ approvals (clinic admin) and processing (accountant)
@router.post("/stock_requests/{rid}/reject")
def reject_stock_request(rid: int, payload: dict = Body(default={}), user=Depends(clinic_member), db: Session = Depends(get_db)):
    admin_only(user)
    o = db.query(StockRequest).filter(StockRequest.id == rid, StockRequest.clinic_id == user.clinic_id).first()
    if not o or o.status != "requested":
        raise HTTPException(400, "This request is not waiting for a decision.")
    o.status, o.decided_by, o.decided_at, o.decision_note = "rejected", user.full_name, now(), (payload.get("note") or "").strip()[:300] or None
    log(db, user, "stock_requests", "rejected", f"{user.full_name} turned down the request for {o.item_name} ({o.quantity:g})")
    tell_staff(db, user.clinic_id, ("pharmacist",), "Stock request declined", f"{o.item_name}: {o.decision_note or 'no reason given'}", link="/app/request-stock")
    db.commit()
    return ser(o)


@router.post("/stock_requests/{rid}/buy")
def buy_stock_request(rid: int, payload: dict = Body(...), user=Depends(clinic_member), db: Session = Depends(get_db)):
    """The admin approves and buys: a purchase order is made with the supplier and price, optionally paid from the clinic wallet now. The pharmacist then receives the delivery."""
    admin_only(user)
    from .pharmdesk import _today
    from ..models import Supplier
    from .. import stockkeeping as sk
    o = db.query(StockRequest).filter(StockRequest.id == rid, StockRequest.clinic_id == user.clinic_id).first()
    if not o or o.status != "requested":
        raise HTTPException(400, "This request is not waiting for a decision.")
    sup = db.query(Supplier).filter(Supplier.id == payload.get("supplier_id"), Supplier.clinic_id == user.clinic_id).first()
    if not sup:
        raise HTTPException(422, "Choose the supplier you are buying from.")
    try:
        qty, cost = float(payload.get("quantity") or o.quantity), float(payload.get("unit_cost"))
    except (TypeError, ValueError):
        raise HTTPException(422, "Enter the price of one unit.")
    if qty <= 0 or cost < 0:
        raise HTTPException(422, "Enter a quantity above zero and a price of zero or more.")
    it = db.get(InventoryItem, o.item_id)
    p = PharmPurchase(clinic_id=user.clinic_id, ref_no=sk.next_code(db, PharmPurchase, PharmPurchase.ref_no, user.clinic_id, "PUR"), supplier_id=sup.id, supplier_name=sup.name,
                      purchase_date=_today(), notes=f"Requested by {o.recorded_by}: {o.reason or 'no reason given'}"[:300], created_by=user.full_name, status="ordered")
    db.add(p)
    db.flush()
    db.add(PharmPurchaseLine(clinic_id=user.clinic_id, purchase_id=p.id, item_id=o.item_id, item_name=o.item_name, qty_ordered=qty, unit_cost=cost))
    p.total = round(qty * cost, 2)
    if payload.get("pay_from_wallet"):
        wallet_post(db, user.clinic, user, "stock_purchase", -p.total, method="wallet", reference=p.ref_no, description=f"Stock bought from {sup.name}: {o.item_name} x{qty:g}")
        p.paid_from_wallet = True
    o.status, o.decided_by, o.decided_at = "bought", user.full_name, now()
    o.supplier_id, o.supplier_name, o.unit_cost, o.total_cost, o.purchase_id, o.purchase_ref, o.quantity = sup.id, sup.name, cost, p.total, p.id, p.ref_no, qty
    log(db, user, "stock_requests", "bought", f"{user.full_name} approved and bought {o.item_name} x{qty:g} from {sup.name} ({p.ref_no}, UGX {p.total:,.0f})", {"paid_from_wallet": bool(p.paid_from_wallet)})
    tell_staff(db, user.clinic_id, ("pharmacist",), "Stock approved and bought", f"{o.item_name} x{qty:g} from {sup.name} ({p.ref_no}). Receive it when it arrives.", link="/app/request-stock", kind="pharmacy")
    db.commit()
    return ser(o)


@router.post("/refunds/{rid}/decide")
def decide_refund(rid: int, payload: dict = Body(...), user=Depends(clinic_member), db: Session = Depends(get_db)):
    admin_only(user)
    o = db.query(Refund).filter(Refund.id == rid, Refund.clinic_id == user.clinic_id).first()
    if not o:
        raise HTTPException(404, "Refund not found.")
    if o.status != "requested":
        raise HTTPException(400, "This refund was already decided.")
    st = payload.get("status")
    if st not in ("approved", "rejected"):
        raise HTTPException(422, "Choose approved or rejected.")
    o.status, o.decided_by = st, user.full_name
    log(db, user, "refunds", st, f"{user.full_name} {st} a refund of UGX {o.amount:,.0f}", {"refund": o.id, "invoice_id": o.invoice_id})
    tell_staff(db, user.clinic_id, ("accountant",), f"Refund {st}", f"UGX {o.amount:,.0f} refund was {st}.", link="/app/refunds")
    db.commit()
    return ser(o)


@router.post("/refunds/{rid}/process")
def process_refund(rid: int, user=Depends(module_guard("refunds", write=True)), db: Session = Depends(get_db)):
    o = db.query(Refund).filter(Refund.id == rid, Refund.clinic_id == user.clinic_id).first()
    if not o:
        raise HTTPException(404, "Refund not found.")
    if o.status != "approved":
        raise HTTPException(400, "Only an approved refund can be paid out.")
    inv = db.query(Invoice).filter(Invoice.id == o.invoice_id, Invoice.clinic_id == user.clinic_id).first()
    if not inv or o.amount > (inv.paid or 0) + 0.001:
        raise HTTPException(400, "The invoice no longer has that much paid on it.")
    wallet_post(db, user.clinic, user, "refund", -o.amount, method=o.method, reference=f"REF-{o.id:06d}", description=f"Refund on {inv.invoice_no}: {o.reason}", invoice_id=inv.id)
    inv.paid = (inv.paid or 0) - o.amount
    _invoice(inv)
    o.status, o.processed_by, o.processed_at = "paid", user.full_name, now()
    log(db, user, "refunds", "paid", f"{user.full_name} paid a refund of UGX {o.amount:,.0f} on {inv.invoice_no}", {"refund": o.id, "invoice": inv.invoice_no})
    db.commit()
    return ser(o)


@router.post("/payroll_sheets/{rid}/authorize")
def authorize_sheet(rid: int, payload: dict = Body(default={}), user=Depends(clinic_member), db: Session = Depends(get_db)):
    admin_only(user)
    o = db.query(PayrollSheet).filter(PayrollSheet.id == rid, PayrollSheet.clinic_id == user.clinic_id).first()
    if not o:
        raise HTTPException(404, "Payroll sheet not found.")
    if o.status != "draft":
        raise HTTPException(400, "Only a draft sheet can be authorized.")
    o.status, o.authorized_by = "authorized", user.full_name
    log(db, user, "payroll_sheets", "authorized", f"{user.full_name} authorized the payroll sheet for {o.month}", {"staff_id": o.staff_id, "net": o.net})
    tell_staff(db, user.clinic_id, ("accountant",), "Payroll authorized", f"The payroll sheet for {o.month} can now be paid.", link="/app/payroll")
    db.commit()
    return ser(o)


@router.post("/payroll_sheets/{rid}/return")
def return_sheet(rid: int, user=Depends(clinic_member), db: Session = Depends(get_db)):
    admin_only(user)
    o = db.query(PayrollSheet).filter(PayrollSheet.id == rid, PayrollSheet.clinic_id == user.clinic_id, PayrollSheet.status == "authorized").first()
    if not o:
        raise HTTPException(404, "No authorized sheet to return.")
    o.status, o.authorized_by = "draft", None
    log(db, user, "payroll_sheets", "returned", f"{user.full_name} returned the payroll sheet for {o.month} to the accountant")
    db.commit()
    return ser(o)


@router.post("/payroll_sheets/{rid}/process")
def process_sheet(rid: int, user=Depends(module_guard("payroll_sheets", write=True)), db: Session = Depends(get_db)):
    o = db.query(PayrollSheet).filter(PayrollSheet.id == rid, PayrollSheet.clinic_id == user.clinic_id).first()
    if not o:
        raise HTTPException(404, "Payroll sheet not found.")
    if o.status != "authorized":
        raise HTTPException(400, "The clinic admin must authorize this payroll sheet before it is paid.")
    staff = db.get(User, o.staff_id)
    sp = SalaryPayment(clinic_id=user.clinic_id, staff_id=o.staff_id, month=o.month, amount=o.net, note=o.note or f"Payroll sheet (basic {o.basic:,.0f}, allowances {o.allowances:,.0f}, deductions {o.deductions:,.0f})", paid_by=user.full_name)
    db.add(sp)
    db.flush()
    wallet_post(db, user.clinic, user, "salary", -(o.net or 0), method="wallet", description=f"Salary {o.month}: {staff.full_name if staff else ''}")
    o.status, o.salary_payment_id = "paid", sp.id
    log(db, user, "payroll_sheets", "paid", f"{user.full_name} paid the salary for {o.month}: UGX {o.net:,.0f}", {"staff": staff.full_name if staff else None})
    db.commit()
    return ser(o)


class _Pay(dict):
    pass


@router.post("/supplier_bills/{rid}/pay")
def pay_bill(rid: int, payload: dict = Body(...), user=Depends(module_guard("supplier_bills", write=True)), db: Session = Depends(get_db)):
    o = db.query(SupplierBill).filter(SupplierBill.id == rid, SupplierBill.clinic_id == user.clinic_id).first()
    if not o:
        raise HTTPException(404, "Supplier bill not found.")
    try:
        amt = float(payload.get("amount"))
    except (TypeError, ValueError):
        raise HTTPException(422, "Enter the amount to pay.")
    if amt <= 0 or amt > (o.amount or 0) - (o.paid or 0) + 0.001:
        raise HTTPException(400, f"The balance on this bill is UGX {(o.amount or 0) - (o.paid or 0):,.0f}.")
    method = (payload.get("method") or "wallet").strip()
    if method == "wallet":
        wallet_post(db, user.clinic, user, "supplier_payment", -amt, method="wallet", reference=o.bill_no, description=f"Supplier bill {o.bill_no or o.id}: {o.description or ''}")
    o.paid = (o.paid or 0) + amt
    _bill(o)
    log(db, user, "supplier_bills", "paid", f"{user.full_name} paid UGX {amt:,.0f} on supplier bill {o.bill_no or o.id}", {"method": method, "balance": (o.amount or 0) - (o.paid or 0)})
    db.commit()
    return ser(o)


# ------------------------------------------------------------------ payments: the accountant verifies each one
@router.get("/fin/payments")
def payments(user=Depends(module_guard("accounts")), db: Session = Depends(get_db)):
    if user.role not in ("admin", "accountant"):
        raise HTTPException(403, "Your role cannot open payments.")
    from ..models import Payment
    cid = user.clinic_id
    invs = {i.id: i for i in db.query(Invoice).filter(Invoice.clinic_id == cid)}
    names = {p.id: p.full_name for p in db.query(Patient).filter(Patient.clinic_id == cid)}
    rows = db.query(Payment).filter(Payment.clinic_id == cid).order_by(Payment.id.desc()).limit(1000).all()
    return [{**ser(p), "receipt_no": f"RCT-{p.id:06d}", "invoice_no": invs[p.invoice_id].invoice_no if p.invoice_id in invs else None,
             "description": invs[p.invoice_id].description if p.invoice_id in invs else None,
             "patient_name": names.get(invs[p.invoice_id].patient_id) if p.invoice_id in invs else None} for p in rows]


@router.post("/fin/payments/{pid}/verify")
def verify_payment(pid: int, user=Depends(module_guard("accounts", write=True)), db: Session = Depends(get_db)):
    from ..models import Payment
    p = db.query(Payment).filter(Payment.id == pid, Payment.clinic_id == user.clinic_id).first()
    if not p:
        raise HTTPException(404, "Payment not found.")
    if p.verified:
        return ser(p)
    p.verified, p.verified_by, p.verified_at = True, user.full_name, now()
    log(db, user, "billing", "verified", f"{user.full_name} verified payment RCT-{p.id:06d} (UGX {p.amount:,.0f})")
    db.commit()
    return ser(p)


# ------------------------------------------------------------------ appointment reminders
def _remind(db, user, a):
    p = db.get(Patient, a.patient_id)
    if not p or not p.phone:
        return False
    when = (a.scheduled_at or "").replace("T", " at ")
    notify(db, "Appointment reminder", f"You have an appointment at {user.clinic.name} on {when}" + (f" with {a.doctor_name}." if a.doctor_name else "."), patient=p, link="/patient")
    return True


@router.post("/ops/appointments/{aid}/remind")
def remind_one(aid: int, user=Depends(module_guard("appointments", write=True)), db: Session = Depends(get_db)):
    a = db.query(Appointment).filter(Appointment.id == aid, Appointment.clinic_id == user.clinic_id).first()
    if not a:
        raise HTTPException(404, "Appointment not found.")
    if a.status != "scheduled":
        raise HTTPException(400, "Only a scheduled appointment can be reminded.")
    if not _remind(db, user, a):
        raise HTTPException(400, "This patient has no phone number on record.")
    log(db, user, "appointments", "reminded", f"{user.full_name} sent an appointment reminder")
    db.commit()
    from ..notify import flush_sms
    flush_sms()
    return {"ok": True}


@router.post("/ops/appointments/remind-day")
def remind_day(payload: dict = Body(default={}), user=Depends(module_guard("appointments", write=True)), db: Session = Depends(get_db)):
    day = payload.get("date") or (now() + timedelta(days=1)).strftime("%Y-%m-%d")
    rows = db.query(Appointment).filter(Appointment.clinic_id == user.clinic_id, Appointment.status == "scheduled", Appointment.scheduled_at.like(f"{day}%")).all()
    sent = sum(1 for a in rows if _remind(db, user, a))
    log(db, user, "appointments", "reminded", f"{user.full_name} sent {sent} appointment reminders for {day}")
    db.commit()
    from ..notify import flush_sms
    flush_sms()
    return {"date": day, "appointments": len(rows), "sent": sent}


# ------------------------------------------------------------------ everyone's own activity log
FINANCIAL = ("billing", "accounts", "payroll", "payroll_sheets", "refunds", "supplier_bills", "suppliers", "bank_accounts", "bank_entries", "budgets", "wallet", "prices")


def _item(a):
    return {"id": a.id, "user_name": a.user_name, "role": a.role, "module": a.module, "action": a.action, "summary": a.summary, "created_at": a.created_at.isoformat()}


@router.get("/ops/my-activity")
def my_activity(scope: str = "mine", user=Depends(module_guard("my_activity")), db: Session = Depends(get_db)):
    """Nurses and receptionists see their own activities. The accountant also sees all financial activities in the clinic."""
    q = db.query(Activity).filter(Activity.clinic_id == user.clinic_id)
    if scope == "financial" and user.role in ("accountant", "admin"):
        q = q.filter(Activity.module.in_(FINANCIAL))
    else:
        q = q.filter(Activity.user_id == user.id)
    return [_item(a) for a in q.order_by(Activity.id.desc()).limit(300)]


# ------------------------------------------------------------------ the nursing and reception reports (any date range; printed or downloaded on the page)
def _range(start, end):
    s = datetime.strptime(start or today(), "%Y-%m-%d")
    e = datetime.strptime(end or start or today(), "%Y-%m-%d") + timedelta(days=1)
    if e <= s or (e - s).days > 400:
        raise HTTPException(422, "Choose a valid date range (up to 400 days).")
    return s, e


def _names(db, cid):
    return {p.id: p.full_name for p in db.query(Patient).filter(Patient.clinic_id == cid)}


@router.get("/ops/report/nursing")
def nursing_report(start: str | None = None, end: str | None = None, user=Depends(module_guard("reports_ops")), db: Session = Depends(get_db)):
    s, e = _range(start, end)
    cid, names = user.clinic_id, _names(db, user.clinic_id)
    count = lambda m, *f: db.query(m).filter(m.clinic_id == cid, m.created_at >= s, m.created_at < e, *f).count()
    by_nurse = {}
    for m, label in ((Visit, "Vital signs and triage"), (NursingAssessment, "Nursing assessments"), (MedAdmin, "Medicines given or withheld"), (Injection, "Injections and vaccinations"),
                     (WoundCare, "Wound care"), (NurseProcedure, "Procedures"), (NurseSpecimen, "Specimens collected"), (NursingNote, "Nursing notes")):
        col = m.recorded_by
        for who, n in db.query(col, func.count(m.id)).filter(m.clinic_id == cid, m.created_at >= s, m.created_at < e).group_by(col):
            by_nurse.setdefault(who or "—", {})[label] = n
    summary = [["Vital signs and triage", count(Visit)], ["Nursing assessments", count(NursingAssessment)], ["Medicines given", count(MedAdmin, MedAdmin.status == "given")],
               ["Medicines withheld, refused or delayed", count(MedAdmin, MedAdmin.status != "given")], ["Injections", count(Injection, Injection.kind == "injection")],
               ["Vaccinations", count(Injection, Injection.kind == "vaccination")], ["Wound care", count(WoundCare)], ["Procedures", count(NurseProcedure)],
               ["Specimens collected", count(NurseSpecimen)], ["Referrals", count(Referral)], ["Emergency notes", count(NursingNote, NursingNote.kind == "emergency")]]
    fu = db.query(NursingNote).filter(NursingNote.clinic_id == cid, NursingNote.follow_up_date >= s.strftime("%Y-%m-%d"), NursingNote.follow_up_date < e.strftime("%Y-%m-%d")).order_by(NursingNote.follow_up_date).all()
    return {"start": s.strftime("%Y-%m-%d"), "end": (e - timedelta(days=1)).strftime("%Y-%m-%d"), "summary": summary, "by_nurse": by_nurse,
            "followups": [{"id": n.id, "follow_up_date": n.follow_up_date, "patient_name": names.get(n.patient_id), "note": n.note, "done": bool(n.follow_up_done), "recorded_by": n.recorded_by} for n in fu]}


@router.get("/ops/report/reception")
def reception_report(start: str | None = None, end: str | None = None, user=Depends(module_guard("reports_ops")), db: Session = Depends(get_db)):
    s, e = _range(start, end)
    cid, names = user.clinic_id, _names(db, user.clinic_id)
    a0, a1 = s.strftime("%Y-%m-%d"), (e - timedelta(days=1)).strftime("%Y-%m-%d") + "T99"
    appts = db.query(Appointment).filter(Appointment.clinic_id == cid, Appointment.scheduled_at >= a0, Appointment.scheduled_at <= a1).order_by(Appointment.scheduled_at).all()
    st = lambda x: sum(1 for a in appts if a.status == x)
    q = db.query(QueueEntry).filter(QueueEntry.clinic_id == cid, QueueEntry.queue_date >= a0, QueueEntry.queue_date <= a1[:10]).order_by(QueueEntry.id).all()
    count = lambda m, *f: db.query(m).filter(m.clinic_id == cid, m.created_at >= s, m.created_at < e, *f).count()
    summary = [["Appointments booked for the period", len(appts)], ["Checked in", st("checked_in") + st("completed")], ["Cancelled", st("cancelled")], ["Still scheduled", st("scheduled")],
               ["New patients registered", count(Patient)], ["Patients in the queue", len(q)], ["Patients who left after service", sum(1 for x in q if x.status == "done")],
               ["Complaints received", count(Complaint)], ["Complaints resolved", count(Complaint, Complaint.status.in_(("resolved", "closed")))], ["Referrals arranged", count(Referral)], ["Patients exited", count(ExitRecord)]]
    return {"start": a0, "end": a1[:10], "summary": summary,
            "appointments": [{"id": a.id, "scheduled_at": (a.scheduled_at or "").replace("T", " "), "patient_name": names.get(a.patient_id), "doctor_name": a.doctor_name, "reason": a.reason, "status": a.status} for a in appts],
            "attendance": [{"id": x.id, "queue_date": x.queue_date, "queue_no": x.queue_no, "patient_name": names.get(x.patient_id), "department": x.department, "priority": x.priority, "status": x.status,
                            "added_by": x.added_by} for x in q]}
