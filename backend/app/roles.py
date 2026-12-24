"""Clinic classes, roles and module access rules."""
import json


ROLE_LABELS = {
    "admin": "Clinic admin", "doctor": "Doctor", "nurse": "Nurse",
    "lab_technician": "Lab technician", "pharmacist": "Pharmacist",
    "receptionist": "Receptionist", "accountant": "Accountant",
    "radiologist": "Radiologist",
    "pharmacy_seller": "Pharmacy seller",
}

# Every new clinic starts with these five roles. They follow the doctor -> lab -> pharmacy patient journey
# (one combined bill, one case file for every patient). The clinic admin creates the people for them later.
DEFAULT_ROLES = ["admin", "doctor", "nurse", "lab_technician", "pharmacist"]
# Custom roles: added by the clinic admin on top of the default roles, for clinics that have more roles than the default five.
CUSTOM_ROLES = ["receptionist", "radiologist", "accountant"]
PHARMACY_ROLES = ["admin", "pharmacy_seller"]   # a pharmacy: its admin and its sellers


def custom_roles(clinic_class):
    return [] if clinic_class == "P" else CUSTOM_ROLES


def extra_roles(clinic):
    """The custom roles this clinic's admin has switched on (a JSON list on the clinic; empty by default)."""
    try:
        saved = json.loads(clinic.extra_roles) if clinic.extra_roles else []
    except ValueError:
        saved = []
    return [r for r in custom_roles(clinic.clinic_class) if r in saved]


def enabled_roles(clinic):
    """Roles the clinic admin may give to staff right now: the defaults plus any custom roles switched on."""
    if clinic.clinic_class == "P":
        return PHARMACY_ROLES
    return DEFAULT_ROLES + extra_roles(clinic)
_B = ["patients", "appointments", "visits", "lab", "pharmacy", "inventory", "billing", "prices", "accounts"]
# Records kept by the nurse, the receptionist and the accountant (see routers/ops.py and routers/finops.py).
OPS_MODULES = ["nursing_assess", "med_admin", "injections", "wound_care", "procedures", "specimens_nurse", "nursing_notes", "queue", "complaints", "referral_desk", "exits",
               "suppliers", "supplier_bills", "stock_requests", "bank_accounts", "bank_entries", "budgets", "refunds", "payroll_sheets", "my_activity", "reports_ops"]
CLASS_MODULES = {"B": _B + ["cases", "clinical", "labwork"] + OPS_MODULES, "A": _B + ["imaging", "hr", "payroll", "clinical", "labwork"] + OPS_MODULES}
CLASS_MODULES["P"] = ["products", "suppliers", "purchases", "sales", "accounts", "returns", "stocktake", "registers", "finance"]
CLASS_NAMES = {"A": "Clinic", "B": "Clinic", "P": "Pharmacy"}   # shown to people; the clinic class itself is internal

ROLE_DESC = {
    "admin": "Full control of the clinic: staff, prices, wallet, subscription and every module.",
    "doctor": "Examines and diagnoses patients, keeps their medical history, notes and treatment plans, requests lab tests and imaging, reads verified results and acknowledges critical ones, prescribes, refers, schedules follow-ups, discharges, and assigns nurses and beds.",
    "nurse": "Receives patients from reception or the queue, triages them, records vital signs and nursing assessments, gives prescribed medicines, injections and vaccinations, dresses wounds, collects specimens, monitors progress, educates patients and refers critical cases.",
    "lab_technician": "Accepts lab requests, collects, labels and receives specimens (rejecting unsuitable ones), performs tests, enters and verifies results, releases reports to the doctor, raises critical results, keeps quality control, equipment and incident records, and manages reagents and supplies.",
    "pharmacist": "Receives prescriptions, dispenses and sells medicines, does the billing, and manages pharmacy stock.",
    "receptionist": "Welcomes and registers patients, manages appointments, check-in and the patient queue, coordinates referrals and discharge, sends reminders, handles complaints and prepares daily attendance reports.",
    "accountant": "Bills patients, records and verifies payments, issues receipts, keeps the cashbook, expenses, bank accounts and reconciliation, supplier bills, payroll, budgets and refunds, and prepares financial statements and reports.",
    "radiologist": "Works like the lab technician for imaging: X-ray, ultrasound and scans requested by the doctor.",
    "pharmacy_seller": "Serves customers, sells approved medicines, takes payment, issues receipts, records prescriptions and customers, requests returns, checks stock and reports low stock, damage and incidents.",
}
ADMIN_LABEL = {"P": "Pharmacy admin"}
ADMIN_DESC = {"P": "Full control of the pharmacy: medicines, stock, expiry, suppliers, purchasing, prices, prescriptions, refunds, finances, registers, reports, staff and permissions."}


def label_for(role, clinic_class):
    """The admin of a pharmacy is called Pharmacy admin; everything else keeps its normal label."""
    return ADMIN_LABEL.get(clinic_class, ROLE_LABELS["admin"]) if role == "admin" else ROLE_LABELS.get(role, role)


def desc_for(role, clinic_class):
    return ADMIN_DESC.get(clinic_class, ROLE_DESC["admin"]) if role == "admin" else ROLE_DESC.get(role, "")

