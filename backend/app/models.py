import json
from datetime import datetime
from sqlalchemy import event, Column, Integer, String, Float, Boolean, DateTime, Text, LargeBinary, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from .database import Base


def now():
    return datetime.utcnow()


class Clinic(Base):
    __tablename__ = "clinics"
    id = Column(Integer, primary_key=True)
    code = Column(String(20), unique=True, index=True, nullable=False)
    clinic_class = Column(String(1), nullable=False)
    name = Column(String(200), nullable=False)
    registration_number = Column(String(80))
    license_number = Column(String(80))
    email = Column(String(200))
    phone = Column(String(50))
    website = Column(String(200))
    po_box = Column(String(120))       # postal address line as printed on the stamp, e.g. "P.O. Box 531856 Adj, (U)"
    address = Column(String(300))
    city = Column(String(100))
    district = Column(String(100))
    country = Column(String(100))
    description = Column(Text)
    latitude = Column(Float)           # exact position of the clinic, detected by the admin on their device (or typed)
    longitude = Column(Float)
    location_accuracy_m = Column(Float)   # how exact the saved position was when the admin approved it
    location_set_at = Column(DateTime)
    location_set_by = Column(String(150))
    clock_radius_m = Column(Float, default=10)   # staff must be within this many metres of the saved point to clock in
    status = Column(String(20), default="pending")  # pending | active | suspended
    approval_token = Column(String(80), index=True)
    approved_at = Column(DateTime)
    active_until = Column(DateTime)            # subscription / trial end
    sub_warn_day = Column(String(10))      # the last day the admin was warned that the subscription is about to end (one warning a day)
    sub_warn_for = Column(DateTime)        # the end date that warning was about (the email goes out once for each end date)
    has_paid = Column(Boolean, default=False)  # False while still on the free trial
    wallet_balance = Column(Float, default=0)
    badge = Column(Text)              # the clinic's badge (logo) as a small image data URL, set by the admin and shown top left of every account
    stamp_image = Column(Text)        # the clinic's digital stamp as a PNG data URL
    stamp_ink = Column(String(9))     # main ink colour of the stamp, used for the date line
    stamp_updated = Column(DateTime)
    stamp_fields = Column(Text)       # JSON: where the clinic name, date, P.O. Box line and motto are printed on the stamp picture (fractions of its width and height), found automatically
    extra_roles = Column(Text)        # JSON list: optional roles (receptionist, accountant, radiologist) the admin switched on; none by default
    public_profile = Column(Text)     # JSON: what the public page shows (tagline, about, services, locations, visibility)
    created_at = Column(DateTime, default=now)
    users = relationship("User", back_populates="clinic")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("clinic_id", "email"),)
    id = Column(Integer, primary_key=True)
    clinic_id = Column(Integer, ForeignKey("clinics.id"), index=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(200), nullable=False, index=True)
    phone = Column(String(50))
    role = Column(String(30), nullable=False)
    password_hash = Column(String(300))
    is_active = Column(Boolean, default=False)
    is_superadmin = Column(Boolean, default=False)
    activation_token = Column(String(80), index=True)
    token_expires = Column(DateTime)
    activated_at = Column(DateTime)
    last_seen_activity_id = Column(Integer, default=0)
    extra_roles = Column(Text)           # JSON list: the other roles this person also holds (their sidebars are combined)
    avatar = Column(Text)                # profile picture as a small data URL
    qualification = Column(String(150))  # staff record
    discount_pct = Column(Float, default=0)   # pharmacy seller permission: the largest discount (percent) this seller may give
    job_title = Column(String(100))
    theme = Column(String(40))           # colour theme chosen for this account only
    failed_logins = Column(Integer, default=0)
    locked_at = Column(DateTime)         # set after 3 wrong passwords; the clinic admin sends a reset email to unlock
    created_at = Column(DateTime, default=now)
    clinic = relationship("Clinic", back_populates="users")


class RoleStr(str):
    """A user's main role that also equals each of their other roles, so every `user.role in (...)` and `user.role == ...` check in the
    system works for people who hold more than one role."""
    def __new__(cls, main, extra=()):
        s = super().__new__(cls, main)
        s.all = [str(main)] + [r for r in extra if r != main]
        return s

    def __eq__(self, other):
        return isinstance(other, str) and other in self.all

    def __ne__(self, other):
        return not self.__eq__(other)

    __hash__ = str.__hash__

    def __str__(self):
        return "".join((self,))


def _combine_roles(user, *args):
    d = user.__dict__
    if "role" not in d or "extra_roles" not in d or not d["role"]:
        return
    try:
        extra = json.loads(d["extra_roles"]) if d["extra_roles"] else []
    except ValueError:
        extra = []
    d["role"] = RoleStr(str(d["role"]), extra)      # written straight into the instance, so it is never saved back as a change


event.listen(User, "load", _combine_roles)
event.listen(User, "refresh", _combine_roles)


def role_list(user):
    return list(getattr(user.role, "all", [str(user.role)]))


class EmailOutbox(Base):
    __tablename__ = "email_outbox"
    id = Column(Integer, primary_key=True)
    to_email = Column(String(200))
    subject = Column(String(300))
    body_text = Column(Text)
    sent = Column(Boolean, default=False)
    error = Column(Text)
    created_at = Column(DateTime, default=now)


def _cid():
    return Column(Integer, ForeignKey("clinics.id"), index=True, nullable=False)


class Patient(Base):
    __tablename__ = "patients"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_no = Column(String(30))
    full_name = Column(String(150), nullable=False)
    gender = Column(String(20))
    date_of_birth = Column(String(20))
    phone = Column(String(50))
    address = Column(String(300))
    next_of_kin = Column(String(150))
    next_of_kin_phone = Column(String(50))
    blood_group = Column(String(10))
    allergies = Column(Text)
    email = Column(String(200), index=True)               # where the patient's account invitation goes (the patient's own or an attendant's)
    portal_password_hash = Column(String(300))
    portal_token = Column(String(80), index=True)         # invitation link: the patient accepts the account and chooses a password
    portal_token_expires = Column(DateTime)
    portal_active = Column(Boolean, default=False)
    portal_session_until = Column(DateTime)               # set once the patient has saved the final document: the session ends then
    created_at = Column(DateTime, default=now)


