"""The accountant's books: cashbook, receivables, payables, budget against actual spending, financial statements and daily/weekly/monthly/annual reports.
Everything here is worked out from the records the clinic already keeps (invoices, payments, the wallet ledger, expenses, salaries, supplier bills, bank entries),
so the figures always agree with the rest of the system. Only the clinic admin and the accountant can open them."""
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import clinic_member
from ..models import BankAccount, BankEntry, Budget, Expense, Invoice, Patient, Payment, Refund, SalaryPayment, Supplier, SupplierBill, WalletTx
from ..roles import REPORT_ROLES
from .records import ser

router = APIRouter(prefix="/fin", tags=["finance"])


def books(user=Depends(clinic_member)):
    if user.role not in REPORT_ROLES:
        raise HTTPException(403, "Your role cannot open the financial books.")
    return user


def _d(s, default=None):
    try:
        return datetime.strptime(s, "%Y-%m-%d") if s else default
    except ValueError:
        raise HTTPException(422, "Dates must look like 2026-12-31.")


def _span(start, end):
    s = _d(start, datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0))
    e = _d(end, s) + timedelta(days=1)
    if e <= s or (e - s).days > 800:
        raise HTTPException(422, "Choose a valid date range.")
    return s, e


# ------------------------------------------------------------------ cashbook: every movement of the clinic wallet, with a running balance
@router.get("/cashbook")
def cashbook(start: str | None = None, end: str | None = None, user=Depends(books), db: Session = Depends(get_db)):
    s, e = _span(start, end)
    cid = user.clinic_id
    before = db.query(WalletTx).filter(WalletTx.clinic_id == cid, WalletTx.created_at < s).order_by(WalletTx.id.desc()).first()
    rows = db.query(WalletTx).filter(WalletTx.clinic_id == cid, WalletTx.created_at >= s, WalletTx.created_at < e).order_by(WalletTx.id).all()
    if before and before.balance_after is not None:
        opening = before.balance_after
    else:                                   # nothing before this period: work back from the first line of the period
        opening = (rows[0].balance_after - rows[0].amount) if rows and rows[0].balance_after is not None else 0.0
    money_in = sum(r.amount for r in rows if (r.amount or 0) > 0)
    money_out = -sum(r.amount for r in rows if (r.amount or 0) < 0)
    by_method, by_kind = {}, {}
    for r in rows:
        by_method[r.method or "other"] = by_method.get(r.method or "other", 0) + (r.amount or 0)
        by_kind[r.kind or "other"] = by_kind.get(r.kind or "other", 0) + (r.amount or 0)
    return {"start": s.strftime("%Y-%m-%d"), "end": (e - timedelta(days=1)).strftime("%Y-%m-%d"), "opening": opening, "money_in": money_in, "money_out": money_out,
            "closing": opening + money_in - money_out, "balance_now": user.clinic.wallet_balance or 0, "by_method": by_method, "by_kind": by_kind, "rows": [ser(r) for r in rows]}


# ------------------------------------------------------------------ receivables: who still owes the clinic, and for how long
@router.get("/receivables")
def receivables(user=Depends(books), db: Session = Depends(get_db)):
    cid, today = user.clinic_id, datetime.utcnow()
    names = {p.id: p for p in db.query(Patient).filter(Patient.clinic_id == cid)}
    owing = [i for i in db.query(Invoice).filter(Invoice.clinic_id == cid, Invoice.status != "paid").order_by(Invoice.id.desc()) if (i.amount or 0) - (i.paid or 0) > 0.001]
    buckets = {"0-30": 0.0, "31-60": 0.0, "61-90": 0.0, "90+": 0.0}
    by_patient, invoices = {}, []
    for i in owing:
        bal, age = (i.amount or 0) - (i.paid or 0), (today - i.created_at).days
        b = "0-30" if age <= 30 else "31-60" if age <= 60 else "61-90" if age <= 90 else "90+"
        buckets[b] += bal
        p = names.get(i.patient_id)
        row = by_patient.setdefault(i.patient_id, {"patient_id": i.patient_id, "patient_name": p.full_name if p else "—", "phone": p.phone if p else None, "invoices": 0, "balance": 0.0, "oldest_days": 0})
        row["invoices"] += 1
        row["balance"] += bal
        row["oldest_days"] = max(row["oldest_days"], age)
        invoices.append({**ser(i), "patient_name": row["patient_name"], "balance": bal, "age_days": age, "bucket": b})
    return {"total": sum(buckets.values()), "buckets": buckets, "patients": sorted(by_patient.values(), key=lambda r: -r["balance"]), "invoices": invoices}


