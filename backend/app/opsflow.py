"""Small helpers shared by the nurse, reception and accounting records: the patient queue, alerts for the people who must act, and the dashboard numbers."""
from datetime import datetime, timedelta
from sqlalchemy import func
from .models import (Appointment, BankEntry, Budget, Complaint, Injection, Invoice, MedAdmin, NurseProcedure, NurseSpecimen, NursingAssessment, NursingNote, Patient,
                     PayrollSheet, Payment, QueueEntry, Refund, Referral, SupplierBill, User, Visit, WoundCare)
from .notify import notify, users_with_role
from .roles import module_level


def today():
    return datetime.utcnow().strftime("%Y-%m-%d")


def next_queue_no(db, clinic_id):
    n = db.query(func.count(QueueEntry.id)).filter(QueueEntry.clinic_id == clinic_id, QueueEntry.queue_date == today()).scalar() or 0
    return f"Q{n + 1:03d}"


def add_to_queue(db, user, patient_id, department="triage", priority="normal", notes=None, encounter_id=None):
    """Puts a patient at the end of today's queue (once: a patient already waiting is not added twice)."""
    open_ = db.query(QueueEntry).filter(QueueEntry.clinic_id == user.clinic_id, QueueEntry.patient_id == patient_id, QueueEntry.queue_date == today(),
                                        QueueEntry.status.in_(("waiting", "called", "in_service")), QueueEntry.department == department).first()
    if open_:
        return open_
    q = QueueEntry(clinic_id=user.clinic_id, patient_id=patient_id, encounter_id=encounter_id, queue_date=today(), queue_no=next_queue_no(db, user.clinic_id),
                   department=department, priority=priority, status="waiting", notes=notes, added_by=user.full_name)
    db.add(q)
    db.flush()
    return q


def tell_staff(db, clinic_id, roles, title, body="", link=None, kind="info"):
    """An alert on the bell for everyone who holds one of these roles. No SMS: these are working alerts, not messages to patients."""
    notify(db, title, body, users=users_with_role(db, clinic_id, *roles), link=link, kind=kind, clinic_id=clinic_id, text_sms=False)


def queue_on_checkin(db, user, o, changes):
    """An appointment that becomes 'checked in' puts the patient in today's queue and tells the nurses."""
    if "status" not in changes or o.status != "checked_in":
        return
    q = add_to_queue(db, user, o.patient_id, "triage", notes=o.reason)
    p = db.get(Patient, o.patient_id)
    tell_staff(db, user.clinic_id, ("nurse",), "Patient checked in", f"{p.full_name if p else 'A patient'} is in the queue ({q.queue_no}).", link="/app/queue")


def triage_alert(db, user, o, data):
    """A vitals record triaged as emergency or urgent tells the doctors straight away."""
    if o.triage_level in ("emergency", "urgent"):
        p = db.get(Patient, o.patient_id)
        tell_staff(db, user.clinic_id, ("doctor",), f"{o.triage_level.capitalize()} patient", f"{p.full_name if p else 'A patient'} was triaged as {o.triage_level}.", link="/app/desk", kind="alert")


def dashboard_numbers(db, user):
    """The numbers that the nurse, receptionist and accountant dashboards show. Only what the person's role may open is counted."""
    cid, cls = user.clinic_id, user.clinic.clinic_class
    can = lambda m: module_level(cls, user.role, m)
    now = datetime.utcnow()
    start, d = now.replace(hour=0, minute=0, second=0, microsecond=0), today()
    n = lambda m, *f: db.query(m).filter(m.clinic_id == cid, *f).count()
    out = {}
    if can("queue"):
        out["queue_waiting"] = n(QueueEntry, QueueEntry.queue_date == d, QueueEntry.status == "waiting")
        out["queue_served"] = n(QueueEntry, QueueEntry.queue_date == d, QueueEntry.status == "done")
    if can("nursing_assess"):
        out["assessments_today"] = n(NursingAssessment, NursingAssessment.created_at >= start)
        out["meds_given_today"] = n(MedAdmin, MedAdmin.created_at >= start, MedAdmin.status == "given")
        out["injections_today"] = n(Injection, Injection.created_at >= start)
        out["wounds_today"] = n(WoundCare, WoundCare.created_at >= start)
        out["procedures_today"] = n(NurseProcedure, NurseProcedure.created_at >= start)
        out["specimens_today"] = n(NurseSpecimen, NurseSpecimen.created_at >= start)
        out["followups_due"] = n(NursingNote, NursingNote.follow_up_date.isnot(None), NursingNote.follow_up_date <= d, NursingNote.follow_up_done.is_(False))
    if can("referral_desk"):
        out["referrals_open"] = n(Referral, Referral.status == "sent")
    if can("complaints"):
        out["complaints_open"] = n(Complaint, Complaint.status.in_(("open", "investigating")))
    if can("exits"):
        out["exits_today"] = n(QueueEntry, QueueEntry.queue_date == d, QueueEntry.status == "done")
    if user.role in ("admin", "accountant"):
        out["payments_unverified"] = n(Payment, Payment.verified.isnot(True))
        out["bills_due"] = n(SupplierBill, SupplierBill.status != "paid", SupplierBill.due_date.isnot(None), SupplierBill.due_date <= d)
        out["bank_unreconciled"] = n(BankEntry, BankEntry.reconciled.isnot(True))
        out["refunds_pending"] = n(Refund, Refund.status.in_(("requested", "approved")))
        out["payroll_drafts"] = n(PayrollSheet, PayrollSheet.status.in_(("draft", "authorized")))
        month = d[:7]
        spent = {}
        from .models import Expense
        for e in db.query(Expense).filter(Expense.clinic_id == cid, Expense.expense_date.like(f"{month}%")):
            spent[e.category or "Other"] = spent.get(e.category or "Other", 0) + (e.amount or 0)
        out["budgets_over"] = sum(1 for b in db.query(Budget).filter(Budget.clinic_id == cid, Budget.period == month) if spent.get(b.category, 0) > (b.amount or 0) > 0)
    return out