class Appointment(Base):
    __tablename__ = "appointments"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    doctor_name = Column(String(150))
    scheduled_at = Column(String(30))
    reason = Column(String(300))
    status = Column(String(20), default="scheduled")
    invoice_id = Column(Integer)
    created_at = Column(DateTime, default=now)


class Visit(Base):
    __tablename__ = "visits"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    temperature = Column(String(20))
    blood_pressure = Column(String(20))
    pulse = Column(String(20))
    weight = Column(String(20))
    complaints = Column(Text)
    diagnosis = Column(Text)
    treatment_notes = Column(Text)
    height = Column(String(20))                        # more triage and vital signs
    respiratory_rate = Column(String(20))
    oxygen_saturation = Column(String(20))
    triage_level = Column(String(20))                  # emergency | urgent | semi_urgent | routine
    recorded_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class LabOrder(Base):
    __tablename__ = "lab_orders"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    test_name = Column(String(200))
    encounter_id = Column(Integer, index=True)
    notes = Column(Text)
    result = Column(Text)
    status = Column(String(20), default="requested")
    department = Column(String(20), default="lab")       # lab | radiology (a radiologist does the same work as the lab technician)
    fee = Column(Float)                                   # the fee the lab technician or radiologist sets (can be zero)
    invoice_id = Column(Integer)
    requested_by = Column(String(150))
    # the laboratory workflow: requested > accepted > collected > received > processing > resulted > verified > released (or rejected, then collected again)
    stage = Column(String(20))
    priority = Column(String(10), default="routine")      # routine | urgent
    accepted_by = Column(String(150))
    accepted_at = Column(DateTime)
    specimen_no = Column(String(30))                      # the current specimen's identification number
    rejected_reason = Column(String(300))
    method = Column(String(200))                          # the procedure or equipment used
    processing_notes = Column(Text)
    processed_by = Column(String(150))
    processed_at = Column(DateTime)
    result_by = Column(String(150))
    result_by_id = Column(Integer)
    result_at = Column(DateTime)
    result_version = Column(Integer, default=0)
    critical = Column(Boolean, default=False)
    verified_by = Column(String(150))
    verified_at = Column(DateTime)
    released_by = Column(String(150))
    released_at = Column(DateTime)
    report_no = Column(String(30))
    created_at = Column(DateTime, default=now)


class Prescription(Base):
    __tablename__ = "prescriptions"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    drug = Column(String(200))
    encounter_id = Column(Integer, index=True)
    quantity = Column(Float)
    dosage = Column(String(200))
    duration = Column(String(100))
    status = Column(String(20), default="pending")
    invoice_id = Column(Integer)
    prescribed_by = Column(String(150))
    frequency = Column(String(100))                    # how often: three times a day...
    query_note = Column(String(400))                   # the pharmacist's question to the doctor before dispensing
    query_status = Column(String(12))                  # open | answered
    query_reply = Column(String(400))
    dispensed_by = Column(String(150))                 # dispensing record
    dispensed_at = Column(DateTime)
    dispensed_stock = Column(String(300))              # the Stock IDs and batches it was taken from
    created_at = Column(DateTime, default=now)


class Invoice(Base):
    __tablename__ = "invoices"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    invoice_no = Column(String(30))
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    description = Column(String(300))
    amount = Column(Float, default=0)
    paid = Column(Float, default=0)
    status = Column(String(20), default="unpaid")
    created_by = Column(String(150))
    created_at = Column(DateTime, default=now)





class InventoryItem(Base):
    __tablename__ = "inventory_items"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    name = Column(String(200), nullable=False)
    category = Column(String(80))
    quantity = Column(Float, default=0)
    unit = Column(String(30))
    reorder_level = Column(Float)
    expiry_date = Column(String(20))      # kept in step with the batches: the nearest expiry among stock still available
    supplier = Column(String(200))        # the supplier of the latest batch
    medicine_code = Column(String(20), index=True)     # Medicine ID, made automatically: MED-000001
    generic_name = Column(String(200))
    strength = Column(String(60))                      # e.g. 500mg
    dosage_form = Column(String(60))                   # tablet, syrup, injection...
    purchase_price = Column(Float)                     # usual prices; each batch keeps the prices it was really bought and sold at
    selling_price = Column(Float)
    prescription_only = Column(Boolean, default=False) # may only be dispensed against a prescription, never sold over the counter
    created_at = Column(DateTime, default=now)


class InventoryBatch(Base):
    """One received lot of an item (a 'stock entry'). Stock is kept in batches so each has its own expiry, prices and location."""
    __tablename__ = "inventory_batches"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    item_id = Column(Integer, index=True)
    stock_no = Column(String(20), index=True)          # Stock ID, made automatically: STK-000001
    batch_no = Column(String(60))
    mfg_date = Column(String(10))                      # manufacturing date
    qty_received = Column(Float, default=0)
    qty_available = Column(Float, default=0)
    purchase_price = Column(Float, default=0)          # per unit
    selling_price = Column(Float, default=0)           # per unit
    expiry_date = Column(String(10))
    supplier = Column(String(200))
    location = Column(String(120))                     # where it is kept: shelf, store or pharmacy location
    created_at = Column(DateTime, default=now)


class StockAdjustment(Base):
    """The history of every change to stock: received, dispensed, corrected, damaged, expired, returned or edited."""
    __tablename__ = "stock_adjustments"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    item_id = Column(Integer, index=True)
    batch_id = Column(Integer, index=True)
    stock_no = Column(String(20))
    kind = Column(String(20))
    change = Column(Float, default=0)
    before = Column(Float, default=0)
    after = Column(Float, default=0)
    reason = Column(String(300))
    user_name = Column(String(150))
    created_at = Column(DateTime, default=now)


