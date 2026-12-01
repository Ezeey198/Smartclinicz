"""The rest of the standalone pharmacy's work (organisation class P), taken from the pharmacy management document:
medicine categories, the customer register, prescriptions (seller records, admin verifies), returns and refunds (seller requests, admin approves),
expired / damaged disposals, quarantine and recall of batches, physical stock-taking with the discrepancy register, purchase orders with goods-received notes,
supplier payments, credit sales and customer debts, daily cash reconciliation, the operating and safety registers, and the record reports.
Every stock change goes to the stock movement register, every action is logged, and nothing completed is deleted."""
import json
from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session
from .. import phstock as ph
from ..activity import log
from ..database import get_db
from ..deps import clinic_admin_only, module_guard
from ..models import (Disposal, Expense, MedicineCategory, PharmCustomer, PharmPurchase, PharmPurchaseLine, PharmRegister, PharmReturn, PharmRx, PharmStockTake,
                      PharmStockTakeLine, Product, Purchase, PurchaseLine, Sale, SaleLine, StockAdjustment, StockBatch, Supplier, User, role_list)
from ..notify import flush_sms, notify_roles
from ..stockkeeping import next_code
from ..wallet import wallet_post
from .pharmacy import _check_expiry
from .records import ser

router = APIRouter(prefix="/ph", tags=["pharmacy-operations"])
r_products, w_products = module_guard("products"), module_guard("products", write=True)
r_customers, w_customers = module_guard("customers"), module_guard("customers", write=True)
w_rx, w_returns = module_guard("prescriptions", write=True), module_guard("returns", write=True)
w_count, w_reg, w_fin = module_guard("stocktake", write=True), module_guard("registers", write=True), module_guard("finance", write=True)
r_sales = module_guard("sales")
METHODS = Literal["cash", "mobile_money", "card"]
SOON = 90


def _today():
    return datetime.utcnow().strftime("%Y-%m-%d")


def _date(d, what="date"):
    try:
        return datetime.strptime(d, "%Y-%m-%d").strftime("%Y-%m-%d")
    except (TypeError, ValueError):
        raise HTTPException(422, f"Enter a real {what}.")


def _range(start, end):
    a = datetime.strptime(_date(start or _today()), "%Y-%m-%d")
    b = datetime.strptime(_date(end or start or _today()), "%Y-%m-%d") + timedelta(days=1)
    return a, b


def _is_admin(user):
    return user.role == "admin"


def tell_admin(db, user, title, body, link):
    if not _is_admin(user):
        notify_roles(db, user.clinic_id, ["admin"], title, body, link=link, kind="pharmacy")


def _product(db, user, pid) -> Product:
    p = db.query(Product).filter(Product.id == pid, Product.clinic_id == user.clinic_id).first()
    if not p:
        raise HTTPException(404, "Product not found.")
    return p


def _clean(v):
    return (v or "").strip() or None


# ------------------------------------------------------------------ medicine categories
@router.get("/categories")
def categories(user=Depends(r_products), db: Session = Depends(get_db)):
    used = {}
    for (c,) in db.query(Product.category).filter(Product.clinic_id == user.clinic_id):
        used[c] = used.get(c, 0) + 1
    rows = db.query(MedicineCategory).filter(MedicineCategory.clinic_id == user.clinic_id).order_by(MedicineCategory.name).all()
    return [{"id": c.id, "name": c.name, "description": c.description, "items": used.get(c.name, 0)} for c in rows]


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=300)


@router.post("/categories", status_code=201)
def add_category(body: CategoryIn, user=Depends(w_products), db: Session = Depends(get_db)):
    name = body.name.strip()
    if db.query(MedicineCategory.id).filter(MedicineCategory.clinic_id == user.clinic_id, MedicineCategory.name.ilike(name)).first():
        raise HTTPException(409, f"{name} already exists.")
    c = MedicineCategory(clinic_id=user.clinic_id, name=name, description=_clean(body.description))
    db.add(c)
    log(db, user, "products", "created", f"{user.full_name} added the medicine category {name}")
    db.commit()
    return {"id": c.id, "name": c.name, "description": c.description, "items": 0}


@router.patch("/categories/{cid}")
def edit_category(cid: int, body: CategoryIn, user=Depends(w_products), db: Session = Depends(get_db)):
    c = db.query(MedicineCategory).filter(MedicineCategory.id == cid, MedicineCategory.clinic_id == user.clinic_id).first()
    if not c:
        raise HTTPException(404, "Category not found.")
    old, new = c.name, body.name.strip()
    if new.lower() != old.lower() and db.query(MedicineCategory.id).filter(MedicineCategory.clinic_id == user.clinic_id, MedicineCategory.name.ilike(new)).first():
        raise HTTPException(409, f"{new} already exists.")
    c.name, c.description = new, _clean(body.description)
    for p in db.query(Product).filter(Product.clinic_id == user.clinic_id, Product.category == old):
        p.category = new
    log(db, user, "products", "updated", f"{user.full_name} changed the medicine category {old} to {new}")
    db.commit()
    return {"id": c.id, "name": c.name, "description": c.description}


@router.delete("/categories/{cid}")
def delete_category(cid: int, user=Depends(w_products), db: Session = Depends(get_db)):
    c = db.query(MedicineCategory).filter(MedicineCategory.id == cid, MedicineCategory.clinic_id == user.clinic_id).first()
    if not c:
        raise HTTPException(404, "Category not found.")
    if db.query(Product.id).filter(Product.clinic_id == user.clinic_id, Product.category == c.name).first():
        raise HTTPException(400, "Products still use this category. Move them to another category first.")
    db.delete(c)
    log(db, user, "products", "deleted", f"{user.full_name} removed the medicine category {c.name}")
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ customer register
def _customer(db, c):
    sales = db.query(Sale).filter(Sale.clinic_id == c.clinic_id, Sale.customer_id == c.id, Sale.status == "completed").all()
    return {"id": c.id, "name": c.name, "phone": c.phone, "address": c.address, "notes": c.notes, "created_by": c.created_by, "purchases": len(sales),
            "spent": round(sum(s.total or 0 for s in sales), 2), "last_purchase": max((s.created_at for s in sales), default=None) and max(s.created_at for s in sales).isoformat()}


@router.get("/customers")
def customers(user=Depends(r_customers), db: Session = Depends(get_db)):
    return [_customer(db, c) for c in db.query(PharmCustomer).filter(PharmCustomer.clinic_id == user.clinic_id).order_by(PharmCustomer.name).limit(1000)]


class CustomerIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=50)
    address: str | None = Field(default=None, max_length=300)
    notes: str | None = Field(default=None, max_length=300)


@router.post("/customers", status_code=201)
def add_customer(body: CustomerIn, user=Depends(w_customers), db: Session = Depends(get_db)):
    phone = _clean(body.phone)
    if phone and db.query(PharmCustomer.id).filter(PharmCustomer.clinic_id == user.clinic_id, PharmCustomer.phone == phone).first():
        raise HTTPException(409, "A customer with this phone number is already registered.")
    c = PharmCustomer(clinic_id=user.clinic_id, name=body.name.strip(), phone=phone, address=_clean(body.address), notes=_clean(body.notes), created_by=user.full_name)
    db.add(c)
    log(db, user, "customers", "created", f"{user.full_name} registered the customer {c.name}")
    db.commit()
    return _customer(db, c)


@router.patch("/customers/{cid}")
def edit_customer(cid: int, body: CustomerIn, user=Depends(w_customers), db: Session = Depends(get_db)):
    c = db.query(PharmCustomer).filter(PharmCustomer.id == cid, PharmCustomer.clinic_id == user.clinic_id).first()
    if not c:
        raise HTTPException(404, "Customer not found.")
    phone = _clean(body.phone)
    if phone and db.query(PharmCustomer.id).filter(PharmCustomer.clinic_id == user.clinic_id, PharmCustomer.phone == phone, PharmCustomer.id != c.id).first():
        raise HTTPException(409, "Another customer already has this phone number.")
    c.name, c.phone, c.address, c.notes = body.name.strip(), phone, _clean(body.address), _clean(body.notes)
    log(db, user, "customers", "updated", f"{user.full_name} updated the customer {c.name}")
    db.commit()
    return _customer(db, c)


@router.get("/customers/{cid}/history")
def customer_history(cid: int, user=Depends(r_customers), db: Session = Depends(get_db)):
    """Customer purchase history. A seller sees only what they sold; the admin sees everything."""
    c = db.query(PharmCustomer).filter(PharmCustomer.id == cid, PharmCustomer.clinic_id == user.clinic_id).first()
    if not c:
        raise HTTPException(404, "Customer not found.")
    q = db.query(Sale).filter(Sale.clinic_id == user.clinic_id, Sale.customer_id == cid)
    if not _is_admin(user):
        q = q.filter(Sale.sold_by_id == user.id)
    out = []
    for s in q.order_by(Sale.id.desc()).limit(100):
        items = db.query(SaleLine).filter(SaleLine.sale_id == s.id).all()
        out.append({"id": s.id, "receipt_no": s.receipt_no, "created_at": s.created_at.isoformat(), "total": s.total, "status": s.status, "payment_method": s.payment_method,
                    "items": "; ".join(f"{l.product_name} x{l.quantity:g}" for l in items)})
    return {"customer": _customer(db, c), "sales": out}


# ------------------------------------------------------------------ prescriptions
def _rx(r):
    try:
        items = json.loads(r.items) if r.items and r.items.startswith("[") else r.items
    except ValueError:
        items = r.items
    return {**ser(r), "items": items}


