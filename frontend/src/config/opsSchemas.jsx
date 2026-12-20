// Fields and columns for the nurse, receptionist and accountant records (the backend side is routers/ops.py).
import { Pill } from "../components/ui";

const by = (list, names) => list.filter((x) => names.includes(x.name || x.key));
const patientF = { name: "patient_id", label: "Patient", type: "patient", required: true, full: true };
const patientC = { key: "patient_name", label: "Patient", strong: true };
const when = { key: "created_at", label: "Recorded", type: "stamp" };
const who = { key: "recorded_by", label: "By" };
const opts = (...xs) => xs.map((x) => (Array.isArray(x) ? { value: x[0], label: x[1] } : x));

// ---------------------------------------------------------------- nurse
export const assessFields = [patientF,
  { name: "complaints", label: "Patient complaints", type: "textarea", full: true },
  { name: "general_condition", label: "General condition", type: "select", options: ["Good", "Fair", "Poor", "Critical"] },
  { name: "consciousness", label: "Consciousness", type: "select", options: ["Alert", "Responds to voice", "Responds to pain", "Unresponsive"] },
  { name: "pain_score", label: "Pain score (0–10)", type: "number" },
  { name: "mobility", label: "Mobility", type: "select", options: ["Walks alone", "Needs help", "Wheelchair", "Bed-bound"] },
  { name: "skin", label: "Skin condition" },
  { name: "nursing_diagnosis", label: "Nursing diagnosis", type: "textarea", full: true },
  { name: "care_plan", label: "Care plan", type: "textarea", full: true },
  { name: "notes", label: "Other notes", type: "textarea", full: true }];
export const assessColumns = [when, patientC, { key: "general_condition", label: "Condition" }, { key: "pain_score", label: "Pain" }, { key: "nursing_diagnosis", label: "Nursing diagnosis" }, who];

export const MED_STATUS = ["given", "withheld", "refused", "delayed"];
export const medFields = [
  { name: "prescription_id", label: "Prescription (optional: fills in the drug)", full: true,
    source: { url: "/pharmacy", filter: (r) => r.status !== "cancelled", label: (r) => `${r.patient_name} · ${r.drug} ${r.dosage || ""} (${r.status})` } },
  { ...patientF, required: true },
  { name: "drug", label: "Drug" }, { name: "dose", label: "Dose" },
  { name: "route", label: "Route", type: "select", options: ["Oral", "IV", "IM", "SC", "Topical", "Inhaled", "Rectal", "Other"] },
  { name: "scheduled_time", label: "Scheduled time", type: "datetime-local" }, { name: "given_at", label: "Given at (blank = now)", type: "datetime-local" },
  { name: "status", label: "Outcome", type: "select", options: MED_STATUS },
  { name: "reason", label: "If not given: why", full: true }, { name: "notes", label: "Notes", type: "textarea", full: true }];
export const medColumns = [{ key: "given_at", label: "Given at", type: "datetime", strong: true }, patientC, { key: "drug", label: "Drug" }, { key: "dose", label: "Dose" }, { key: "route", label: "Route" },
  { key: "status", label: "Outcome", pill: true }, who];

export const injectionFields = [patientF,
  { name: "kind", label: "Type", type: "select", options: opts(["injection", "Injection"], ["vaccination", "Vaccination"]) },
  { name: "name", label: "Injection or vaccine", required: true }, { name: "dose", label: "Dose" },
  { name: "route", label: "Route", type: "select", options: ["IM", "IV", "SC", "ID", "Oral"] }, { name: "site", label: "Site (e.g. left arm)" },
  { name: "batch_no", label: "Batch number" }, { name: "expiry", label: "Expiry date", type: "date" },
  { name: "given_at", label: "Given at (blank = now)", type: "datetime-local" }, { name: "next_due", label: "Next dose due", type: "date" },
  { name: "status", label: "Status", type: "select", options: ["given", "deferred", "refused"] }, { name: "notes", label: "Notes", type: "textarea", full: true }];
export const injectionColumns = [{ key: "given_at", label: "Given at", type: "datetime", strong: true }, patientC, { key: "kind", label: "Type", render: (r) => <Pill tone={r.kind === "vaccination" ? "green" : "blue"}>{r.kind}</Pill> },
  { key: "name", label: "Name" }, { key: "dose", label: "Dose" }, { key: "batch_no", label: "Batch" }, { key: "next_due", label: "Next due" }, { key: "status", label: "Status", pill: true }, who];