class ImagingOrder(Base):
    __tablename__ = "imaging_orders"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    exam_type = Column(String(120))
    body_part = Column(String(120))
    clinical_info = Column(Text)
    findings = Column(Text)
    status = Column(String(20), default="requested")
    invoice_id = Column(Integer)
    requested_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class Expense(Base):
    __tablename__ = "expenses"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    description = Column(String(300))
    category = Column(String(80))
    amount = Column(Float, default=0)
    expense_date = Column(String(20))
    paid_from_wallet = Column(Boolean, default=False)
    recorded_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class LeaveRequest(Base):
    __tablename__ = "leave_requests"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    staff_id = Column(Integer, ForeignKey("users.id"), index=True)
    leave_type = Column(String(50))
    start_date = Column(String(20))
    end_date = Column(String(20))
    reason = Column(String(300))
    status = Column(String(20), default="pending")
    created_at = Column(DateTime, default=now)


class Payment(Base):
    __tablename__ = "payments"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    invoice_id = Column(Integer, index=True)
    amount = Column(Float, default=0)
    method = Column(String(30))
    reference = Column(String(80))                     # transaction reference (mobile money, card slip...)
    received_by = Column(String(150))
    verified = Column(Boolean, default=False)          # the accountant checked this payment against the money received
    verified_by = Column(String(150))
    verified_at = Column(DateTime)
    created_at = Column(DateTime, default=now)


class ServicePrice(Base):
    __tablename__ = "service_prices"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    category = Column(String(30))   # registration | consultation | lab | imaging | pharmacy | other
    name = Column(String(200))      # empty = default price for the whole category
    price = Column(Float, default=0)
    created_at = Column(DateTime, default=now)


class SalaryPayment(Base):
    __tablename__ = "salary_payments"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    staff_id = Column(Integer, ForeignKey("users.id"), index=True)
    month = Column(String(10))
    amount = Column(Float, default=0)
    note = Column(String(300))
    paid_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class WalletTx(Base):
    __tablename__ = "wallet_transactions"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    user_id = Column(Integer, index=True)
    user_name = Column(String(150))
    role = Column(String(30))
    kind = Column(String(30))   # topup | subscription | payment_received | expense | stock_purchase | salary
    amount = Column(Float)      # + money in, - money out
    balance_after = Column(Float)
    method = Column(String(30))
    reference = Column(String(60))
    description = Column(String(300))
    invoice_id = Column(Integer)
    created_at = Column(DateTime, default=now)


class SubscriptionPayment(Base):
    __tablename__ = "subscription_payments"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    amount = Column(Float)
    method = Column(String(30))
    reference = Column(String(60))
    paid_by = Column(String(150))
    period_start = Column(DateTime)
    period_end = Column(DateTime)
    created_at = Column(DateTime, default=now)


class Activity(Base):
    __tablename__ = "activity_log"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    user_id = Column(Integer, index=True)
    user_name = Column(String(150))
    role = Column(String(30))
    module = Column(String(30))
    action = Column(String(30))
    summary = Column(String(400))
    details = Column(Text)
    created_at = Column(DateTime, default=now)


class PaymentRequest(Base):
    """A mobile money collection that was sent to a customer's phone and is waiting for approval."""
    __tablename__ = "payment_requests"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    user_id = Column(Integer)
    user_name = Column(String(150))
    provider = Column(String(20))                 # mtn | airtel
    reference = Column(String(60), unique=True, index=True)
    phone = Column(String(20))
    amount = Column(Float)
    purpose = Column(String(20))                  # topup | subscription
    status = Column(String(20), default="pending")  # pending | successful | failed
    provider_ref = Column(String(80))
    reason = Column(String(300))
    credited = Column(Boolean, default=False)
    created_at = Column(DateTime, default=now)
    completed_at = Column(DateTime)


class StampUse(Base):
    """Every time somebody puts the clinic stamp on a document: who, which document, and when."""
    __tablename__ = "stamp_uses"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    user_id = Column(Integer, index=True)
    user_name = Column(String(150))
    role = Column(String(30))
    doc_type = Column(String(30), index=True)
    doc_id = Column(Integer, index=True)
    doc_ref = Column(String(80))
    stamped_at = Column(DateTime, default=now)


class Encounter(Base):
    """One patient journey in a clinic: doctor -> (lab) -> doctor -> pharmacy -> one bill."""
    __tablename__ = "encounters"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    case_no = Column(String(20))
    stage = Column(String(20), default="with_doctor")  # with_doctor | at_lab | back_to_doctor | at_pharmacy | awaiting_payment | completed
    doctor_id = Column(Integer)
    doctor_name = Column(String(150))
    complaints = Column(Text)
    diagnosis = Column(Text)
    treatment_notes = Column(Text)
    temperature = Column(String(20))
    blood_pressure = Column(String(20))
    pulse = Column(String(20))
    weight = Column(String(20))
    invoice_id = Column(Integer)
    visit_no = Column(Integer)                            # 1 for the first visit, 2 for the second, and so on
    consult_fee = Column(Float)                           # set by the doctor (can be zero) before the case moves on
    examination = Column(Text)                            # physical examination findings
    respiratory_rate = Column(String(20))                 # more vital signs
    oxygen_saturation = Column(String(20))
    height = Column(String(20))
    nurse_id = Column(Integer)
    nurse_name = Column(String(150))
    room = Column(String(40))
    bed = Column(String(40))
    final_doc = Column(Text)                              # the finished case file as the patient sees it (no staff names), saved when it is stamped and printed
    doc_ready_at = Column(DateTime)
    doc_saved_at = Column(DateTime)                       # the patient saved the final document: their session ends five minutes later
    created_at = Column(DateTime, default=now)
    closed_at = Column(DateTime)