@router.get("/rx")
def rx_list(status: str | None = None, user=Depends(module_guard("prescriptions")), db: Session = Depends(get_db)):
    q = db.query(PharmRx).filter(PharmRx.clinic_id == user.clinic_id)
    if not _is_admin(user):
        q = q.filter((PharmRx.created_by_id == user.id) | (PharmRx.status == "verified"))
    if status:
        q = q.filter(PharmRx.status == status)
    return [_rx(r) for r in q.order_by(PharmRx.id.desc()).limit(500)]


class RxIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=150)
    customer_phone: str | None = Field(default=None, max_length=50)
    prescriber: str = Field(min_length=2, max_length=150)
    facility: str | None = Field(default=None, max_length=150)
    rx_date: str | None = None
    items: str = Field(min_length=2, description="The medicines written on the prescription")
    notes: str | None = Field(default=None, max_length=300)


@router.post("/rx", status_code=201)
def rx_add(body: RxIn, user=Depends(w_rx), db: Session = Depends(get_db)):
    """The seller records a prescription and refers it. The admin (the authorised professional) verifies it before it can be dispensed."""
    r = PharmRx(clinic_id=user.clinic_id, rx_no=next_code(db, PharmRx, PharmRx.rx_no, user.clinic_id, "RX"), customer_name=body.customer_name.strip(), customer_phone=_clean(body.customer_phone),
                prescriber=body.prescriber.strip(), facility=_clean(body.facility), rx_date=_date(body.rx_date) if body.rx_date else _today(), items=body.items.strip(), notes=_clean(body.notes),
                status="pending", created_by=user.full_name, created_by_id=user.id)
    db.add(r)
    db.flush()
    if _is_admin(user):                          # the admin is the authorised professional: it is verified as it is recorded
        r.status, r.decided_by, r.decided_at, r.decision_note = "verified", user.full_name, datetime.utcnow(), "Recorded and verified by the admin"
    log(db, user, "prescriptions", "created", f"{user.full_name} recorded prescription {r.rx_no} for {r.customer_name}", {"prescriber": r.prescriber})
    tell_admin(db, user, "Prescription needs verifying", f"{r.rx_no} for {r.customer_name}, prescribed by {r.prescriber}", "/app/prescriptions")
    db.commit()
    flush_sms()
    return _rx(r)


class RxDecision(BaseModel):
    note: str | None = Field(default=None, max_length=300)


def _rx_decide(rid, ok, note, admin, db):
    r = db.query(PharmRx).filter(PharmRx.id == rid, PharmRx.clinic_id == admin.clinic_id).first()
    if not r:
        raise HTTPException(404, "Prescription not found.")
    if r.status != "pending":
        raise HTTPException(400, f"This prescription is already {r.status}.")
    if not ok and not _clean(note):
        raise HTTPException(422, "Give a reason for rejecting the prescription.")
    r.status, r.decided_by, r.decided_at, r.decision_note = ("verified" if ok else "rejected"), admin.full_name, datetime.utcnow(), _clean(note)
    log(db, admin, "prescriptions", "verified" if ok else "rejected", f"{admin.full_name} {'verified' if ok else 'rejected'} prescription {r.rx_no}", {"note": r.decision_note})
    if r.created_by_id and r.created_by_id != admin.id:
        u = db.get(User, r.created_by_id)
        if u:
            from ..notify import notify
            notify(db, f"Prescription {r.rx_no} {'verified' if ok else 'rejected'}", r.decision_note or "", users=[u], link="/app/prescriptions", kind="pharmacy")
    db.commit()
    flush_sms()
    return _rx(r)