export const woundFields = [patientF,
  { name: "wound_site", label: "Wound site", required: true }, { name: "wound_type", label: "Wound type", type: "select", options: ["Cut", "Burn", "Surgical", "Pressure sore", "Ulcer", "Bite", "Other"] },
  { name: "size", label: "Size (e.g. 4 × 2 cm)" }, { name: "dressing", label: "Dressing used" },
  { name: "appearance", label: "Wound appearance (healing, discharge, signs of infection)", type: "textarea", full: true },
  { name: "procedure_notes", label: "What was done", type: "textarea", full: true }, { name: "next_dressing", label: "Next dressing", type: "date" },
  { name: "status", label: "Status", type: "select", options: ["dressed", "healing", "infected", "healed"] }];
export const woundColumns = [when, patientC, { key: "wound_site", label: "Site" }, { key: "wound_type", label: "Type" }, { key: "dressing", label: "Dressing" }, { key: "next_dressing", label: "Next dressing" }, { key: "status", label: "Status", pill: true }, who];

export const procedureFields = [patientF,
  { name: "procedure_name", label: "Procedure", required: true, full: true,
    }, { name: "authorized_by", label: "Authorized by (doctor)", type: "doctor" },
  { name: "details", label: "How it was done", type: "textarea", full: true }, { name: "outcome", label: "Outcome", type: "textarea", full: true },
  { name: "status", label: "Status", type: "select", options: ["done", "partly_done", "not_done"] }];
export const procedureColumns = [when, patientC, { key: "procedure_name", label: "Procedure" }, { key: "authorized_by", label: "Authorized by" }, { key: "outcome", label: "Outcome" }, { key: "status", label: "Status", pill: true }, who];

export const SPECIMEN_STATUS = ["collected", "sent_to_lab", "rejected"];
export const specimenFields = [patientF,
  { name: "specimen_type", label: "Specimen", type: "select", options: ["Blood", "Urine", "Stool", "Sputum", "Swab", "Wound swab", "Other"], required: true },
  { name: "test_requested", label: "Test requested" }, { name: "container_label", label: "Container label / number" },
  { name: "collected_at", label: "Collected at (blank = now)", type: "datetime-local" }, { name: "status", label: "Status", type: "select", options: SPECIMEN_STATUS },
  { name: "notes", label: "Notes (fasting, difficulty, reason for rejection)", type: "textarea", full: true }];
export const specimenColumns = [{ key: "collected_at", label: "Collected", type: "datetime", strong: true }, patientC, { key: "specimen_type", label: "Specimen" }, { key: "test_requested", label: "Test" },
  { key: "container_label", label: "Label" }, { key: "status", label: "Status", pill: true }, who];

export const NOTE_KINDS = opts(["progress", "Progress note"], ["response", "Treatment response"], ["education", "Patient education"], ["emergency", "Emergency care"], ["follow_up", "Follow-up"]);
export const noteFields = [patientF,
  { name: "kind", label: "Kind of note", type: "select", options: NOTE_KINDS, required: true },
  { name: "note", label: "Note", type: "textarea", full: true, required: true },
  { name: "follow_up_date", label: "Follow-up date (if one is needed)", type: "date" },
  { name: "follow_up_done", label: "Follow-up done?", type: "select", options: ["no", "yes"], editOnly: true }];
export const noteColumns = [when, patientC, { key: "kind", label: "Kind", render: (r) => <Pill tone={r.kind === "emergency" ? "coral" : r.kind === "follow_up" ? "amber" : "gray"}>{(NOTE_KINDS.find((k) => k.value === r.kind) || {}).label || r.kind}</Pill> },
  { key: "note", label: "Note" }, { key: "follow_up_date", label: "Follow-up", render: (r) => (r.follow_up_date ? <>{r.follow_up_date} {r.follow_up_done ? <Pill value="completed">Done</Pill> : null}</> : "") }, who];

// ---------------------------------------------------------------- referrals (the nurse refers clinically, the receptionist arranges it)
export const REF_STATUS = ["sent", "seen", "closed", "cancelled"];
export const referralFields = [patientF,
  { name: "destination", label: "Refer to (facility or specialist)", required: true, full: true }, { name: "specialty", label: "Specialty" },
  { name: "urgency", label: "Urgency", type: "select", options: ["routine", "urgent", "emergency"] },
  { name: "reason", label: "Reason for referral", type: "textarea", full: true },
  { name: "status", label: "Status", type: "select", options: REF_STATUS, editOnly: true }, { name: "outcome", label: "Outcome / feedback", type: "textarea", full: true, editOnly: true }];