class CaseEvent(Base):
    """Every step of a case: who did it and when. This is what the admin tracks."""
    __tablename__ = "case_events"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    encounter_id = Column(Integer, index=True)
    user_id = Column(Integer)
    user_name = Column(String(150))
    role = Column(String(30))
    kind = Column(String(30))
    details = Column(Text)
    created_at = Column(DateTime, default=now)


class CaseCharge(Base):
    """One line of the case bill: consultation fee, a lab test, a drug."""
    __tablename__ = "case_charges"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    encounter_id = Column(Integer, index=True)
    kind = Column(String(20))   # registration | consultation | lab | drug | other
    description = Column(String(300))
    quantity = Column(Float, default=1)
    unit_price = Column(Float, default=0)
    amount = Column(Float, default=0)
    ref_id = Column(Integer)
    added_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    name = Column(String(200), nullable=False)
    generic_name = Column(String(200))
    category = Column(String(80))
    unit = Column(String(30))
    sku = Column(String(60))
    reorder_level = Column(Float)
    wholesale_price = Column(Float)                 # the price for a wholesale sale; selling_price is the retail price
    selling_price = Column(Float, default=0)
    prescription_required = Column(Boolean, default=False)
    medicine_code = Column(String(20), index=True)     # unique medicine code, made automatically: MED-000001
    strength = Column(String(60))
    dosage_form = Column(String(60))
    description = Column(String(300))
    location = Column(String(120))                     # where it is normally stored
    controlled = Column(Boolean, default=False)        # controlled medicine: always needs a verified prescription and is entered in the controlled register
    buying_price = Column(Float)                       # usual buying price (each batch keeps its real cost)
    created_at = Column(DateTime, default=now)


class Supplier(Base):
    __tablename__ = "suppliers"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    name = Column(String(200), nullable=False)
    phone = Column(String(50))
    email = Column(String(200))
    address = Column(String(300))
    contact_person = Column(String(150))
    notes = Column(String(300))
    created_at = Column(DateTime, default=now)


class StockBatch(Base):
    """Stock is kept in batches so expiry dates are tracked and the oldest stock is sold first."""
    __tablename__ = "stock_batches"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    product_id = Column(Integer, index=True)
    batch_no = Column(String(60))
    expiry_date = Column(String(10))
    quantity = Column(Float, default=0)
    cost_price = Column(Float, default=0)
    supplier_id = Column(Integer)
    purchase_id = Column(Integer)
    stock_no = Column(String(20), index=True)          # Stock ID, made automatically: STK-000001
    qty_received = Column(Float, default=0)
    mfg_date = Column(String(10))
    location = Column(String(120))
    status = Column(String(12), default="usable")      # usable | quarantined | recalled (the last two are never sold)
    status_note = Column(String(300))
    created_at = Column(DateTime, default=now)


class Purchase(Base):
    __tablename__ = "purchases"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    ref_no = Column(String(30))
    supplier_id = Column(Integer)
    supplier_invoice = Column(String(60))
    total_cost = Column(Float, default=0)
    paid_from_wallet = Column(Boolean, default=False)
    notes = Column(String(300))
    received_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class PurchaseLine(Base):
    __tablename__ = "purchase_lines"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    purchase_id = Column(Integer, index=True)
    product_id = Column(Integer)
    product_name = Column(String(200))
    batch_no = Column(String(60))
    expiry_date = Column(String(10))
    quantity = Column(Float)
    unit_cost = Column(Float)


class Sale(Base):
    __tablename__ = "sales"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    receipt_no = Column(String(30))
    customer_name = Column(String(150))
    customer_phone = Column(String(50))
    subtotal = Column(Float, default=0)
    discount = Column(Float, default=0)
    total = Column(Float, default=0)
    price_type = Column(String(10), default="retail")      # retail | wholesale: which price list the whole sale used
    payment_method = Column(String(20))
    amount_paid = Column(Float, default=0)
    change_given = Column(Float, default=0)
    sold_by_id = Column(Integer, index=True)
    sold_by = Column(String(150))
    status = Column(String(20), default="completed")  # completed | voided
    customer_id = Column(Integer, index=True)
    prescription_id = Column(Integer)
    payment_ref = Column(String(80))                   # mobile money or card transaction reference
    discount_by = Column(String(150))                  # who allowed the discount
    void_reason = Column(String(300))
    voided_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class SaleLine(Base):
    __tablename__ = "sale_lines"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    sale_id = Column(Integer, index=True)
    product_id = Column(Integer, index=True)
    product_name = Column(String(200))
    batch_id = Column(Integer)
    quantity = Column(Float)
    unit_price = Column(Float)
    unit_cost = Column(Float)
    line_total = Column(Float)


class SiteContent(Base):
    """Text the superadmin controls on the public website (the About page and the landing page)."""
    __tablename__ = "site_content"
    key = Column(String(40), primary_key=True)
    value = Column(Text)
    updated_at = Column(DateTime, default=now)


class MediaItem(Base):
    """A photo on a clinic's or pharmacy's public page. Files are stored in the database so they survive restarts."""
    __tablename__ = "media_items"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    kind = Column(String(10))        # photo
    source = Column(String(20))      # file | youtube | vimeo | direct
    title = Column(String(200))
    url = Column(String(500))        # no longer used (kept so older databases still load)
    mime = Column(String(60))
    blob = Column(LargeBinary)
    size = Column(Integer, default=0)
    created_at = Column(DateTime, default=now)


CLINIC_DATA = [Patient, Appointment, Visit, LabOrder, Prescription, Invoice, InventoryItem, ImagingOrder, Expense, LeaveRequest, Payment,
               ServicePrice, SalaryPayment, WalletTx, SubscriptionPayment, Activity, PaymentRequest, StampUse, Encounter, CaseEvent, CaseCharge,
               Product, Supplier, StockBatch, Purchase, PurchaseLine, Sale, SaleLine, MediaItem]