@router.post("/rx/{rid}/verify")
def rx_verify(rid: int, body: RxDecision, admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    return _rx_decide(rid, True, body.note, admin, db)


@router.post("/rx/{rid}/reject")
def rx_reject(rid: int, body: RxDecision, admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    return _rx_decide(rid, False, body.note, admin, db)


# ------------------------------------------------------------------ returns and refunds
def _ret(r):
    return {**ser(r), "product_id": r.item_id, "product_name": r.item_name}


@router.get("/returns")
def returns(user=Depends(module_guard("returns")), db: Session = Depends(get_db)):
    q = db.query(PharmReturn).filter(PharmReturn.clinic_id == user.clinic_id)
    if not _is_admin(user):
        q = q.filter(PharmReturn.recorded_by == user.full_name)
    return [_ret(r) for r in q.order_by(PharmReturn.id.desc()).limit(300)]


class ReturnIn(BaseModel):
    sale_id: int
    product_id: int
    quantity: float = Field(gt=0)
    reason: str = Field(min_length=3, max_length=300)
    inspection: Literal["good", "damaged", "expired"]
    inspection_note: str | None = Field(default=None, max_length=300)
    refund_amount: float = Field(default=0, ge=0)
    refund_method: METHODS | None = None


@router.post("/returns", status_code=201)
def return_add(body: ReturnIn, user=Depends(w_returns), db: Session = Depends(get_db)):
    """A customer brings a medicine back. The seller requests the return; it goes back on the shelf, and any refund is paid, only after the admin approves."""
    cid = user.clinic_id
    sale = db.query(Sale).filter(Sale.id == body.sale_id, Sale.clinic_id == cid).first()
    if not sale or sale.status != "completed":
        raise HTTPException(404, "Choose a completed sale.")
    if not _is_admin(user) and sale.sold_by_id != user.id:
        raise HTTPException(403, "You can only return items from sales you made.")
    p = _product(db, user, body.product_id)
    lines = db.query(SaleLine).filter(SaleLine.sale_id == sale.id, SaleLine.product_id == p.id).order_by(SaleLine.id).all()
    if not lines:
        raise HTTPException(404, "That sale did not include this product.")
    sold = sum(l.quantity for l in lines)
    back = sum(x.quantity for x in db.query(PharmReturn).filter(PharmReturn.clinic_id == cid, PharmReturn.sale_id == sale.id, PharmReturn.item_id == p.id, PharmReturn.status != "rejected"))
    if body.quantity + back > sold + 1e-9:
        raise HTTPException(400, f"Only {sold - back:g} of {p.name} can still be returned from {sale.receipt_no}.")
    price = lines[0].unit_price or 0
    if body.refund_amount > price * body.quantity + 0.01:
        raise HTTPException(400, "The refund is more than was paid for these items.")
    line = next((l for l in lines if l.quantity >= body.quantity), lines[0])
    b = db.get(StockBatch, line.batch_id) if line.batch_id else None
    r = PharmReturn(clinic_id=cid, ref_no=next_code(db, PharmReturn, PharmReturn.ref_no, cid, "RET"), item_id=p.id, item_name=p.name, batch_id=b.id if b else None, stock_no=b.stock_no if b else None,
                    quantity=body.quantity, reason=body.reason.strip(), source="sale", sale_id=sale.id, customer_name=sale.customer_name, refund_amount=body.refund_amount,
                    refund_method=body.refund_method or (sale.payment_method if body.refund_amount and sale.payment_method in ("cash", "mobile_money", "card") else ("cash" if body.refund_amount else None)),
                    inspection=body.inspection, inspection_note=_clean(body.inspection_note), recorded_by=user.full_name, status="awaiting_approval")
    db.add(r)
    db.flush()
    log(db, user, "returns", "created", f"{user.full_name} requested a return of {r.quantity:g} {p.name} ({r.ref_no}) from {sale.receipt_no}; inspected as {r.inspection}", {"refund": r.refund_amount})
    tell_admin(db, user, "Return needs your approval", f"{r.ref_no}: {r.quantity:g} {p.name} from {sale.receipt_no}" + (f", refund UGX {r.refund_amount:,.0f}" if r.refund_amount else ""), "/app/returns")
    if _is_admin(user):
        _ret_decide(db, user, r, True, "Recorded and approved by the admin")
    db.commit()
    flush_sms()
    return _ret(r)


def _ret_decide(db, user, r, approve, note):
    if r.status != "awaiting_approval":
        raise HTTPException(400, f"This return is already {r.status}.")
    p = db.get(Product, r.item_id)
    r.decided_by, r.decided_at, r.decision_note = user.full_name, datetime.utcnow(), _clean(note)
    if not approve:
        r.status = "rejected"
        log(db, user, "returns", "rejected", f"{user.full_name} rejected the return {r.ref_no}: {r.decision_note or 'no reason given'}")
        return
    r.status = "approved"
    b = db.get(StockBatch, r.batch_id) if r.batch_id else None
    if r.inspection == "good" and b and (b.status or "usable") == "usable" and (not b.expiry_date or b.expiry_date >= _today()):
        before = b.quantity or 0
        b.quantity = round(before + r.quantity, 4)
        ph.give_identity(db, b)
        ph.move(db, user, p, b, "returned", r.quantity, before, b.quantity, f"Return {r.ref_no} passed inspection")
    else:                                                       # damaged, expired or no usable batch: never goes back on the shelf; it is recorded as a disposal
        reason = r.inspection if r.inspection in ("damaged", "expired") else "damaged"
        db.add(Disposal(clinic_id=r.clinic_id, ref_no=next_code(db, Disposal, Disposal.ref_no, r.clinic_id, "DSP"), item_id=r.item_id, item_name=r.item_name, batch_id=r.batch_id, stock_no=r.stock_no,
                        batch_no=b.batch_no if b else None, quantity=r.quantity, expiry_date=b.expiry_date if b else None, reason=reason, method="Returned item, not restocked",
                        notes=f"Return {r.ref_no}. {r.inspection_note or ''}".strip(), disposed_by=user.full_name))
    if r.refund_amount and r.refund_amount > 0:
        wallet_post(db, user.clinic, user, "refund", -r.refund_amount, method=r.refund_method, reference=r.ref_no, description=f"Refund for return {r.ref_no} ({r.item_name})", allow_negative=True)
    log(db, user, "returns", "approved", f"{user.full_name} approved the return {r.ref_no} ({r.quantity:g} {r.item_name}, {r.inspection})" + (f" and refunded UGX {r.refund_amount:,.0f}" if r.refund_amount else ""), {"return": r.ref_no})


@router.post("/returns/{rid}/approve")
def return_approve(rid: int, body: RxDecision, admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    r = db.query(PharmReturn).filter(PharmReturn.id == rid, PharmReturn.clinic_id == admin.clinic_id).first()
    if not r:
        raise HTTPException(404, "Return not found.")
    _ret_decide(db, admin, r, True, body.note)
    db.commit()
    return _ret(r)


@router.post("/returns/{rid}/reject")
def return_reject(rid: int, body: RxDecision, admin=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    r = db.query(PharmReturn).filter(PharmReturn.id == rid, PharmReturn.clinic_id == admin.clinic_id).first()
    if not r:
        raise HTTPException(404, "Return not found.")
    _ret_decide(db, admin, r, False, body.note or "Rejected")
    db.commit()
    return _ret(r)


# ------------------------------------------------------------------ batches: quarantine, recall, disposal, stock card
def _batch_row(b, names, today):
    days = (datetime.strptime(b.expiry_date, "%Y-%m-%d") - datetime.strptime(today, "%Y-%m-%d")).days if b.expiry_date else None
    return {**ser(b), "product_name": names.get(b.product_id), "days_left": days, "expired": bool(b.expiry_date and b.expiry_date < today)}


@router.get("/batches")
def batches(user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    names = {p.id: p.name for p in db.query(Product).filter(Product.clinic_id == user.clinic_id)}
    today = _today()
    rows = db.query(StockBatch).filter(StockBatch.clinic_id == user.clinic_id, StockBatch.quantity > 0).order_by(StockBatch.expiry_date, StockBatch.id).limit(1500)
    return [_batch_row(b, names, today) for b in rows]


class StatusIn(BaseModel):
    status: Literal["usable", "quarantined", "recalled"]
    note: str = Field(min_length=3, max_length=300)


@router.post("/batches/{bid}/status")
def batch_status(bid: int, body: StatusIn, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """Quarantined and recalled batches are separated from usable stock: they are never sold. Releasing a batch makes it usable again."""
    b = db.query(StockBatch).filter(StockBatch.id == bid, StockBatch.clinic_id == user.clinic_id).first()
    if not b:
        raise HTTPException(404, "Batch not found.")
    p = db.get(Product, b.product_id)
    ph.give_identity(db, b)
    old = b.status or "usable"
    b.status, b.status_note = body.status, body.note.strip()
    ph.move(db, user, p, b, {"usable": "released", "quarantined": "quarantined", "recalled": "recalled"}[body.status], 0, b.quantity, b.quantity, f"{old} to {body.status}: {body.note}")
    if body.status != "usable":
        db.add(PharmRegister(clinic_id=user.clinic_id, kind="recall" if body.status == "recalled" else "quarantine", record_date=_today(), title=f"{p.name} ({b.stock_no})", status="open",
                             recorded_by=user.full_name, recorded_by_id=user.id, amount=b.quantity,
                             details=json.dumps({"medicine": p.name, "stock_id": b.stock_no, "batch": b.batch_no, "expiry": b.expiry_date, "quantity": b.quantity, "reason": body.note})))
    else:
        for x in db.query(PharmRegister).filter(PharmRegister.clinic_id == user.clinic_id, PharmRegister.kind.in_(["recall", "quarantine"]), PharmRegister.status == "open", PharmRegister.title == f"{p.name} ({b.stock_no})"):
            x.status, x.resolved_by, x.resolution = "resolved", user.full_name, f"Released: {body.note}"[:300]
    log(db, user, "products", "updated", f"{user.full_name} set batch {b.stock_no} of {p.name} to {body.status}", {"note": body.note})
    db.commit()
    return _batch_row(b, {p.id: p.name}, _today())


@router.get("/disposals")
def disposals(user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    return [ser(d) for d in db.query(Disposal).filter(Disposal.clinic_id == user.clinic_id).order_by(Disposal.id.desc()).limit(300)]


class DisposeIn(BaseModel):
    batch_id: int
    quantity: float = Field(gt=0)
    reason: Literal["expired", "damaged", "lost"]
    method: str = Field(min_length=2, max_length=100)
    notes: str | None = Field(default=None, max_length=300)


@router.post("/disposals", status_code=201)
def dispose(body: DisposeIn, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """Takes expired, damaged or lost medicine out of stock and records how it was disposed of."""
    b = db.query(StockBatch).filter(StockBatch.id == body.batch_id, StockBatch.clinic_id == user.clinic_id).first()
    if not b:
        raise HTTPException(404, "Batch not found.")
    p = db.get(Product, b.product_id)
    before = b.quantity or 0
    if body.quantity > before + 1e-9:
        raise HTTPException(400, f"Only {before:g} are in this batch.")
    ph.give_identity(db, b)
    b.quantity = round(before - body.quantity, 4)
    ph.move(db, user, p, b, body.reason, -body.quantity, before, b.quantity, f"{body.method}. {body.notes or ''}".strip())
    d = Disposal(clinic_id=user.clinic_id, ref_no=next_code(db, Disposal, Disposal.ref_no, user.clinic_id, "DSP"), item_id=p.id, item_name=p.name, batch_id=b.id, stock_no=b.stock_no, batch_no=b.batch_no,
                 quantity=body.quantity, expiry_date=b.expiry_date, reason=body.reason, method=body.method.strip(), notes=_clean(body.notes), disposed_by=user.full_name)
    db.add(d)
    log(db, user, "products", "disposed", f"{user.full_name} removed {body.quantity:g} {p.name} ({b.stock_no}) from stock as {body.reason}: {body.method}", {"disposal": d.ref_no})
    db.commit()
    return ser(d)


@router.get("/stockcard/{pid}")
def stock_card(pid: int, user=Depends(r_products), db: Session = Depends(get_db)):
    """The stock card of one medicine: every quantity received, sold, adjusted and returned, with the balance after each."""
    p = _product(db, user, pid)
    rows = db.query(StockAdjustment).filter(StockAdjustment.clinic_id == user.clinic_id, StockAdjustment.item_id == p.id).order_by(StockAdjustment.id.desc()).limit(300)
    return {"product": {"id": p.id, "name": p.name, "medicine_code": p.medicine_code, "unit": p.unit}, "rows": [ser(x) for x in rows]}


# ------------------------------------------------------------------ physical stock-taking and the discrepancy register
def _take(db, t, lines=False):
    ls = db.query(PharmStockTakeLine).filter(PharmStockTakeLine.take_id == t.id).order_by(PharmStockTakeLine.id).all()
    counted = [l for l in ls if l.counted_qty is not None]
    d = {**ser(t), "lines_total": len(ls), "lines_counted": len(counted), "discrepancies": sum(1 for l in counted if abs((l.counted_qty or 0) - (l.system_qty or 0)) > 1e-9)}
    if lines:
        d["lines"] = [{**ser(l), "variance": None if l.counted_qty is None else round(l.counted_qty - (l.system_qty or 0), 4)} for l in ls]
    return d


@router.get("/stocktakes")
def takes(user=Depends(module_guard("stocktake")), db: Session = Depends(get_db)):
    return [_take(db, t) for t in db.query(PharmStockTake).filter(PharmStockTake.clinic_id == user.clinic_id).order_by(PharmStockTake.id.desc()).limit(100)]


class TakeIn(BaseModel):
    scope: str | None = Field(default=None, max_length=120)
    category: str | None = None


@router.post("/stocktakes", status_code=201)
def take_start(body: TakeIn, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """Starts a physical count: one line per batch on the shelf, with the quantity the system expects. Sellers help by entering what they count."""
    cid = user.clinic_id
    if db.query(PharmStockTake.id).filter(PharmStockTake.clinic_id == cid, PharmStockTake.status == "counting").first():
        raise HTTPException(400, "A stock count is already in progress. Finish it first.")
    prods = {p.id: p for p in db.query(Product).filter(Product.clinic_id == cid) if not body.category or p.category == body.category}
    t = PharmStockTake(clinic_id=cid, ref_no=next_code(db, PharmStockTake, PharmStockTake.ref_no, cid, "CNT"), scope=_clean(body.scope) or body.category or "All stock", started_by=user.full_name)
    db.add(t)
    db.flush()
    n = 0
    for b in db.query(StockBatch).filter(StockBatch.clinic_id == cid, StockBatch.quantity > 0).order_by(StockBatch.product_id, StockBatch.expiry_date):
        p = prods.get(b.product_id)
        if p:
            ph.give_identity(db, b)
            db.add(PharmStockTakeLine(clinic_id=cid, take_id=t.id, product_id=p.id, batch_id=b.id, product_name=p.name, stock_no=b.stock_no, batch_no=b.batch_no, system_qty=b.quantity))
            n += 1
    if n == 0:
        raise HTTPException(400, "There is no stock to count.")
    log(db, user, "stocktake", "created", f"{user.full_name} started stock count {t.ref_no} ({n} batches)")
    notify_roles(db, cid, ["pharmacy_seller"], "Stock count started", f"{t.ref_no}: please count and enter the quantities.", link="/app/stock-count", kind="pharmacy")
    db.commit()
    flush_sms()
    return _take(db, t, True)


@router.get("/stocktakes/{tid}")
def take_detail(tid: int, user=Depends(module_guard("stocktake")), db: Session = Depends(get_db)):
    t = db.query(PharmStockTake).filter(PharmStockTake.id == tid, PharmStockTake.clinic_id == user.clinic_id).first()
    if not t:
        raise HTTPException(404, "Stock count not found.")
    return _take(db, t, True)


class CountIn(BaseModel):
    counted_qty: float = Field(ge=0)


@router.put("/stocktakes/{tid}/lines/{lid}")
def take_count(tid: int, lid: int, body: CountIn, user=Depends(w_count), db: Session = Depends(get_db)):
    t = db.query(PharmStockTake).filter(PharmStockTake.id == tid, PharmStockTake.clinic_id == user.clinic_id).first()
    if not t or t.status != "counting":
        raise HTTPException(400, "This stock count is not open.")
    l = db.query(PharmStockTakeLine).filter(PharmStockTakeLine.id == lid, PharmStockTakeLine.take_id == tid).first()
    if not l:
        raise HTTPException(404, "Line not found.")
    l.counted_qty, l.counted_by = body.counted_qty, user.full_name
    db.commit()
    return {**ser(l), "variance": round(l.counted_qty - (l.system_qty or 0), 4)}


@router.post("/stocktakes/{tid}/finalize")
def take_finalize(tid: int, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    """The admin approves the count: every difference becomes a recorded stock adjustment."""
    t = db.query(PharmStockTake).filter(PharmStockTake.id == tid, PharmStockTake.clinic_id == user.clinic_id).first()
    if not t:
        raise HTTPException(404, "Stock count not found.")
    if t.status != "counting":
        raise HTTPException(400, "This stock count is already finalized.")
    ls = db.query(PharmStockTakeLine).filter(PharmStockTakeLine.take_id == t.id, PharmStockTakeLine.counted_qty.isnot(None)).all()
    if not ls:
        raise HTTPException(400, "Nothing has been counted yet.")
    fixed = 0
    for l in ls:
        b = db.get(StockBatch, l.batch_id)
        if not b or abs(l.counted_qty - (b.quantity or 0)) < 1e-9:
            l.applied = True
            continue
        p = db.get(Product, l.product_id)
        before, b.quantity = b.quantity or 0, l.counted_qty
        if b.quantity > (b.qty_received or 0):
            b.qty_received = b.quantity
        ph.move(db, user, p, b, "count", b.quantity - before, before, b.quantity, f"Stock count {t.ref_no}")
        l.applied, fixed = True, fixed + 1
    t.status, t.finalized_by, t.finalized_at = "finalized", user.full_name, datetime.utcnow()
    log(db, user, "stocktake", "approved", f"{user.full_name} finalized stock count {t.ref_no}: {fixed} adjustment(s)")
    db.commit()
    return _take(db, t, True)


@router.post("/stocktakes/{tid}/cancel")
def take_cancel(tid: int, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    t = db.query(PharmStockTake).filter(PharmStockTake.id == tid, PharmStockTake.clinic_id == user.clinic_id).first()
    if not t or t.status != "counting":
        raise HTTPException(400, "This stock count is not open.")
    db.query(PharmStockTakeLine).filter(PharmStockTakeLine.take_id == t.id).delete()
    db.delete(t)
    log(db, user, "stocktake", "deleted", f"{user.full_name} cancelled stock count {t.ref_no}")
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ purchase orders and goods received notes
def _order(db, p):
    lines = db.query(PharmPurchaseLine).filter(PharmPurchaseLine.purchase_id == p.id).order_by(PharmPurchaseLine.id).all()
    return {**ser(p), "lines": [{"id": l.id, "product_id": l.item_id, "product_name": l.item_name, "qty_ordered": l.qty_ordered, "qty_received": l.qty_received, "unit_cost": l.unit_cost} for l in lines]}


@router.get("/orders")
def orders(user=Depends(module_guard("purchases")), db: Session = Depends(get_db)):
    return [_order(db, p) for p in db.query(PharmPurchase).filter(PharmPurchase.clinic_id == user.clinic_id).order_by(PharmPurchase.id.desc()).limit(300)]


class OLine(BaseModel):
    product_id: int
    quantity: float = Field(gt=0)
    unit_cost: float = Field(ge=0)


class OrderIn(BaseModel):
    supplier_id: int
    purchase_date: str | None = None
    notes: str | None = Field(default=None, max_length=300)
    lines: list[OLine] = Field(min_length=1)


@router.post("/orders", status_code=201)
def order_add(body: OrderIn, user=Depends(module_guard("purchases", write=True)), db: Session = Depends(get_db)):
    """A purchase order sent to a supplier. The stock goes in only when the delivery is received and checked."""
    cid = user.clinic_id
    sup = db.query(Supplier).filter(Supplier.id == body.supplier_id, Supplier.clinic_id == cid).first()
    if not sup:
        raise HTTPException(404, "Choose a supplier from the list.")
    o = PharmPurchase(clinic_id=cid, ref_no=next_code(db, PharmPurchase, PharmPurchase.ref_no, cid, "ORD"), supplier_id=sup.id, supplier_name=sup.name,
                      purchase_date=_date(body.purchase_date) if body.purchase_date else _today(), notes=_clean(body.notes), created_by=user.full_name, status="ordered")
    db.add(o)
    db.flush()
    total = 0.0
    for l in body.lines:
        p = _product(db, user, l.product_id)
        db.add(PharmPurchaseLine(clinic_id=cid, purchase_id=o.id, item_id=p.id, item_name=p.name, qty_ordered=l.quantity, unit_cost=l.unit_cost))
        total += l.quantity * l.unit_cost
    o.total = round(total, 2)
    log(db, user, "purchases", "created", f"{user.full_name} ordered medicines from {sup.name} ({o.ref_no}, UGX {o.total:,.0f})")
    db.commit()
    return _order(db, o)


class RLine(BaseModel):
    line_id: int
    quantity: float = Field(ge=0)
    batch_no: str | None = None
    mfg_date: str | None = None
    expiry_date: str | None = None
    location: str | None = None


class ReceiveIn(BaseModel):
    lines: list[RLine]
    supplier_invoice: str | None = Field(default=None, max_length=60)
    pay_from_wallet: bool = False


@router.post("/orders/{oid}/receive")
def order_receive(oid: int, body: ReceiveIn, user=Depends(module_guard("purchases", write=True)), db: Session = Depends(get_db)):
    """Receiving a delivery. Each line is checked (not more than ordered, a batch number, an expiry date that has not passed); a goods received note (GRN) is written and the stock goes in."""
    cid = user.clinic_id
    o = db.query(PharmPurchase).filter(PharmPurchase.id == oid, PharmPurchase.clinic_id == cid).first()
    if not o:
        raise HTTPException(404, "Order not found.")
    if o.status in ("received", "cancelled"):
        raise HTTPException(400, f"This order is already {o.status}.")
    lines = {l.id: l for l in db.query(PharmPurchaseLine).filter(PharmPurchaseLine.purchase_id == o.id)}
    got = [r for r in body.lines if r.quantity > 0]
    if not got:
        raise HTTPException(422, "Enter the quantity received for at least one item.")
    top = db.query(func.max(Purchase.id)).filter(Purchase.clinic_id == cid).scalar() or 0
    grn = Purchase(clinic_id=cid, ref_no=f"GRN-{top + 1:06d}", supplier_id=o.supplier_id, supplier_invoice=_clean(body.supplier_invoice) or o.supplier_invoice, total_cost=0,
                   notes=f"Received against order {o.ref_no}", received_by=user.full_name)
    db.add(grn)
    db.flush()
    total = 0.0
    for r in got:
        l = lines.get(r.line_id)
        if not l:
            raise HTTPException(404, "An item on the delivery is not on this order.")
        if l.qty_received + r.quantity > l.qty_ordered + 1e-9:
            raise HTTPException(400, f"{l.item_name}: only {l.qty_ordered - l.qty_received:g} more can be received on this order.")
        p = _product(db, user, l.item_id)
        _check_expiry(p, r.expiry_date, r.mfg_date)
        if not _clean(r.batch_no):
            raise HTTPException(422, f"{p.name}: enter the batch number from the pack.")
        l.qty_received += r.quantity
        db.add(PurchaseLine(clinic_id=cid, purchase_id=grn.id, product_id=p.id, product_name=p.name, batch_no=_clean(r.batch_no), expiry_date=r.expiry_date or None, quantity=r.quantity, unit_cost=l.unit_cost))
        nb = StockBatch(clinic_id=cid, product_id=p.id, batch_no=_clean(r.batch_no), expiry_date=r.expiry_date or None, quantity=r.quantity, cost_price=l.unit_cost, supplier_id=o.supplier_id, purchase_id=grn.id,
                        stock_no=ph.new_stock_no(db, cid), qty_received=r.quantity, mfg_date=r.mfg_date or None, location=_clean(r.location) or p.location, status="usable")
        db.add(nb)
        db.flush()
        ph.move(db, user, p, nb, "received", r.quantity, 0, r.quantity, f"Received on {grn.ref_no} (order {o.ref_no})")
        total += r.quantity * (l.unit_cost or 0)
    grn.total_cost, grn.paid_from_wallet = round(total, 2), bool(body.pay_from_wallet and total > 0)
    o.status = "received" if all(l.qty_received + 1e-9 >= l.qty_ordered for l in lines.values()) else "partial"
    o.received_by, o.received_at, o.supplier_invoice = user.full_name, datetime.utcnow(), grn.supplier_invoice
    if grn.paid_from_wallet:
        wallet_post(db, user.clinic, user, "stock_purchase", -total, method="wallet", reference=grn.ref_no, description=f"Order {o.ref_no} ({grn.ref_no})")
    log(db, user, "purchases", "created", f"{user.full_name} received {grn.ref_no} against {o.ref_no} (UGX {total:,.0f})", {"status": o.status})
    db.commit()
    return _order(db, o)


@router.post("/orders/{oid}/cancel")
def order_cancel(oid: int, user=Depends(module_guard("purchases", write=True)), db: Session = Depends(get_db)):
    o = db.query(PharmPurchase).filter(PharmPurchase.id == oid, PharmPurchase.clinic_id == user.clinic_id).first()
    if not o:
        raise HTTPException(404, "Order not found.")
    if o.status != "ordered":
        raise HTTPException(400, "Only an order with nothing received yet can be cancelled.")
    o.status = "cancelled"
    log(db, user, "purchases", "updated", f"{user.full_name} cancelled order {o.ref_no}")
    db.commit()
    return _order(db, o)


@router.get("/reorder")
def reorder(user=Depends(module_guard("purchases")), db: Session = Depends(get_db)):
    """Medicines at or below their reorder level, to start a purchase order from."""
    cid = user.clinic_id
    out = []
    for p in db.query(Product).filter(Product.clinic_id == cid, Product.reorder_level.isnot(None)).order_by(Product.name):
        have = ph.usable_total(db, cid, p.id)
        if have <= p.reorder_level:
            out.append({"id": p.id, "name": p.name, "medicine_code": p.medicine_code, "stock": have, "reorder_level": p.reorder_level, "unit": p.unit, "buying_price": p.buying_price})
    return out


# ------------------------------------------------------------------ supplier payments
class SupPayIn(BaseModel):
    supplier_id: int
    amount: float = Field(gt=0)
    method: Literal["wallet", "cash", "mobile_money", "card", "bank"] = "wallet"
    reference: str | None = Field(default=None, max_length=80)
    purchase_ref: str | None = Field(default=None, max_length=30)
    note: str | None = Field(default=None, max_length=300)


@router.post("/supplier-payments", status_code=201)
def supplier_pay(body: SupPayIn, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    sup = db.query(Supplier).filter(Supplier.id == body.supplier_id, Supplier.clinic_id == user.clinic_id).first()
    if not sup:
        raise HTTPException(404, "Supplier not found.")
    if body.method != "wallet" and not _clean(body.reference):
        raise HTTPException(422, "Enter the transaction reference.")
    if body.method == "wallet":
        wallet_post(db, user.clinic, user, "supplier_payment", -body.amount, method="wallet", reference=body.purchase_ref, description=f"Payment to {sup.name}")
    rec = PharmRegister(clinic_id=user.clinic_id, kind="supplier_payment", record_date=_today(), title=f"Payment to {sup.name}", amount=body.amount, status="paid", recorded_by=user.full_name, recorded_by_id=user.id,
                        details=json.dumps({"supplier_id": sup.id, "supplier": sup.name, "method": body.method, "reference": body.reference, "purchase": body.purchase_ref, "note": body.note}))
    db.add(rec)
    log(db, user, "purchases", "created", f"{user.full_name} paid supplier {sup.name} UGX {body.amount:,.0f} ({body.method})")
    db.commit()
    return ser(rec)


def _supplier_balances(db, cid):
    sups = {s.id: s for s in db.query(Supplier).filter(Supplier.clinic_id == cid)}
    bought, paid, credit = {}, {}, {}
    for p in db.query(Purchase).filter(Purchase.clinic_id == cid):
        if p.supplier_id and not p.paid_from_wallet:
            bought[p.supplier_id] = bought.get(p.supplier_id, 0) + (p.total_cost or 0)
    for r in db.query(PharmRegister).filter(PharmRegister.clinic_id == cid, PharmRegister.kind.in_(["supplier_payment", "supplier_credit"])):
        try:
            sid = (json.loads(r.details or "{}") or {}).get("supplier_id")
        except ValueError:
            sid = None
        if sid:
            tgt = paid if r.kind == "supplier_payment" else credit
            tgt[int(sid)] = tgt.get(int(sid), 0) + (r.amount or 0)
    return [{"supplier": s.name, "bought_on_credit": round(bought.get(i, 0), 2), "paid": round(paid.get(i, 0), 2), "credit_notes": round(credit.get(i, 0), 2),
             "owing": round(bought.get(i, 0) - paid.get(i, 0) - credit.get(i, 0), 2)} for i, s in sups.items()]


# ------------------------------------------------------------------ credit sales and customer debts
def _debts(db, cid):
    owed, names = {}, {}
    for s in db.query(Sale).filter(Sale.clinic_id == cid, Sale.status == "completed", Sale.payment_method == "credit"):
        if s.customer_id:
            owed[s.customer_id] = owed.get(s.customer_id, 0) + (s.total or 0)
    paid = {}
    for r in db.query(PharmRegister).filter(PharmRegister.clinic_id == cid, PharmRegister.kind == "debt_payment"):
        try:
            c = (json.loads(r.details or "{}") or {}).get("customer_id")
        except ValueError:
            c = None
        if c:
            paid[int(c)] = paid.get(int(c), 0) + (r.amount or 0)
    for c in db.query(PharmCustomer).filter(PharmCustomer.clinic_id == cid, PharmCustomer.id.in_(list(owed) or [0])):
        names[c.id] = c
    return [{"customer_id": i, "name": names[i].name if i in names else "?", "phone": names[i].phone if i in names else None, "credit_sales": round(v, 2), "paid": round(paid.get(i, 0), 2),
             "balance": round(v - paid.get(i, 0), 2)} for i, v in owed.items()]


@router.get("/debts")
def debts(user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    return sorted(_debts(db, user.clinic_id), key=lambda r: -r["balance"])


class DebtPayIn(BaseModel):
    customer_id: int
    amount: float = Field(gt=0)
    method: METHODS = "cash"
    reference: str | None = Field(default=None, max_length=80)


@router.post("/debts/pay", status_code=201)
def debt_pay(body: DebtPayIn, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    row = next((d for d in _debts(db, user.clinic_id) if d["customer_id"] == body.customer_id), None)
    if not row:
        raise HTTPException(404, "This customer has no credit sales.")
    if body.amount > row["balance"] + 0.01:
        raise HTTPException(400, f"{row['name']} owes UGX {row['balance']:,.0f}. The payment is more than that.")
    if body.method != "cash" and not _clean(body.reference):
        raise HTTPException(422, "Enter the transaction reference.")
    rec = PharmRegister(clinic_id=user.clinic_id, kind="debt_payment", record_date=_today(), title=f"Debt payment: {row['name']}", amount=body.amount, status="paid", recorded_by=user.full_name, recorded_by_id=user.id,
                        details=json.dumps({"customer_id": body.customer_id, "customer": row["name"], "method": body.method, "reference": body.reference}))
    db.add(rec)
    wallet_post(db, user.clinic, user, "debt_payment", body.amount, method=body.method, reference=body.reference, description=f"Debt payment from {row['name']}")
    log(db, user, "finance", "created", f"{user.full_name} received UGX {body.amount:,.0f} from {row['name']} against their credit balance", {"method": body.method})
    db.commit()
    return {**row, "paid": row["paid"] + body.amount, "balance": row["balance"] - body.amount}


# ------------------------------------------------------------------ the operating and safety registers
KINDS = {   # kind: (label, group, who may record it)
    "temperature": ("Storage temperature", "Medicine safety", "all"), "refrigerator": ("Refrigerator temperature", "Medicine safety", "all"),
    "storage_inspection": ("Storage inspection", "Medicine safety", "admin"), "quality_inspection": ("Medicine quality inspection", "Medicine safety", "admin"),
    "quarantine": ("Quarantine", "Medicine safety", "admin"), "recall": ("Medicine recall", "Medicine safety", "admin"),
    "adverse_reaction": ("Adverse drug reaction", "Medicine safety", "all"), "medication_error": ("Medication error", "Medicine safety", "all"),
    "controlled": ("Controlled medicines", "Medicine safety", "admin"),
    "cleaning": ("Cleaning and sanitation", "Premises", "all"), "pest_control": ("Pest control", "Premises", "admin"), "equipment": ("Equipment maintenance", "Premises", "admin"),
    "incident": ("Incident (loss, theft, damage, error)", "Operations", "all"), "complaint": ("Customer complaint", "Operations", "all"), "handover": ("Shift handover", "Operations", "all"),
    "low_stock": ("Low-stock report", "Operations", "all"),
    "cash_handover": ("Cash handover", "Money", "all"), "supplier_return": ("Supplier return", "Money", "admin"), "supplier_credit": ("Supplier credit note", "Money", "admin"),
    "staff_duty": ("Staff duty", "Staff", "admin"), "staff_shift": ("Staff shift", "Staff", "admin"),
}
OPEN_KINDS = {"incident", "complaint", "adverse_reaction", "medication_error", "quarantine", "recall", "low_stock"}
TELL_ADMIN = {"incident", "complaint", "adverse_reaction", "medication_error", "low_stock", "handover", "cash_handover"}


def _reg(r):
    try:
        details = json.loads(r.details) if r.details else {}
    except ValueError:
        details = {}
    return {**{k: v for k, v in ser(r).items() if k != "details"}, "details": details}


@router.get("/registers/kinds")
def register_kinds(user=Depends(module_guard("registers"))):
    return [{"kind": k, "label": v[0], "group": v[1], "mine": v[2] == "all" or _is_admin(user), "tracks_open": k in OPEN_KINDS} for k, v in KINDS.items() if v[2] == "all" or _is_admin(user)]


@router.get("/registers")
def register_list(kind: str, start: str | None = None, end: str | None = None, user=Depends(module_guard("registers")), db: Session = Depends(get_db)):
    if kind not in KINDS or (KINDS[kind][2] == "admin" and not _is_admin(user)):
        raise HTTPException(403, "You cannot open this register.")
    q = db.query(PharmRegister).filter(PharmRegister.clinic_id == user.clinic_id, PharmRegister.kind == kind)
    if not _is_admin(user):
        q = q.filter(PharmRegister.recorded_by_id == user.id)
    if start or end:
        a, b = _range(start, end)
        q = q.filter(PharmRegister.created_at >= a, PharmRegister.created_at < b)
    return [_reg(r) for r in q.order_by(PharmRegister.id.desc()).limit(500)]


class RegIn(BaseModel):
    kind: str
    record_date: str | None = None
    title: str = Field(min_length=2, max_length=200)
    amount: float | None = None
    details: dict = {}


@router.post("/registers", status_code=201)
def register_add(body: RegIn, user=Depends(w_reg), db: Session = Depends(get_db)):
    if body.kind not in KINDS or body.kind in ("quarantine", "recall") and not _is_admin(user):
        raise HTTPException(422, "Choose a register.")
    if KINDS[body.kind][2] == "admin" and not _is_admin(user):
        raise HTTPException(403, "Only the pharmacy admin can write in this register.")
    det = {k: v for k, v in (body.details or {}).items() if v not in (None, "")}
    r = PharmRegister(clinic_id=user.clinic_id, kind=body.kind, record_date=_date(body.record_date) if body.record_date else _today(), title=body.title.strip(), amount=body.amount,
                      status="open" if body.kind in OPEN_KINDS else "recorded", details=json.dumps(det), recorded_by=user.full_name, recorded_by_id=user.id)
    db.add(r)
    log(db, user, "registers", "created", f"{user.full_name} wrote in the {KINDS[body.kind][0].lower()} register: {r.title}", {"kind": body.kind})
    if body.kind in TELL_ADMIN:
        tell_admin(db, user, f"{KINDS[body.kind][0]} reported", f"{r.title} (by {user.full_name})", "/app/registers")
    db.commit()
    flush_sms()
    return _reg(r)


class ResolveIn(BaseModel):
    resolution: str = Field(min_length=3, max_length=300)


@router.post("/registers/{rid}/resolve")
def register_resolve(rid: int, body: ResolveIn, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    r = db.query(PharmRegister).filter(PharmRegister.id == rid, PharmRegister.clinic_id == user.clinic_id).first()
    if not r:
        raise HTTPException(404, "Record not found.")
    if r.status != "open":
        raise HTTPException(400, "This record is not open.")
    r.status, r.resolved_by, r.resolution = "resolved", user.full_name, body.resolution.strip()
    log(db, user, "registers", "updated", f"{user.full_name} resolved a {KINDS.get(r.kind, (r.kind,))[0].lower()} record: {r.title}", {"resolution": r.resolution})
    db.commit()
    return _reg(r)


# ------------------------------------------------------------------ the day's money: payment summary, cash reconciliation
def _day_money(db, user, day, scope):
    a, b = _range(day, day)
    q = db.query(Sale).filter(Sale.clinic_id == user.clinic_id, Sale.created_at >= a, Sale.created_at < b, Sale.status == "completed")
    if scope != "all" or not _is_admin(user):
        q = q.filter(Sale.sold_by_id == user.id)
    sales = q.all()
    by = {"cash": 0.0, "mobile_money": 0.0, "card": 0.0, "credit": 0.0}
    for s in sales:
        by[s.payment_method] = by.get(s.payment_method, 0) + (s.total or 0)
    refunds_cash = 0.0
    if scope == "all" and _is_admin(user):
        for r in db.query(PharmReturn).filter(PharmReturn.clinic_id == user.clinic_id, PharmReturn.status == "approved", PharmReturn.decided_at >= a, PharmReturn.decided_at < b, PharmReturn.refund_method == "cash"):
            refunds_cash += r.refund_amount or 0
        for r in db.query(PharmRegister).filter(PharmRegister.clinic_id == user.clinic_id, PharmRegister.kind == "debt_payment", PharmRegister.created_at >= a, PharmRegister.created_at < b):
            try:
                if (json.loads(r.details or "{}") or {}).get("method") == "cash":
                    by["cash"] += r.amount or 0
            except ValueError:
                pass
    closed = db.query(PharmRegister).filter(PharmRegister.clinic_id == user.clinic_id, PharmRegister.kind == "cash_reconciliation", PharmRegister.record_date == _date(day),
                                            PharmRegister.recorded_by_id == user.id).first()
    return {"day": _date(day), "scope": "all" if scope == "all" and _is_admin(user) else "mine", "sales_count": len(sales), "total": round(sum(s.total or 0 for s in sales), 2), "by_method": {k: round(v, 2) for k, v in by.items()},
            "refunds_cash": round(refunds_cash, 2), "expected_cash": round(by["cash"] - refunds_cash, 2), "discounts": round(sum(s.discount or 0 for s in sales), 2), "closed": _reg(closed) if closed else None}


@router.get("/cash/summary")
def cash_summary(day: str | None = None, scope: str = "mine", user=Depends(r_sales), db: Session = Depends(get_db)):
    return _day_money(db, user, day or _today(), scope)


class CloseIn(BaseModel):
    day: str | None = None
    counted_cash: float = Field(ge=0)
    note: str | None = Field(default=None, max_length=300)
    scope: str = "mine"


@router.post("/cash/close", status_code=201)
def cash_close(body: CloseIn, user=Depends(w_fin), db: Session = Depends(get_db)):
    """The daily cash reconciliation: the cash the system expects against the cash actually counted. A difference is reported to the admin."""
    day = _date(body.day) if body.day else _today()
    m = _day_money(db, user, day, body.scope)
    if m["closed"]:
        raise HTTPException(400, "You have already closed this day.")
    diff = round(body.counted_cash - m["expected_cash"], 2)
    rec = PharmRegister(clinic_id=user.clinic_id, kind="cash_reconciliation", record_date=day, title=f"Daily cash reconciliation: {user.full_name}", amount=body.counted_cash,
                        status="balanced" if abs(diff) < 0.5 else "difference", recorded_by=user.full_name, recorded_by_id=user.id,
                        details=json.dumps({"expected_cash": m["expected_cash"], "counted_cash": body.counted_cash, "difference": diff, "mobile_money": m["by_method"]["mobile_money"], "card": m["by_method"]["card"],
                                            "credit": m["by_method"]["credit"], "sales": m["sales_count"], "total_sold": m["total"], "note": _clean(body.note)}))
    db.add(rec)
    log(db, user, "finance", "created", f"{user.full_name} closed {day}: expected UGX {m['expected_cash']:,.0f}, counted UGX {body.counted_cash:,.0f}" + (f", difference UGX {diff:,.0f}" if abs(diff) >= 0.5 else ""))
    if abs(diff) >= 0.5:
        tell_admin(db, user, "Cash difference at closing", f"{user.full_name}: expected UGX {m['expected_cash']:,.0f}, counted UGX {body.counted_cash:,.0f} ({'short' if diff < 0 else 'over'} by UGX {abs(diff):,.0f})", "/app/finance")
    db.commit()
    flush_sms()
    return _reg(rec)


# ------------------------------------------------------------------ overview numbers for the dashboards
def dashboard_extra(db, user):
    cid = user.clinic_id
    out = {}
    out["pending_rx"] = db.query(PharmRx).filter(PharmRx.clinic_id == cid, PharmRx.status == "pending", *([] if _is_admin(user) else [PharmRx.created_by_id == user.id])).count()
    out["pending_returns"] = db.query(PharmReturn).filter(PharmReturn.clinic_id == cid, PharmReturn.status == "awaiting_approval", *([] if _is_admin(user) else [PharmReturn.recorded_by == user.full_name])).count()
    prods = db.query(Product).filter(Product.clinic_id == cid).all()
    have = {}
    for b in db.query(StockBatch).filter(StockBatch.clinic_id == cid, StockBatch.quantity > 0):
        if (b.status or "usable") == "usable" and (not b.expiry_date or b.expiry_date >= _today()):
            have[b.product_id] = have.get(b.product_id, 0) + b.quantity
    out["out_of_stock"] = sum(1 for p in prods if have.get(p.id, 0) <= 0)
    if _is_admin(user):
        out["held_batches"] = db.query(StockBatch).filter(StockBatch.clinic_id == cid, StockBatch.quantity > 0, StockBatch.status.in_(["quarantined", "recalled"])).count()
        out["open_orders"] = db.query(PharmPurchase).filter(PharmPurchase.clinic_id == cid, PharmPurchase.status.in_(["ordered", "partial"])).count()
        out["customer_debts"] = round(sum(d["balance"] for d in _debts(db, cid)), 2)
        out["open_incidents"] = db.query(PharmRegister).filter(PharmRegister.clinic_id == cid, PharmRegister.status == "open", PharmRegister.kind.in_(["incident", "complaint", "adverse_reaction", "medication_error"])).count()
        out["stock_count_open"] = db.query(PharmStockTake).filter(PharmStockTake.clinic_id == cid, PharmStockTake.status == "counting").count()
    else:
        out["stock_count_open"] = db.query(PharmStockTake).filter(PharmStockTake.clinic_id == cid, PharmStockTake.status == "counting").count()
    return out


# ------------------------------------------------------------------ record reports (admin)
def _col(key, label, kind="text"):
    return {"key": key, "label": label, "kind": kind}


REPORTS = [("sales", "Sales"), ("payments", "Payment summary"), ("discounts", "Discounts"), ("cancelled", "Cancelled sales"), ("refunds", "Returns and refunds"), ("pnl", "Profit and loss"),
           ("stock", "Stock levels"), ("low", "Low stock"), ("out", "Out of stock"), ("expiry", "Expiry"), ("held", "Quarantine and recall"), ("movements", "Stock movements"),
           ("disposals", "Expired and damaged"), ("discrepancy", "Stock discrepancies"), ("orders", "Orders and deliveries"), ("suppliers", "Supplier balances"),
           ("controlled", "Controlled medicines"), ("prescriptions", "Prescriptions"), ("customers", "Customers"), ("debts", "Customer debts"), ("expenses", "Expenses"),
           ("cash", "Cash reconciliation"), ("staff", "Staff")]


@router.get("/reports")
def report_list(user=Depends(clinic_admin_only)):
    return [{"kind": k, "label": l} for k, l in REPORTS]


@router.get("/report/{kind}")
def report(kind: str, start: str | None = None, end: str | None = None, user=Depends(clinic_admin_only), db: Session = Depends(get_db)):
    cid, today = user.clinic_id, _today()
    a, b = _range(start, end)
    day = lambda d: d.strftime("%Y-%m-%d %H:%M") if d else ""
    prods = {p.id: p for p in db.query(Product).filter(Product.clinic_id == cid)}
    rows, cols, total_key, title = [], [], None, ""
    sales_q = lambda *f: db.query(Sale).filter(Sale.clinic_id == cid, Sale.created_at >= a, Sale.created_at < b, *f).order_by(Sale.id)
    if kind == "sales":
        title, total_key = "Sales", "total"
        cols = [_col("receipt", "Receipt"), _col("date", "Date"), _col("customer", "Customer"), _col("items", "Items", "num"), _col("total", "Total (UGX)", "money"), _col("method", "Paid by"), _col("reference", "Reference"), _col("by", "Sold by")]
        for s in sales_q(Sale.status == "completed"):
            n = db.query(func.coalesce(func.sum(SaleLine.quantity), 0)).filter(SaleLine.sale_id == s.id).scalar()
            rows.append({"receipt": s.receipt_no, "date": day(s.created_at), "customer": s.customer_name or "Walk-in", "items": float(n), "total": s.total, "method": s.payment_method, "reference": s.payment_ref or "", "by": s.sold_by})
    elif kind == "payments":
        title, total_key = "Daily payment summary", "total"
        cols = [_col("day", "Day"), _col("cash", "Cash (UGX)", "money"), _col("mobile", "Mobile money (UGX)", "money"), _col("card", "Card (UGX)", "money"), _col("credit", "Credit (UGX)", "money"), _col("total", "Total (UGX)", "money")]
        by = {}
        for s in sales_q(Sale.status == "completed"):
            d = by.setdefault(s.created_at.strftime("%Y-%m-%d"), {"day": s.created_at.strftime("%Y-%m-%d"), "cash": 0.0, "mobile": 0.0, "card": 0.0, "credit": 0.0, "total": 0.0})
            d[{"cash": "cash", "mobile_money": "mobile", "card": "card", "credit": "credit"}.get(s.payment_method, "cash")] += s.total or 0
            d["total"] += s.total or 0
        rows = sorted(by.values(), key=lambda r: r["day"])
    elif kind == "discounts":
        title, total_key = "Discounts given", "discount"
        cols = [_col("receipt", "Receipt"), _col("date", "Date"), _col("subtotal", "Subtotal (UGX)", "money"), _col("discount", "Discount (UGX)", "money"), _col("by", "Sold by"), _col("approved", "Approved by")]
        for s in sales_q(Sale.status == "completed", Sale.discount > 0):
            rows.append({"receipt": s.receipt_no, "date": day(s.created_at), "subtotal": s.subtotal, "discount": s.discount, "by": s.sold_by, "approved": s.discount_by or ""})
    elif kind == "cancelled":
        title, total_key = "Cancelled sales (sales cancellation register)", "total"
        cols = [_col("receipt", "Receipt"), _col("date", "Date"), _col("total", "Total (UGX)", "money"), _col("by", "Sold by"), _col("voided", "Cancelled by"), _col("reason", "Reason")]
        for s in sales_q(Sale.status == "voided"):
            rows.append({"receipt": s.receipt_no, "date": day(s.created_at), "total": s.total, "by": s.sold_by, "voided": s.voided_by or "", "reason": s.void_reason or ""})
    elif kind == "refunds":
        title, total_key = "Returns and refunds", "refund"
        cols = [_col("ref", "Return"), _col("date", "Date"), _col("medicine", "Medicine"), _col("quantity", "Quantity", "num"), _col("reason", "Reason"), _col("inspection", "Inspection"), _col("refund", "Refund paid (UGX)", "money"), _col("status", "Status"), _col("by", "Recorded by")]
        for r in db.query(PharmReturn).filter(PharmReturn.clinic_id == cid, PharmReturn.created_at >= a, PharmReturn.created_at < b).order_by(PharmReturn.id):
            rows.append({"ref": r.ref_no, "date": day(r.created_at), "medicine": r.item_name, "quantity": r.quantity, "reason": r.reason, "inspection": r.inspection, "refund": r.refund_amount if r.status == "approved" else 0, "status": r.status, "by": r.recorded_by})
    elif kind == "pnl":
        title = "Profit and loss"
        cols = [_col("line", "Item"), _col("amount", "Amount (UGX)", "money")]
        done = sales_q(Sale.status == "completed").all()
        ids = [s.id for s in done] or [0]
        revenue = sum(s.total or 0 for s in done)
        cogs = sum((l.quantity or 0) * (l.unit_cost or 0) for l in db.query(SaleLine).filter(SaleLine.clinic_id == cid, SaleLine.sale_id.in_(ids)))
        refunds = sum(r.refund_amount or 0 for r in db.query(PharmReturn).filter(PharmReturn.clinic_id == cid, PharmReturn.status == "approved", PharmReturn.decided_at >= a, PharmReturn.decided_at < b))
        expenses = sum(e.amount or 0 for e in db.query(Expense).filter(Expense.clinic_id == cid, Expense.created_at >= a, Expense.created_at < b))
        net_sales = revenue - refunds
        rows = [{"line": "Sales", "amount": revenue}, {"line": "Less refunds", "amount": -refunds}, {"line": "Net sales", "amount": net_sales}, {"line": "Cost of goods sold", "amount": -cogs},
                {"line": "Gross profit", "amount": net_sales - cogs}, {"line": "Operating expenses", "amount": -expenses}, {"line": "Net profit", "amount": net_sales - cogs - expenses}]
    elif kind == "stock":
        title, total_key = "Stock levels", "value"
        cols = [_col("code", "Medicine ID"), _col("name", "Medicine"), _col("category", "Category"), _col("available", "Usable", "num"), _col("held", "Held / expired", "num"), _col("unit", "Unit"), _col("reorder", "Reorder level", "num"), _col("price", "Selling price (UGX)", "money"), _col("value", "Value at cost (UGX)", "money")]
        ok, held, val = {}, {}, {}
        for x in db.query(StockBatch).filter(StockBatch.clinic_id == cid, StockBatch.quantity > 0):
            usable = (x.status or "usable") == "usable" and (not x.expiry_date or x.expiry_date >= today)
            (ok if usable else held)[x.product_id] = (ok if usable else held).get(x.product_id, 0) + x.quantity
            val[x.product_id] = val.get(x.product_id, 0) + x.quantity * (x.cost_price or 0)
        for p in sorted(prods.values(), key=lambda p: p.name or ""):
            rows.append({"code": p.medicine_code, "name": p.name, "category": p.category or "", "available": ok.get(p.id, 0), "held": held.get(p.id, 0), "unit": p.unit or "", "reorder": p.reorder_level if p.reorder_level is not None else "",
                         "price": p.selling_price, "value": round(val.get(p.id, 0), 2)})
    elif kind in ("low", "out"):
        title = "Low stock (register of medicines to reorder)" if kind == "low" else "Out of stock"
        cols = [_col("code", "Medicine ID"), _col("name", "Medicine"), _col("available", "Usable", "num"), _col("reorder", "Reorder level", "num"), _col("location", "Location")]
        for p in sorted(prods.values(), key=lambda p: p.name or ""):
            have = ph.usable_total(db, cid, p.id)
            if (kind == "low" and p.reorder_level is not None and have <= p.reorder_level) or (kind == "out" and have <= 0):
                rows.append({"code": p.medicine_code, "name": p.name, "available": have, "reorder": p.reorder_level if p.reorder_level is not None else "", "location": p.location or ""})
    elif kind == "expiry":
        title, total_key = "Expired and near-expiry medicines", "value"
        cols = [_col("name", "Medicine"), _col("stock_no", "Stock ID"), _col("batch", "Batch"), _col("quantity", "Quantity", "num"), _col("expiry", "Expiry date"), _col("status", "Status"), _col("location", "Location"), _col("value", "Value at cost (UGX)", "money")]
        soon = (datetime.utcnow() + timedelta(days=SOON)).strftime("%Y-%m-%d")
        for x in db.query(StockBatch).filter(StockBatch.clinic_id == cid, StockBatch.quantity > 0, StockBatch.expiry_date.isnot(None), StockBatch.expiry_date <= soon).order_by(StockBatch.expiry_date):
            rows.append({"name": prods[x.product_id].name if x.product_id in prods else "", "stock_no": x.stock_no, "batch": x.batch_no or "", "quantity": x.quantity, "expiry": x.expiry_date,
                         "status": "Expired" if x.expiry_date < today else "Expiring soon", "location": x.location or "", "value": round(x.quantity * (x.cost_price or 0), 2)})
    elif kind == "held":
        title = "Quarantined and recalled medicines"
        cols = [_col("name", "Medicine"), _col("stock_no", "Stock ID"), _col("batch", "Batch"), _col("quantity", "Quantity", "num"), _col("status", "Status"), _col("note", "Reason")]
        for x in db.query(StockBatch).filter(StockBatch.clinic_id == cid, StockBatch.status.in_(["quarantined", "recalled"])).order_by(StockBatch.id):
            rows.append({"name": prods[x.product_id].name if x.product_id in prods else "", "stock_no": x.stock_no, "batch": x.batch_no or "", "quantity": x.quantity, "status": x.status, "note": x.status_note or ""})
    elif kind == "movements":
        title = "Stock movement register"
        cols = [_col("date", "Date"), _col("medicine", "Medicine"), _col("stock_no", "Stock ID"), _col("what", "Movement"), _col("change", "Change", "num"), _col("after", "Quantity after", "num"), _col("reason", "Reason"), _col("by", "By")]
        for h in db.query(StockAdjustment).filter(StockAdjustment.clinic_id == cid, StockAdjustment.created_at >= a, StockAdjustment.created_at < b).order_by(StockAdjustment.id):
            rows.append({"date": day(h.created_at), "medicine": prods[h.item_id].name if h.item_id in prods else "", "stock_no": h.stock_no or "", "what": h.kind, "change": h.change, "after": h.after, "reason": h.reason or "", "by": h.user_name})
    elif kind == "disposals":
        title = "Medicine disposal register"
        cols = [_col("ref", "Record"), _col("date", "Date"), _col("medicine", "Medicine"), _col("batch", "Batch"), _col("quantity", "Quantity", "num"), _col("expiry", "Expiry date"), _col("reason", "Reason"), _col("method", "Disposal"), _col("by", "By")]
        for d in db.query(Disposal).filter(Disposal.clinic_id == cid, Disposal.created_at >= a, Disposal.created_at < b).order_by(Disposal.id):
            rows.append({"ref": d.ref_no, "date": day(d.created_at), "medicine": d.item_name, "batch": f"{d.stock_no or ''} {d.batch_no or ''}".strip(), "quantity": d.quantity, "expiry": d.expiry_date or "", "reason": d.reason, "method": d.method, "by": d.disposed_by})
    elif kind == "discrepancy":
        title = "Stock discrepancy register"
        cols = [_col("count", "Count"), _col("date", "Date"), _col("medicine", "Medicine"), _col("stock_no", "Stock ID"), _col("system", "System", "num"), _col("counted", "Counted", "num"), _col("difference", "Difference", "num"), _col("status", "Status")]
        for t in db.query(PharmStockTake).filter(PharmStockTake.clinic_id == cid, PharmStockTake.created_at >= a, PharmStockTake.created_at < b).order_by(PharmStockTake.id):
            for l in db.query(PharmStockTakeLine).filter(PharmStockTakeLine.take_id == t.id, PharmStockTakeLine.counted_qty.isnot(None)):
                if abs(l.counted_qty - (l.system_qty or 0)) > 1e-9:
                    rows.append({"count": t.ref_no, "date": day(t.created_at), "medicine": l.product_name, "stock_no": l.stock_no or "", "system": l.system_qty, "counted": l.counted_qty, "difference": round(l.counted_qty - (l.system_qty or 0), 4), "status": "adjusted" if l.applied else "pending"})
    elif kind == "orders":
        title, total_key = "Purchase orders and deliveries", "total"
        cols = [_col("ref", "Order"), _col("date", "Date"), _col("supplier", "Supplier"), _col("medicines", "Medicines"), _col("status", "Status"), _col("total", "Total (UGX)", "money")]
        for o in db.query(PharmPurchase).filter(PharmPurchase.clinic_id == cid, PharmPurchase.created_at >= a, PharmPurchase.created_at < b).order_by(PharmPurchase.id):
            ls = db.query(PharmPurchaseLine).filter(PharmPurchaseLine.purchase_id == o.id).all()
            rows.append({"ref": o.ref_no, "date": o.purchase_date, "supplier": o.supplier_name, "medicines": "; ".join(f"{l.item_name} {l.qty_received:g}/{l.qty_ordered:g}" for l in ls), "status": o.status, "total": o.total})
    elif kind == "suppliers":
        title = "Supplier payments and balances"
        cols = [_col("supplier", "Supplier"), _col("bought_on_credit", "Bought, not paid from wallet (UGX)", "money"), _col("paid", "Paid (UGX)", "money"), _col("credit_notes", "Credit notes (UGX)", "money"), _col("owing", "Owing (UGX)", "money")]
        rows = _supplier_balances(db, cid)
    elif kind == "controlled":
        title = "Controlled medicines register"
        cols = [_col("date", "Date"), _col("medicine", "Medicine"), _col("quantity", "Quantity", "num"), _col("balance", "Balance after", "num"), _col("customer", "Customer"), _col("prescriber", "Prescriber"), _col("rx", "Prescription"), _col("receipt", "Receipt"), _col("by", "By")]
        for r in db.query(PharmRegister).filter(PharmRegister.clinic_id == cid, PharmRegister.kind == "controlled", PharmRegister.created_at >= a, PharmRegister.created_at < b).order_by(PharmRegister.id):
            d = _reg(r)["details"]
            rows.append({"date": day(r.created_at), "medicine": d.get("medicine", r.title), "quantity": d.get("quantity", r.amount), "balance": d.get("balance_after", ""), "customer": d.get("customer", ""),
                         "prescriber": d.get("prescriber", ""), "rx": d.get("prescription", ""), "receipt": d.get("receipt", ""), "by": r.recorded_by})
    elif kind == "prescriptions":
        title = "Prescription register"
        cols = [_col("rx", "Prescription"), _col("date", "Date"), _col("customer", "Customer"), _col("prescriber", "Prescriber"), _col("items", "Medicines"), _col("status", "Status"), _col("verified", "Verified by"), _col("by", "Recorded by")]
        for r in db.query(PharmRx).filter(PharmRx.clinic_id == cid, PharmRx.created_at >= a, PharmRx.created_at < b).order_by(PharmRx.id):
            rows.append({"rx": r.rx_no, "date": day(r.created_at), "customer": r.customer_name, "prescriber": r.prescriber, "items": r.items, "status": r.status, "verified": r.decided_by or "", "by": r.created_by})
    elif kind == "customers":
        title = "Customer register"
        cols = [_col("name", "Customer"), _col("phone", "Phone"), _col("address", "Address"), _col("purchases", "Purchases", "num"), _col("spent", "Spent (UGX)", "money"), _col("by", "Registered by")]
        for c in db.query(PharmCustomer).filter(PharmCustomer.clinic_id == cid).order_by(PharmCustomer.name):
            d = _customer(db, c)
            rows.append({"name": c.name, "phone": c.phone or "", "address": c.address or "", "purchases": d["purchases"], "spent": d["spent"], "by": c.created_by or ""})
        total_key = "spent"
    elif kind == "debts":
        title, total_key = "Customer debt register", "balance"
        cols = [_col("name", "Customer"), _col("phone", "Phone"), _col("credit_sales", "Credit sales (UGX)", "money"), _col("paid", "Paid (UGX)", "money"), _col("balance", "Balance (UGX)", "money")]
        rows = sorted(_debts(db, cid), key=lambda r: -r["balance"])
    elif kind == "expenses":
        title, total_key = "Pharmacy expenses", "amount"
        cols = [_col("date", "Date"), _col("description", "Description"), _col("category", "Category"), _col("amount", "Amount (UGX)", "money"), _col("wallet", "From wallet"), _col("by", "Recorded by")]
        for e in db.query(Expense).filter(Expense.clinic_id == cid, Expense.created_at >= a, Expense.created_at < b).order_by(Expense.id):
            rows.append({"date": e.expense_date or day(e.created_at), "description": e.description, "category": e.category or "", "amount": e.amount, "wallet": "Yes" if e.paid_from_wallet else "No", "by": e.recorded_by or ""})
    elif kind == "cash":
        title = "Daily cash reconciliation"
        cols = [_col("date", "Day"), _col("by", "Seller"), _col("expected", "Expected cash (UGX)", "money"), _col("counted", "Counted (UGX)", "money"), _col("difference", "Difference (UGX)", "money"), _col("mobile", "Mobile money (UGX)", "money"), _col("card", "Card (UGX)", "money"), _col("note", "Note")]
        for r in db.query(PharmRegister).filter(PharmRegister.clinic_id == cid, PharmRegister.kind == "cash_reconciliation", PharmRegister.created_at >= a, PharmRegister.created_at < b).order_by(PharmRegister.id):
            d = _reg(r)["details"]
            rows.append({"date": r.record_date, "by": r.recorded_by, "expected": d.get("expected_cash", 0), "counted": d.get("counted_cash", 0), "difference": d.get("difference", 0), "mobile": d.get("mobile_money", 0), "card": d.get("card", 0), "note": d.get("note", "")})
    elif kind == "staff":
        title = "Pharmacy staff records"
        cols = [_col("name", "Name"), _col("phone", "Contact"), _col("email", "Email"), _col("qualification", "Qualification"), _col("job", "Job title"), _col("roles", "Role"), _col("discount", "Discount allowed (%)", "num")]
        for u in db.query(User).filter(User.clinic_id == cid, User.is_active.is_(True)).order_by(User.full_name):
            rows.append({"name": u.full_name, "phone": u.phone or "", "email": u.email, "qualification": u.qualification or "", "job": u.job_title or "", "roles": ", ".join(role_list(u)), "discount": u.discount_pct or 0})
    else:
        raise HTTPException(404, "Unknown report.")
    totals = {total_key: round(sum(float(r[total_key] or 0) for r in rows), 2)} if total_key else {}
    return {"kind": kind, "title": title, "start": a.strftime("%Y-%m-%d"), "end": (b - timedelta(days=1)).strftime("%Y-%m-%d"), "columns": cols, "rows": rows, "totals": totals}