export const referralColumns = [{ key: "ref_no", label: "No.", strong: true }, patientC, { key: "destination", label: "Referred to" },
  { key: "urgency", label: "Urgency", render: (r) => <Pill tone={r.urgency === "emergency" ? "coral" : r.urgency === "urgent" ? "amber" : "gray"}>{r.urgency}</Pill> },
  { key: "reason", label: "Reason" }, { key: "status", label: "Status", pill: true }, { key: "created_by", label: "By" }];

// ---------------------------------------------------------------- reception
export const QUEUE_DEPTS = opts(["triage", "Triage (nurse)"], ["doctor", "Doctor"], ["lab", "Laboratory"], ["pharmacy", "Pharmacy"], ["accounts", "Accounts / payment"], ["reception", "Reception"]);
export const QUEUE_STATUS = ["waiting", "called", "in_service", "done", "left"];
export const queueFields = [patientF,
  { name: "department", label: "Send to", type: "select", options: QUEUE_DEPTS }, { name: "priority", label: "Priority", type: "select", options: ["normal", "priority", "emergency"] },
  { name: "notes", label: "Note", full: true }, { name: "status", label: "Status", type: "select", options: QUEUE_STATUS, editOnly: true }];
export const queueColumns = [{ key: "queue_no", label: "No.", strong: true }, patientC, { key: "department", label: "For", render: (r) => (QUEUE_DEPTS.find((d) => d.value === r.department) || {}).label || r.department },
  { key: "priority", label: "Priority", render: (r) => (r.priority === "normal" ? <span className="sub">Normal</span> : <Pill tone={r.priority === "emergency" ? "coral" : "amber"}>{r.priority}</Pill>) },
  { key: "notes", label: "Note" }, { key: "created_at", label: "Arrived", type: "stamp" }, { key: "status", label: "Status", pill: true }];

export const complaintFields = [
  { name: "patient_id", label: "Patient (if known)", type: "patient", full: true }, { name: "complainant", label: "Who is complaining" },
  { name: "channel", label: "How received", type: "select", options: ["In person", "Phone", "Letter", "Suggestion box", "Other"] },
  { name: "subject", label: "Subject", required: true, full: true }, { name: "details", label: "Details", type: "textarea", full: true },
  { name: "status", label: "Status", type: "select", options: ["open", "investigating", "resolved", "closed"], editOnly: true }, { name: "resolution", label: "What was done", type: "textarea", full: true, editOnly: true }];
export const complaintColumns = [when, { key: "subject", label: "Subject", strong: true }, { key: "complainant", label: "From", render: (r) => r.patient_name || r.complainant }, { key: "channel", label: "Channel" },
  { key: "resolution", label: "Resolution" }, { key: "status", label: "Status", render: (r) => <Pill tone={{ open: "coral", investigating: "amber", resolved: "green", closed: "gray" }[r.status]}>{r.status}</Pill> }];

export const exitFields = [patientF, { name: "instructions", label: "Instructions given to the patient", type: "textarea", full: true },
  { name: "follow_up_date", label: "Follow-up appointment date (books it automatically)", type: "date" }, { name: "follow_up_reason", label: "Follow-up reason" }];
export const exitColumns = [{ key: "exit_time", label: "Left at", type: "datetime", strong: true }, patientC, { key: "instructions", label: "Instructions" },
  { key: "follow_up_date", label: "Follow-up", render: (r) => r.follow_up_date || <span className="sub">None</span> }, who];

// ---------------------------------------------------------------- accounting
export const supplierBillFields = [
  { name: "supplier_id", label: "Supplier", required: true, full: true, source: { url: "/suppliers", label: (r) => r.name } },
  { name: "bill_no", label: "Supplier's invoice number" }, { name: "amount", label: "Amount (UGX)", type: "number", required: true },
  { name: "bill_date", label: "Invoice date", type: "date" }, { name: "due_date", label: "Due date", type: "date" }, { name: "description", label: "What it is for", full: true }];
const bal = { key: "balance", label: "Balance", render: (r) => Number((r.amount || 0) - (r.paid || 0)).toLocaleString() };
export const supplierBillColumns = [{ key: "bill_no", label: "Invoice", strong: true, render: (r) => <b>{r.bill_no || `#${r.id}`}</b> }, { key: "supplier_name", label: "Supplier" }, { key: "description", label: "For" },
  { key: "due_date", label: "Due" }, { key: "amount", label: "Amount", type: "money" }, { key: "paid", label: "Paid", type: "money" }, bal, { key: "status", label: "Status", pill: true }];