class Notification(Base):
    """One notification for a staff member or a patient. Each is also sent by SMS (see notify.py)."""
    __tablename__ = "notifications"
    id = Column(Integer, primary_key=True)
    clinic_id = Column(Integer, index=True)
    user_id = Column(Integer, index=True)
    patient_id = Column(Integer, index=True)
    kind = Column(String(30), default="info")
    title = Column(String(200))
    body = Column(Text)
    link = Column(String(200))
    created_at = Column(DateTime, default=now)
    read_at = Column(DateTime)


class SmsOutbox(Base):
    __tablename__ = "sms_outbox"
    id = Column(Integer, primary_key=True)
    clinic_id = Column(Integer, index=True)
    to_phone = Column(String(50))
    body = Column(Text)
    sent = Column(Boolean, default=False)
    tries = Column(Integer, default=0)
    error = Column(Text)
    created_at = Column(DateTime, default=now)


class Attendance(Base):
    """A clock-in at the clinic (taken only within the clinic's clock-in radius, 10 metres unless the admin sets another, of its saved location) and the clock-out."""
    __tablename__ = "attendance"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    user_id = Column(Integer, index=True)
    user_name = Column(String(150))
    clock_in = Column(DateTime, default=now)
    clock_out = Column(DateTime)
    latitude = Column(Float)
    longitude = Column(Float)
    distance_m = Column(Float)
    accuracy_m = Column(Float)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    sender_id = Column(Integer, index=True)
    recipient_id = Column(Integer, index=True)
    body = Column(Text)
    created_at = Column(DateTime, default=now)
    read_at = Column(DateTime)


class MedicineCategory(Base):
    __tablename__ = "medicine_categories"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    name = Column(String(100))
    description = Column(String(300))
    created_at = Column(DateTime, default=now)


class PharmPurchase(Base):
    """A request for medicines from a supplier. Receiving the delivery (checking quantities and expiry dates) puts the stock in."""
    __tablename__ = "pharm_purchases"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    ref_no = Column(String(20))
    supplier_id = Column(Integer)
    supplier_name = Column(String(200))
    purchase_date = Column(String(10))
    status = Column(String(12), default="ordered")      # ordered | partial | received | cancelled
    total = Column(Float, default=0)
    supplier_invoice = Column(String(60))
    notes = Column(String(300))
    created_by = Column(String(150))
    received_by = Column(String(150))
    received_at = Column(DateTime)
    paid_from_wallet = Column(Boolean, default=False)
    created_at = Column(DateTime, default=now)


class PharmPurchaseLine(Base):
    __tablename__ = "pharm_purchase_lines"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    purchase_id = Column(Integer, index=True)
    item_id = Column(Integer)
    item_name = Column(String(200))
    qty_ordered = Column(Float, default=0)
    qty_received = Column(Float, default=0)
    unit_cost = Column(Float, default=0)
    batch_no = Column(String(60))
    mfg_date = Column(String(10))
    expiry_date = Column(String(10))


class RetailSale(Base):
    """A walk-in sale of medicines and supplies to someone who is not a registered clinic patient. It takes from the same stock as dispensing."""
    __tablename__ = "retail_sales"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    receipt_no = Column(String(20))
    customer_name = Column(String(150))
    customer_phone = Column(String(50))
    subtotal = Column(Float, default=0)
    discount = Column(Float, default=0)
    total = Column(Float, default=0)
    payment_method = Column(String(20))
    payment_ref = Column(String(80))
    amount_paid = Column(Float, default=0)
    change_given = Column(Float, default=0)
    sold_by_id = Column(Integer, index=True)
    sold_by = Column(String(150))
    status = Column(String(20), default="completed")     # completed | refunded
    void_reason = Column(String(300))
    voided_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class RetailSaleLine(Base):
    __tablename__ = "retail_sale_lines"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    sale_id = Column(Integer, index=True)
    item_id = Column(Integer, index=True)
    item_name = Column(String(200))
    quantity = Column(Float)
    unit_price = Column(Float)
    unit_cost = Column(Float)
    line_total = Column(Float)
    stock_used = Column(String(300))


class PharmReturn(Base):
    """A medicine brought back. It only goes back into available stock after inspection and the admin's approval."""
    __tablename__ = "pharm_returns"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    ref_no = Column(String(20))
    item_id = Column(Integer)
    item_name = Column(String(200))
    batch_id = Column(Integer)
    stock_no = Column(String(20))
    quantity = Column(Float)
    reason = Column(String(300))
    source = Column(String(30))                          # walk-in sale | patient dispensing | other
    sale_id = Column(Integer)
    customer_name = Column(String(150))
    refund_amount = Column(Float, default=0)
    refund_method = Column(String(20))
    inspection = Column(String(12))                      # good | damaged | expired
    inspection_note = Column(String(300))
    status = Column(String(20), default="awaiting_approval")   # awaiting_approval | approved | rejected
    recorded_by = Column(String(150))
    decided_by = Column(String(150))
    decided_at = Column(DateTime)
    decision_note = Column(String(300))
    created_at = Column(DateTime, default=now)