# ------------------------------------------------------------------ payables: what the clinic owes its suppliers
@router.get("/payables")
def payables(user=Depends(books), db: Session = Depends(get_db)):
    cid, today = user.clinic_id, datetime.utcnow().strftime("%Y-%m-%d")
    sup = {s.id: s.name for s in db.query(Supplier).filter(Supplier.clinic_id == cid)}
    bills = [b for b in db.query(SupplierBill).filter(SupplierBill.clinic_id == cid, SupplierBill.status != "paid").order_by(SupplierBill.due_date) if (b.amount or 0) - (b.paid or 0) > 0.001]
    by_sup, rows = {}, []
    for b in bills:
        bal = (b.amount or 0) - (b.paid or 0)
        overdue = bool(b.due_date and b.due_date < today)
        r = by_sup.setdefault(b.supplier_id, {"supplier_id": b.supplier_id, "supplier_name": sup.get(b.supplier_id, "—"), "bills": 0, "balance": 0.0, "overdue": 0.0})
        r["bills"] += 1
        r["balance"] += bal
        r["overdue"] += bal if overdue else 0
        rows.append({**ser(b), "supplier_name": sup.get(b.supplier_id, "—"), "balance": bal, "overdue": overdue})
    return {"total": sum(r["balance"] for r in by_sup.values()), "overdue": sum(r["overdue"] for r in by_sup.values()), "suppliers": sorted(by_sup.values(), key=lambda r: -r["balance"]), "bills": rows}


# ------------------------------------------------------------------ budget against actual spending for one month
@router.get("/budget-report")
def budget_report(month: str | None = None, user=Depends(books), db: Session = Depends(get_db)):
    cid = user.clinic_id
    month = month or datetime.utcnow().strftime("%Y-%m")
    actual = {}
    for x in db.query(Expense).filter(Expense.clinic_id == cid, Expense.expense_date.like(f"{month}%")):
        actual[x.category or "Other"] = actual.get(x.category or "Other", 0) + (x.amount or 0)
    sal = db.query(func.coalesce(func.sum(SalaryPayment.amount), 0)).filter(SalaryPayment.clinic_id == cid, SalaryPayment.month == month).scalar() or 0
    actual["Salaries"] = actual.get("Salaries", 0) + float(sal)
    lines = []
    for b in db.query(Budget).filter(Budget.clinic_id == cid, Budget.period == month).order_by(Budget.category):
        spent = actual.pop(b.category, 0.0)
        lines.append({"id": b.id, "category": b.category, "budget": b.amount or 0, "actual": spent, "remaining": (b.amount or 0) - spent,
                      "used_pct": round(100 * spent / b.amount) if b.amount else None, "over": spent > (b.amount or 0) > 0})
    unbudgeted = [{"category": k, "actual": v} for k, v in sorted(actual.items()) if v]
    return {"month": month, "lines": lines, "unbudgeted": unbudgeted, "total_budget": sum(l["budget"] for l in lines), "total_actual": sum(l["actual"] for l in lines) + sum(u["actual"] for u in unbudgeted)}