PATIENT_FILE_ROLES = ["admin", "doctor", "nurse"]
MONEY_ROLES = ["admin", "accountant", "pharmacist"]     # can see the clinic wallet balance
COLLECTOR_ROLES = ["admin", "accountant", "pharmacist"]  # can receive patient payments (the pharmacist stops at billing when the clinic has an accountant)
REPORT_ROLES = ["admin", "accountant"]                   # can open financial summaries
TOPUP_ROLES = ["admin", "accountant"]

# write = can create/edit, read = view only. Clinic admin always has write.
MODULE_ACCESS = {
    "patients": {"write": ["doctor", "nurse", "receptionist"],
                 "read": ["lab_technician", "pharmacist", "accountant", "radiologist"]},
    "appointments": {"write": ["doctor", "receptionist"], "read": ["nurse"]},   # the nurse can see appointments and check-ins; the front desk and the doctor change them
    "visits": {"write": ["doctor", "nurse"], "read": []},
    "lab": {"write": ["doctor", "lab_technician", "radiologist"], "read": ["nurse"]},
    "pharmacy": {"write": ["doctor", "pharmacist"], "read": ["nurse"]},
    "inventory": {"write": ["pharmacist", "lab_technician"], "read": ["doctor", "nurse"]},   # the lab technician keeps the laboratory stock
    "billing": {"write": ["accountant", "receptionist", "pharmacist"], "read": []},
    "imaging": {"write": ["doctor", "radiologist"], "read": ["nurse"]},
    "accounts": {"write": ["accountant"], "read": []},
    "hr": {"write": [], "read": []},                      # leave: clinic admin only 
    "prices": {"write": ["accountant"], "read": ["receptionist", "doctor", "nurse", "lab_technician", "radiologist", "pharmacist"]},
    "payroll": {"write": [], "read": ["accountant"]},    # salaries: clinic admin pays, accountant can view 
    "cases": {"write": ["doctor", "pharmacist", "receptionist", "accountant"], "read": ["nurse", "lab_technician", "radiologist"]},   # the patient journey
    "clinical": {"write": ["doctor"], "read": ["nurse"]},                       # medical history, notes, diagnoses, treatment plans, referrals, follow-ups, discharge
    "labwork": {"write": ["lab_technician", "radiologist"], "read": ["doctor", "nurse"]},       # specimens, verification, quality control, equipment, incidents, lab reports
    # nurse (clinical care)
    "nursing_assess": {"write": ["nurse"], "read": ["doctor"]},
    "med_admin": {"write": ["nurse"], "read": ["doctor", "pharmacist"]},
    "injections": {"write": ["nurse"], "read": ["doctor"]},
    "wound_care": {"write": ["nurse"], "read": ["doctor"]},
    "procedures": {"write": ["nurse"], "read": ["doctor"]},
    "specimens_nurse": {"write": ["nurse"], "read": ["doctor", "lab_technician"]},
    "nursing_notes": {"write": ["nurse"], "read": ["doctor"]},
    # reception
    "queue": {"write": ["receptionist", "nurse", "doctor"], "read": ["lab_technician", "pharmacist", "accountant"]},
    "complaints": {"write": ["receptionist"], "read": []},
    "exits": {"write": ["receptionist"], "read": ["nurse", "doctor"]},
    "referral_desk": {"write": ["nurse", "receptionist", "doctor"], "read": []},   # the nurse refers clinically; the receptionist arranges it administratively
    # the pharmacist asks for stock; the clinic admin approves and buys it
    "stock_requests": {"write": ["pharmacist"], "read": ["doctor", "lab_technician"]},
    # accounting
    "suppliers": {"write": ["accountant"], "read": []},
    "supplier_bills": {"write": ["accountant"], "read": []},
    "bank_accounts": {"write": ["accountant"], "read": []},
    "bank_entries": {"write": ["accountant"], "read": []},
    "budgets": {"write": ["accountant"], "read": []},
    "refunds": {"write": ["accountant"], "read": []},
    "payroll_sheets": {"write": ["accountant"], "read": []},   # the accountant prepares and processes; only the clinic admin authorizes
    # every staff member reads their own activity log; the report pages are for the roles that print them
    "my_activity": {"write": [], "read": ["doctor", "nurse", "lab_technician", "pharmacist", "receptionist", "accountant", "radiologist"]},
    "reports_ops": {"write": [], "read": ["nurse", "receptionist", "accountant"]},
    # pharmacies (class P)
    "products": {"write": [], "read": ["pharmacy_seller"]},
    "purchases": {"write": [], "read": []},
    "sales": {"write": ["pharmacy_seller"], "read": []},
    "returns": {"write": ["pharmacy_seller"], "read": []},            # the seller requests; only the admin approves refunds
    "stocktake": {"write": ["pharmacy_seller"], "read": []},          # the seller assists with counting; only the admin finalizes
    "registers": {"write": ["pharmacy_seller"], "read": []},          # incidents, handover, cleaning, temperatures; the admin sees every register
    "finance": {"write": ["pharmacy_seller"], "read": []},            # the seller's own daily summary and cash closing
}


def module_level(clinic_class, role, module):
    if module not in CLASS_MODULES.get(clinic_class, []):
        return None
    if role == "admin":
        return "write"
    acc = MODULE_ACCESS[module]
    if role in acc["write"]:
        return "write"
    if role in acc["read"]:
        return "read"
    return None