class Disposal(Base):
    """Expired, damaged or lost medicine taken out of stock, with how it was disposed of."""
    __tablename__ = "disposals"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    ref_no = Column(String(20))
    item_id = Column(Integer)
    item_name = Column(String(200))
    batch_id = Column(Integer)
    stock_no = Column(String(20))
    batch_no = Column(String(60))
    quantity = Column(Float)
    expiry_date = Column(String(10))
    reason = Column(String(20))                          # expired | damaged | lost
    method = Column(String(100))
    notes = Column(String(300))
    disposed_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class PharmCustomer(Base):
    """The customer register: the necessary details of people the pharmacy serves."""
    __tablename__ = "pharm_customers"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    name = Column(String(150))
    phone = Column(String(50), index=True)
    address = Column(String(300))
    notes = Column(String(300))
    created_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class PharmRx(Base):
    """The prescription register. The seller records a prescription and refers it; the admin (the authorized professional) verifies it before it can be dispensed."""
    __tablename__ = "pharm_rx"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    rx_no = Column(String(30))
    customer_name = Column(String(150))
    customer_phone = Column(String(50))
    prescriber = Column(String(150))
    facility = Column(String(150))
    rx_date = Column(String(10))
    items = Column(Text)
    notes = Column(String(300))
    status = Column(String(12), default="pending")      # pending | verified | rejected | dispensed
    decided_by = Column(String(150))
    decided_at = Column(DateTime)
    decision_note = Column(String(300))
    sale_id = Column(Integer)
    created_by = Column(String(150))
    created_by_id = Column(Integer, index=True)
    created_at = Column(DateTime, default=now)


class PharmRegister(Base):
    """One table behind the pharmacy's operating and safety registers: temperature, refrigerator, storage and quality inspections, adverse reactions,
    medication errors, controlled medicines, cleaning, pest control, equipment maintenance, incidents, complaints, handovers, cash and staff registers."""
    __tablename__ = "pharm_registers"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    kind = Column(String(30), index=True)
    record_date = Column(String(10))
    title = Column(String(200))
    amount = Column(Float)
    status = Column(String(20))
    details = Column(Text)                               # JSON: the fields that belong to this kind of register
    recorded_by = Column(String(150))
    recorded_by_id = Column(Integer, index=True)
    resolved_by = Column(String(150))
    resolution = Column(String(300))
    created_at = Column(DateTime, default=now)


class PharmStockTake(Base):
    """A physical stock count. The differences from the system quantities are the stock discrepancy register."""
    __tablename__ = "pharm_stocktakes"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    ref_no = Column(String(20))
    scope = Column(String(120))
    status = Column(String(12), default="counting")      # counting | finalized
    started_by = Column(String(150))
    finalized_by = Column(String(150))
    finalized_at = Column(DateTime)
    created_at = Column(DateTime, default=now)


class PharmStockTakeLine(Base):
    __tablename__ = "pharm_stocktake_lines"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    take_id = Column(Integer, index=True)
    product_id = Column(Integer)
    batch_id = Column(Integer)
    product_name = Column(String(200))
    stock_no = Column(String(20))
    batch_no = Column(String(60))
    system_qty = Column(Float, default=0)
    counted_qty = Column(Float)
    counted_by = Column(String(150))
    applied = Column(Boolean, default=False)


# ---------------------------------------------------------------- doctor module: the clinical record of a patient
class MedicalHistory(Base):
    """One per patient: previous illnesses, operations, allergies and so on. Every change is logged and who made it is kept."""
    __tablename__ = "medical_histories"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    past_illnesses = Column(Text)
    operations = Column(Text)
    allergies = Column(Text)
    chronic_conditions = Column(Text)
    current_medicines = Column(Text)
    family_history = Column(Text)
    social_history = Column(Text)
    updated_by = Column(String(150))
    updated_at = Column(DateTime, default=now)


class ClinicalNote(Base):
    """A dated clinical note. Notes are never edited or deleted: a correction is a new note (an addendum)."""
    __tablename__ = "clinical_notes"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    encounter_id = Column(Integer, index=True)
    kind = Column(String(20), default="progress")         # progress | observation | decision | addendum
    note = Column(Text)
    created_by = Column(String(150))
    created_by_id = Column(Integer)
    created_at = Column(DateTime, default=now)


class Diagnosis(Base):
    __tablename__ = "diagnoses"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    encounter_id = Column(Integer, index=True)
    description = Column(String(300))
    code = Column(String(20))                             # diagnosis code, for example an ICD-10 code
    kind = Column(String(12), default="preliminary")      # preliminary | confirmed
    status = Column(String(14), default="active")         # active | resolved | ruled_out | entered_in_error  (a diagnosis is never deleted)
    notes = Column(String(400))
    created_by = Column(String(150))
    updated_by = Column(String(150))
    created_at = Column(DateTime, default=now)
    updated_at = Column(DateTime)


class TreatmentPlan(Base):
    __tablename__ = "treatment_plans"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    encounter_id = Column(Integer, index=True)
    diagnosis = Column(String(300))
    plan = Column(Text)
    procedures = Column(Text)
    recommendations = Column(Text)
    review_date = Column(String(20))
    status = Column(String(12), default="active")         # active | completed | stopped
    signed_by = Column(String(150))                       # a signed plan is locked; a change is a new plan
    signed_at = Column(DateTime)
    created_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class Referral(Base):
    __tablename__ = "referrals"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    encounter_id = Column(Integer, index=True)
    ref_no = Column(String(20))
    destination = Column(String(200))                     # the specialist or facility
    specialty = Column(String(120))
    reason = Column(Text)
    urgency = Column(String(10), default="routine")       # routine | urgent | emergency
    status = Column(String(12), default="sent")           # sent | seen | closed | cancelled
    outcome = Column(Text)
    created_by = Column(String(150))
    created_at = Column(DateTime, default=now)
    updated_by = Column(String(150))


class FollowUp(Base):
    __tablename__ = "follow_up_records"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    encounter_id = Column(Integer, index=True)
    due_date = Column(String(20))
    reason = Column(String(300))
    status = Column(String(12), default="scheduled")      # scheduled | done | missed | cancelled
    progress = Column(Text)                               # how the patient is recovering, written at the review
    appointment_id = Column(Integer)
    created_by = Column(String(150))
    created_at = Column(DateTime, default=now)
    updated_by = Column(String(150))


class DischargeRecord(Base):
    __tablename__ = "discharge_records"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    encounter_id = Column(Integer, index=True)
    summary = Column(Text)
    condition = Column(String(200))                       # the patient's condition at discharge
    instructions = Column(Text)
    follow_up = Column(String(300))
    signed_by = Column(String(150))                       # once signed it is final: it can be corrected only by an addendum
    signed_at = Column(DateTime)
    created_by = Column(String(150))
    created_at = Column(DateTime, default=now)