# ------------------------------------------------------------------ the figures for any period
def _figures(db, cid, s, e):
    invs = db.query(Invoice).filter(Invoice.clinic_id == cid, Invoice.created_at >= s, Invoice.created_at < e).all()
    pays = db.query(Payment).filter(Payment.clinic_id == cid, Payment.created_at >= s, Payment.created_at < e).all()
    d0, d1 = s.strftime("%Y-%m-%d"), (e - timedelta(days=1)).strftime("%Y-%m-%d")
    exps = db.query(Expense).filter(Expense.clinic_id == cid, func.coalesce(Expense.expense_date, "") >= d0, func.coalesce(Expense.expense_date, "") <= d1).all()
    wal = db.query(WalletTx).filter(WalletTx.clinic_id == cid, WalletTx.created_at >= s, WalletTx.created_at < e).all()
    spend = {}
    for x in exps:
        spend[x.category or "Other"] = spend.get(x.category or "Other", 0) + (x.amount or 0)
    kind = lambda k: -sum(w.amount or 0 for w in wal if w.kind == k)
    by_method = {}
    for p in pays:
        by_method[p.method or "other"] = by_method.get(p.method or "other", 0) + (p.amount or 0)
    salaries, suppliers, refunds = kind("salary"), kind("supplier_payment"), kind("refund")
    expenses = sum(spend.values())
    collected = sum(p.amount or 0 for p in pays)
    return {"billed": sum(i.amount or 0 for i in invs), "invoices": len(invs), "collected": collected, "payments": len(pays), "by_method": by_method, "expenses": expenses, "expenses_by_category": spend,
            "salaries": salaries, "supplier_payments": suppliers, "refunds": refunds, "net": collected - refunds - expenses - salaries - suppliers}


@router.get("/statements")
def statements(start: str | None = None, end: str | None = None, user=Depends(books), db: Session = Depends(get_db)):
    """Income statement for the period (cash basis) and a balance snapshot as of today."""
    cid = user.clinic_id
    s, e = _span(start, end)
    f = _figures(db, cid, s, e)
    accounts = db.query(BankAccount).filter(BankAccount.clinic_id == cid, BankAccount.status == "active").all()
    bank = {a.id: a.opening_balance or 0 for a in accounts}
    for x in db.query(BankEntry).filter(BankEntry.clinic_id == cid):
        if x.bank_account_id in bank:
            bank[x.bank_account_id] += (x.money_in or 0) - (x.money_out or 0)
    rec, pay = receivables(user, db), payables(user, db)
    cash, banks = user.clinic.wallet_balance or 0, sum(bank.values())
    return {"start": s.strftime("%Y-%m-%d"), "end": (e - timedelta(days=1)).strftime("%Y-%m-%d"), "income": f,
            "position": {"wallet_cash": cash, "bank": banks, "receivables": rec["total"], "payables": pay["total"], "net_position": cash + banks + rec["total"] - pay["total"]},
            "bank_accounts": [{"id": a.id, "name": a.name, "balance": bank[a.id]} for a in accounts]}


@router.get("/report")
def report(period: str = "daily", date: str | None = None, user=Depends(books), db: Session = Depends(get_db)):
    """daily | weekly | monthly | annual. The rows break the period down by day (or by month for a year)."""
    cid = user.clinic_id
    d = _d(date, datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0))
    if period == "daily":
        s, e = d, d + timedelta(days=1)
    elif period == "weekly":
        s = d - timedelta(days=d.weekday())
        e = s + timedelta(days=7)
    elif period == "monthly":
        s = d.replace(day=1)
        e = (s + timedelta(days=32)).replace(day=1)
    elif period == "annual":
        s, e = d.replace(month=1, day=1), d.replace(year=d.year + 1, month=1, day=1)
    else:
        raise HTTPException(422, "Choose daily, weekly, monthly or annual.")
    rows, cur = [], s
    while cur < e:
        nxt = (cur + timedelta(days=32)).replace(day=1) if period == "annual" else cur + timedelta(days=1)
        f = _figures(db, cid, cur, nxt)
        rows.append({"label": cur.strftime("%Y-%m") if period == "annual" else cur.strftime("%a %d %b"), "billed": f["billed"], "collected": f["collected"], "expenses": f["expenses"] + f["salaries"] + f["supplier_payments"], "net": f["net"]})
        cur = nxt
    return {"period": period, "start": s.strftime("%Y-%m-%d"), "end": (e - timedelta(days=1)).strftime("%Y-%m-%d"), "figures": _figures(db, cid, s, e), "rows": rows}