export const bankFields = [{ name: "name", label: "Account name", required: true, full: true }, { name: "bank", label: "Bank" }, { name: "account_no", label: "Account number" },
  { name: "currency", label: "Currency", type: "select", options: ["UGX", "USD", "EUR"] }, { name: "opening_balance", label: "Opening balance", type: "number" },
  { name: "status", label: "Status", type: "select", options: ["active", "closed"] }];
export const bankColumns = [{ key: "name", label: "Account", strong: true }, { key: "bank", label: "Bank" }, { key: "account_no", label: "Number" }, { key: "currency", label: "Currency" },
  { key: "opening_balance", label: "Opening balance", type: "money" }, { key: "status", label: "Status", pill: true }];
export const bankEntryFields = [
  { name: "bank_account_id", label: "Bank account", required: true, full: true, source: { url: "/bank_accounts", filter: (r) => r.status === "active", label: (r) => `${r.name} (${r.bank || "bank"})` } },
  { name: "entry_date", label: "Date", type: "date", required: true }, { name: "reference", label: "Reference" }, { name: "description", label: "Description", full: true },
  { name: "money_in", label: "Money in (deposit)", type: "number" }, { name: "money_out", label: "Money out (withdrawal)", type: "number" }];
export const bankEntryColumns = [{ key: "entry_date", label: "Date", strong: true }, { key: "bank_name", label: "Account" }, { key: "description", label: "Description" }, { key: "reference", label: "Reference" },
  { key: "money_in", label: "In", type: "money" }, { key: "money_out", label: "Out", type: "money" },
  { key: "reconciled", label: "Reconciled", render: (r) => (r.reconciled ? <Pill value="completed">Yes</Pill> : <Pill value="pending">No</Pill>) }];

export const budgetFields = [{ name: "period", label: "Month", type: "month", required: true },
  { name: "category", label: "Spending category", type: "select", options: ["Salaries", "Supplies", "Utilities", "Rent", "Maintenance", "Other"], required: true },
  { name: "amount", label: "Budget (UGX)", type: "number", required: true }, { name: "notes", label: "Notes", full: true }];

export const refundFields = [
  { name: "invoice_id", label: "Invoice to refund", required: true, full: true, source: { url: "/billing", filter: (r) => (r.paid || 0) > 0, label: (r) => `${r.invoice_no} · ${r.patient_name} · paid ${Number(r.paid).toLocaleString()}` } },
  { name: "amount", label: "Refund amount (UGX)", type: "number", required: true }, { name: "method", label: "Paid back by", type: "select", options: ["cash", "mobile_money", "bank", "wallet"] },
  { name: "reason", label: "Reason", type: "textarea", full: true, required: true }];
export const refundColumns = [{ key: "created_at", label: "Requested", type: "stamp" }, { key: "invoice_no", label: "Invoice", strong: true }, { key: "patient_name", label: "Patient" }, { key: "amount", label: "Amount", type: "money" },
  { key: "reason", label: "Reason" }, { key: "decided_by", label: "Decided by" }, { key: "status", label: "Status", render: (r) => <Pill tone={{ requested: "amber", approved: "blue", rejected: "coral", paid: "green" }[r.status]}>{r.status}</Pill> }];

export const sheetFields = [{ name: "staff_id", label: "Staff member", type: "staff", required: true, full: true }, { name: "month", label: "Salary month", type: "month", required: true },
  { name: "basic", label: "Basic salary (UGX)", type: "number", required: true }, { name: "allowances", label: "Allowances (UGX)", type: "number" }, { name: "deductions", label: "Deductions: PAYE, NSSF, advances (UGX)", type: "number" },
  { name: "note", label: "Note", full: true }];
export const sheetColumns = [{ key: "month", label: "Month", strong: true }, { key: "staff_name", label: "Staff member" }, { key: "basic", label: "Basic", type: "money" }, { key: "allowances", label: "Allowances", type: "money" },
  { key: "deductions", label: "Deductions", type: "money" }, { key: "net", label: "Net pay", render: (r) => <b>{Number(r.net || 0).toLocaleString()}</b>, csv: (r) => r.net },
  { key: "authorized_by", label: "Authorized by" }, { key: "status", label: "Status", render: (r) => <Pill tone={{ draft: "amber", authorized: "blue", paid: "green" }[r.status]}>{r.status}</Pill> }];