# ---------------------------------------------------------------- laboratory module
class Specimen(Base):
    __tablename__ = "specimens"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    lab_order_id = Column(Integer, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    specimen_no = Column(String(30), index=True)
    specimen_type = Column(String(60))                    # blood, urine, stool...
    container = Column(String(80))
    status = Column(String(12), default="collected")      # collected | received | rejected
    identity_confirmed = Column(Boolean, default=False)
    collected_by = Column(String(150))
    collected_at = Column(DateTime)
    received_by = Column(String(150))
    received_at = Column(DateTime)
    rejected_by = Column(String(150))
    rejected_at = Column(DateTime)
    rejection_reason = Column(String(300))
    notes = Column(String(300))


class SpecimenEvent(Base):
    """Every step a specimen goes through, who did it and when."""
    __tablename__ = "specimen_events"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    lab_order_id = Column(Integer, index=True)
    specimen_id = Column(Integer, index=True)
    kind = Column(String(24))
    details = Column(String(400))
    user_name = Column(String(150))
    created_at = Column(DateTime, default=now)


class LabResultLine(Base):
    """One measured value of a test. A correction before verification adds a new version; the older ones are kept, marked superseded."""
    __tablename__ = "lab_results"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    lab_order_id = Column(Integer, index=True)
    version = Column(Integer, default=1)
    parameter = Column(String(120))
    value = Column(String(80))
    unit = Column(String(40))
    reference_range = Column(String(80))
    flag = Column(String(10))                             # normal | low | high | critical
    findings = Column(Text)                               # observations that apply to the whole test (stored on the first line)
    superseded = Column(Boolean, default=False)
    correction_reason = Column(String(300))
    entered_by = Column(String(150))
    entered_at = Column(DateTime, default=now)


class LabVerification(Base):
    __tablename__ = "lab_verifications"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    lab_order_id = Column(Integer, index=True)
    result_version = Column(Integer)
    action = Column(String(12))                           # verified | returned
    comment = Column(String(300))
    self_verified = Column(Boolean, default=False)        # verified by the same person who entered it (only when nobody else can)
    verified_by = Column(String(150))
    verified_at = Column(DateTime, default=now)


class LabReport(Base):
    """The final authorized report, saved exactly as it was released. It never changes."""
    __tablename__ = "lab_reports"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    report_no = Column(String(30))
    lab_order_id = Column(Integer, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    content = Column(Text)                                # JSON snapshot
    released_by = Column(String(150))
    released_at = Column(DateTime, default=now)


class LabCritical(Base):
    __tablename__ = "lab_criticals"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    lab_order_id = Column(Integer, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), index=True)
    finding = Column(String(400))
    doctor_id = Column(Integer)
    doctor_name = Column(String(150))
    found_by = Column(String(150))
    found_at = Column(DateTime, default=now)
    notified_via = Column(String(40))                     # system | phone | in person
    notified_by = Column(String(150))
    notified_at = Column(DateTime)
    spoke_to = Column(String(150))
    acknowledged_by = Column(String(150))
    acknowledged_at = Column(DateTime)


class LabQC(Base):
    __tablename__ = "lab_quality_controls"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    qc_date = Column(String(20))
    test = Column(String(120))
    control = Column(String(120))                         # the control material or level
    expected = Column(String(60))
    observed = Column(String(60))
    result = Column(String(8), default="pass")            # pass | fail
    corrective_action = Column(Text)
    done_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class LabEquipment(Base):
    __tablename__ = "lab_equipment"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    name = Column(String(150))
    model = Column(String(120))
    serial_no = Column(String(80))
    location = Column(String(100))
    condition = Column(String(14), default="working")     # working | needs_service | out_of_use
    last_service = Column(String(20))
    next_service = Column(String(20))
    last_calibration = Column(String(20))
    next_calibration = Column(String(20))
    notes = Column(String(300))
    created_at = Column(DateTime, default=now)


class LabEquipmentLog(Base):
    __tablename__ = "lab_equipment_logs"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    equipment_id = Column(Integer, index=True)
    kind = Column(String(14))                             # service | calibration | fault | repair
    log_date = Column(String(20))
    details = Column(Text)
    cost = Column(Float)
    done_by = Column(String(150))
    created_at = Column(DateTime, default=now)


class LabIncident(Base):
    __tablename__ = "lab_incidents"
    id = Column(Integer, primary_key=True)
    clinic_id = _cid()
    incident_date = Column(String(20))
    kind = Column(String(24))                             # error | accident | spill | needle_stick | equipment | other
    description = Column(Text)
    corrective_action = Column(Text)
    status = Column(String(10), default="open")           # open | closed
    reported_by = Column(String(150))
    closed_by = Column(String(150))
    created_at = Column(DateTime, default=now)



# ====================================================================================================================
# Records of the nurse, the receptionist and the accountant. Each is a real table (so reports can add them up), built by one helper
# because they share the same bones: the clinic, an optional patient, who recorded it and when.
# ====================================================================================================================
def _record_table(name, table, cols, patient=True, author="recorded_by"):
    attrs = {"__tablename__": table, "id": Column(Integer, primary_key=True), "clinic_id": _cid()}
    if patient:
        attrs["patient_id"] = Column(Integer, ForeignKey("patients.id"), index=True)
        attrs["encounter_id"] = Column(Integer, index=True)
    attrs.update(cols)
    attrs[author] = Column(String(150))
    attrs["created_at"] = Column(DateTime, default=now)
    return type(name, (Base,), attrs)


S = lambda n: Column(String(n))

# ---- nurse
NursingAssessment = _record_table("NursingAssessment", "nursing_assessments", {
    "complaints": Column(Text), "general_condition": S(80), "consciousness": S(40), "pain_score": S(10), "mobility": S(60), "skin": S(120),
    "nursing_diagnosis": Column(Text), "care_plan": Column(Text), "notes": Column(Text)})
MedAdmin = _record_table("MedAdmin", "med_administrations", {
    "prescription_id": Column(Integer), "drug": S(200), "dose": S(80), "route": S(40), "scheduled_time": S(30), "given_at": S(30),
    "status": Column(String(20), default="given"), "reason": Column(Text), "notes": Column(Text)})                # given | withheld | refused | delayed
Injection = _record_table("Injection", "injections", {
    "kind": Column(String(20), default="injection"), "name": S(200), "dose": S(80), "route": S(40), "site": S(60), "batch_no": S(60), "expiry": S(20),
    "given_at": S(30), "next_due": S(20), "status": Column(String(20), default="given"), "notes": Column(Text)})   # injection | vaccination
WoundCare = _record_table("WoundCare", "wound_care", {
    "wound_site": S(120), "wound_type": S(80), "size": S(60), "appearance": Column(Text), "dressing": S(160), "procedure_notes": Column(Text),
    "next_dressing": S(20), "status": Column(String(20), default="dressed")})
NurseProcedure = _record_table("NurseProcedure", "nurse_procedures", {
    "procedure_name": S(200), "details": Column(Text), "outcome": Column(Text), "authorized_by": S(150), "status": Column(String(20), default="done")})
NurseSpecimen = _record_table("NurseSpecimen", "nurse_specimens", {
    "specimen_type": S(80), "test_requested": S(200), "container_label": S(80), "collected_at": S(30), "lab_order_id": Column(Integer),
    "status": Column(String(20), default="collected"), "notes": Column(Text)})                                  # collected | sent_to_lab | rejected
NursingNote = _record_table("NursingNote", "nursing_notes", {
    "kind": Column(String(20), default="progress"), "note": Column(Text), "follow_up_date": S(20), "follow_up_done": Column(Boolean, default=False)})  # progress | response | education | emergency | follow_up

# ---- reception
QueueEntry = _record_table("QueueEntry", "queue_entries", {
    "queue_no": S(20), "queue_date": S(10), "department": Column(String(30), default="triage"), "priority": Column(String(20), default="normal"),
    "status": Column(String(20), default="waiting"), "notes": S(300), "called_at": Column(DateTime), "called_by": S(150)}, author="added_by")   # waiting | called | in_service | done | left
Complaint = _record_table("Complaint", "patient_complaints", {
    "complainant": S(150), "channel": S(40), "subject": S(200), "details": Column(Text), "status": Column(String(20), default="open"),
    "resolution": Column(Text), "resolved_by": S(150), "resolved_at": Column(DateTime)})                          # open | investigating | resolved | closed
ExitRecord = _record_table("ExitRecord", "exit_records", {
    "exit_time": S(30), "instructions": Column(Text), "follow_up_date": S(20), "follow_up_reason": S(200), "appointment_id": Column(Integer),
    "status": Column(String(20), default="exited")})

# ---- accounting (no patient)
SupplierBill = _record_table("SupplierBill", "supplier_bills", {
    "supplier_id": Column(Integer, index=True), "bill_no": S(60), "description": S(300), "bill_date": S(20), "due_date": S(20),
    "amount": Column(Float, default=0), "paid": Column(Float, default=0), "status": Column(String(20), default="unpaid")}, patient=False)
BankAccount = _record_table("BankAccount", "bank_accounts", {
    "name": S(150), "bank": S(150), "account_no": S(60), "currency": Column(String(10), default="UGX"), "opening_balance": Column(Float, default=0),
    "status": Column(String(20), default="active")}, patient=False)
BankEntry = _record_table("BankEntry", "bank_entries", {
    "bank_account_id": Column(Integer, index=True), "entry_date": S(20), "description": S(300), "reference": S(80),
    "money_in": Column(Float, default=0), "money_out": Column(Float, default=0), "reconciled": Column(Boolean, default=False),
    "reconciled_by": S(150), "reconciled_at": Column(DateTime)}, patient=False)
Budget = _record_table("Budget", "budgets", {
    "category": S(80), "period": S(10), "amount": Column(Float, default=0), "notes": S(300)}, patient=False)
Refund = _record_table("Refund", "refunds", {
    "invoice_id": Column(Integer, index=True), "amount": Column(Float, default=0), "method": Column(String(30), default="cash"), "reason": Column(Text),
    "status": Column(String(20), default="requested"), "decided_by": S(150), "processed_by": S(150), "processed_at": Column(DateTime)})   # requested | approved | rejected | paid
PayrollSheet = _record_table("PayrollSheet", "payroll_sheets", {
    "staff_id": Column(Integer, ForeignKey("users.id"), index=True), "month": S(10), "basic": Column(Float, default=0), "allowances": Column(Float, default=0),
    "deductions": Column(Float, default=0), "net": Column(Float, default=0), "note": S(300), "status": Column(String(20), default="draft"),
    "authorized_by": S(150), "salary_payment_id": Column(Integer)}, patient=False)                              # draft | authorized | paid

# ---- the pharmacist asks for stock, the clinic admin approves and buys it, the pharmacist receives the delivery
StockRequest = _record_table("StockRequest", "stock_requests", {
    "item_id": Column(Integer, index=True), "item_name": S(200), "quantity": Column(Float, default=0), "unit": S(30), "urgency": Column(String(20), default="normal"),
    "reason": S(300), "status": Column(String(20), default="requested"), "decided_by": S(150), "decided_at": Column(DateTime), "decision_note": S(300),
    "supplier_id": Column(Integer), "supplier_name": S(200), "unit_cost": Column(Float), "total_cost": Column(Float), "purchase_id": Column(Integer), "purchase_ref": S(30)},
    patient=False)                                                                   # requested | rejected | bought | received
