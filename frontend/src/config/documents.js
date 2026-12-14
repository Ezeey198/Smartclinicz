// What each printable document contains, and which roles may stamp it (the clinic admin may stamp all of them).
// Documents show the patient's workflow only. They never print the name of a staff member (the leave letter and salary slip are about a staff member, so they name that person).
import { fmtStamp, label, ugx } from "../components/ui";
import { EVENT_LABEL } from "../components/cases/meta";

export const STAMPERS = {
  invoice: ["accountant", "receptionist", "pharmacist"], receipt: ["accountant", "pharmacist"],
  prescription: ["doctor", "pharmacist"], consultation: ["doctor", "nurse"], lab_report: ["lab_technician", "doctor"],
  imaging_report: ["radiologist", "doctor"], appointment_slip: ["receptionist", "nurse", "doctor"], goods_received: ["pharmacist"],
  leave_letter: [], salary_slip: ["accountant"], patient_summary: ["doctor", "nurse", "receptionist"], medical_record: ["doctor", "nurse"],
  expense_voucher: ["accountant"], case_file: ["doctor", "pharmacist", "accountant"], sale_receipt: ["pharmacy_seller"], retail_receipt: ["pharmacist"], pharm_purchase: ["pharmacist"], medicine_label: [],
};

const when = (r) => fmtStamp(r.created_at);
const money = (n) => ugx(n);

export const DOCS = {
  invoice: (r) => ({ type: "invoice", id: r.id, ref: r.invoice_no, title: "Invoice",
    meta: [["Patient", r.patient_name], ["Date", when(r)], ["Status", label(r.status)]],
    sections: [{ heading: "Charges", table: { cols: ["Description", "Amount"], rows: [[r.description, money(r.amount)]] } },
      { rows: [["Amount", money(r.amount)], ["Paid", money(r.paid)], ["Balance", money((r.amount || 0) - (r.paid || 0))]] }] }),
  receipt: (r) => ({ type: "receipt", id: r.id, ref: r.receipt_no, title: "Payment receipt",
    meta: [["Patient", r.patient_name], ["Invoice", r.invoice_no], ["Date", fmtStamp(r.created_at)], ["Method", label(r.method)]],
    sections: [{ rows: [["Amount received", money(r.amount)]] }] }),
  prescription: (r) => ({ type: "prescription", id: r.id, ref: `Rx ${String(r.id).padStart(5, "0")}`, title: "Prescription",
    meta: [["Patient", r.patient_name], ["Date", when(r)], ["Status", label(r.status)]],
    sections: [{ heading: "Medication", table: { cols: ["Drug", "Dosage", "Duration"], rows: [[r.drug, r.dosage, r.duration]] } }] }),
  consultation: (r) => ({ type: "consultation", id: r.id, ref: `CR ${String(r.id).padStart(5, "0")}`, title: "Consultation record",
    meta: [["Patient", r.patient_name], ["Date", when(r)]],
    sections: [{ heading: "Vital signs", rows: [["Temperature", r.temperature], ["Blood pressure", r.blood_pressure], ["Pulse", r.pulse], ["Weight", r.weight]] },
      { heading: "Complaints", text: r.complaints }, { heading: "Diagnosis", text: r.diagnosis }, { heading: "Treatment", text: r.treatment_notes }] }),
  lab_report: (r) => ({ type: "lab_report", id: r.id, ref: `LAB ${String(r.id).padStart(5, "0")}`, title: "Laboratory report",
    ready: r.status === "completed", readyNote: "Finish the test (status Completed) before stamping the report.",
    meta: [["Patient", r.patient_name], ["Requested", when(r)], ["Status", label(r.status)]],
    sections: [{ heading: "Test", text: r.test_name }, { heading: "Clinical notes", text: r.notes }, { heading: "Result", text: r.result }] }),
  discharge_summary: (d, p = {}) => ({ type: "discharge_summary", id: d.id, ref: `DR-${String(d.id).padStart(5, "0")}`, title: "Discharge summary", ready: !!d.signed_at,
    meta: [["Patient", p.full_name], ["Patient no.", p.patient_no], ["Discharged by", d.signed_by || d.created_by], ["Signed", d.signed_at ? fmtStamp(d.signed_at) : "Not signed yet"]],
    sections: [{ heading: "Summary", text: d.summary }, { heading: "Condition at discharge", text: d.condition }, { heading: "Instructions to the patient", text: d.instructions }, { heading: "Follow-up", text: d.follow_up }] }),
  referral_letter: (r, p = {}) => ({ type: "referral_letter", id: r.id, ref: r.ref_no, title: "Referral letter", ready: true,
    meta: [["Patient", p.full_name], ["Patient no.", p.patient_no], ["Referred to", r.destination], ["Specialty", r.specialty], ["Urgency", label(r.urgency)], ["Referred by", r.created_by], ["Date", fmtStamp(r.created_at)]],
    sections: [{ heading: "Reason for referral", text: r.reason }, ...(p.allergies ? [{ heading: "Known allergies", text: p.allergies }] : [])] }),
  // The released laboratory report, exactly as it was authorized (see /labwork/orders/{id}/report).
  lab_report_released: (r) => ({ type: "lab_report", id: r.order_id, ref: r.report_no, title: "Laboratory report", ready: true,
    meta: [["Patient", r.patient?.name], ["Patient no.", r.patient?.patient_no], ["Test", r.test], ["Requested by", r.requested_by], ["Released", fmtStamp(r.released_at)]],
    sections: [{ heading: "Specimen", rows: [["Specimen no.", r.specimen?.number], ["Type", r.specimen?.type], ["Collected by", r.specimen?.collected_by], ["Collected", r.specimen?.collected_at ? fmtStamp(r.specimen.collected_at) : null], ["Method", r.method]] },
      { heading: "Results", table: { cols: ["Test", "Result", "Unit", "Reference", "Flag"], rows: (r.lines || []).map((l) => [l.parameter, l.value, l.unit, l.reference_range, l.flag && l.flag !== "normal" ? l.flag.toUpperCase() : l.flag ? "Normal" : ""]) } },
      ...(r.findings ? [{ heading: "Findings", text: r.findings }] : []), ...(r.critical ? [{ heading: "Critical result", text: "This report contains a critical result. The requesting doctor was notified." }] : []),
      { heading: "Authorization", rows: [["Result entered by", r.result_by], ["Verified by", r.verified_by], ["Released by", r.released_by]] }] }),
  imaging_report: (r) => ({ type: "imaging_report", id: r.id, ref: `IMG ${String(r.id).padStart(5, "0")}`, title: "Imaging report",
    ready: r.status === "reported", readyNote: "Release the report (status Reported) before stamping it.",
    meta: [["Patient", r.patient_name], ["Requested", when(r)], ["Status", label(r.status)]],
    sections: [{ rows: [["Examination", r.exam_type], ["Area", r.body_part]] }, { heading: "Clinical information", text: r.clinical_info }, { heading: "Findings", text: r.findings }] }),
  appointment_slip: (r) => ({ type: "appointment_slip", id: r.id, ref: `APT ${String(r.id).padStart(5, "0")}`, title: "Appointment slip",
    meta: [["Patient", r.patient_name], ["When", (r.scheduled_at || "").replace("T", " ")], ["Status", label(r.status)]],
    sections: [{ heading: "Reason for visit", text: r.reason }] }),
  goods_received: (r) => ({ type: "goods_received", id: r.id, ref: r.medicine_code || `STK ${String(r.id).padStart(5, "0")}`, title: "Stock record",
    meta: [["Medicine ID", r.medicine_code], ["Item", r.name], ["Category", r.category], ["Available", `${r.quantity ?? 0} ${r.unit || ""}`]],
    sections: [{ rows: [["Reorder level", r.reorder_level], ["Nearest expiry", r.expiry_date]] },
      ...(r.batches && r.batches.length ? [{ heading: "Stock entries", table: { cols: ["Stock ID", "Batch", "Received", "Available", "Purchase", "Selling", "Expiry", "Supplier", "Location"],
        rows: r.batches.map((b) => [b.stock_no, b.batch_no, b.qty_received, b.qty_available, money(b.purchase_price), money(b.selling_price), b.expiry_date, b.supplier, b.location]) } }] : [])] }),
  leave_letter: (r) => ({ type: "leave_letter", id: r.id, ref: `LV ${String(r.id).padStart(5, "0")}`, title: "Leave letter",
    meta: [["Staff member", r.staff_name], ["Leave type", r.leave_type], ["Decision", label(r.status)]],
    sections: [{ rows: [["From", r.start_date], ["To", r.end_date]] }, { heading: "Reason", text: r.reason }] }),
  salary_slip: (r) => ({ type: "salary_slip", id: r.id, ref: `SAL ${String(r.id).padStart(5, "0")}`, title: "Salary slip",
    meta: [["Staff member", r.staff_name], ["Month", r.month]],
    sections: [{ rows: [["Amount paid", money(r.amount)]] }, { heading: "Note", text: r.note }] }),
  patient_summary: (r) => ({ type: "patient_summary", id: r.id, ref: r.patient_no, title: "Patient summary",
    meta: [["Name", r.full_name], ["Patient no.", r.patient_no], ["Gender", r.gender], ["Date of birth", r.date_of_birth]],
    sections: [{ rows: [["Phone", r.phone], ["Address", r.address], ["Blood group", r.blood_group], ["Next of kin", [r.next_of_kin, r.next_of_kin_phone].filter(Boolean).join(" · ")]] },
      { heading: "Known allergies", text: r.allergies }] }),
  // The whole patient file as one stampable document. It lists only the parts the person's role is allowed to see.
  medical_record: (f) => {
    const p = f.patient, d = (v) => (v ? fmtStamp(v) : "-");
    const table = (heading, key, cols, row) => (f[key] && f[key].length ? { heading, table: { cols, rows: f[key].map(row) } } : null);
    return { type: "medical_record", id: p.id, ref: p.patient_no, title: "Patient medical record",
      meta: [["Name", p.full_name], ["Patient no.", p.patient_no], ["Gender", p.gender], ["Date of birth", p.date_of_birth]],
      sections: [
        { rows: [["Phone", p.phone], ["Address", p.address], ["Blood group", p.blood_group], ["Next of kin", [p.next_of_kin, p.next_of_kin_phone].filter(Boolean).join(" · ")]] },
        { heading: "Known allergies", text: p.allergies },
        table("Consultations", "visits", ["Date", "Complaints", "Diagnosis", "Treatment"], (r) => [d(r.created_at), r.complaints, r.diagnosis, r.treatment_notes]),
        table("Laboratory", "lab", ["Date", "Test", "Result", "Status"], (r) => [d(r.created_at), r.test_name, r.result, label(r.status)]),
        table("Prescriptions", "pharmacy", ["Date", "Drug", "Dosage", "Duration", "Status"], (r) => [d(r.created_at), r.drug, r.dosage, r.duration, label(r.status)]),
        table("Imaging", "imaging", ["Date", "Exam", "Area", "Report"], (r) => [d(r.created_at), r.exam_type, r.body_part, r.findings]),
        table("Case files", "cases", ["Case", "Opened", "Diagnosis", "Stage"], (r) => [r.case_no, d(r.created_at), r.diagnosis, label(r.stage)]),
      ].filter(Boolean) };
  },
  // A receipt for a walk-in sale. Like every document it shows no staff name.
  retail_receipt: (s) => ({ type: "retail_receipt", id: s.id, ref: s.receipt_no, title: "Sales receipt",
    meta: [["Receipt no.", s.receipt_no], ["Date", fmtStamp(s.created_at)], ["Customer", s.customer_name], ["Paid by", label(s.payment_method)], ...(s.payment_ref ? [["Reference", s.payment_ref]] : [])],
    sections: [{ table: { cols: ["Item", "Qty", "Unit price", "Amount"], rows: s.lines.map((l) => [l.item_name, l.quantity, money(l.unit_price), money(l.line_total)]) } },
      { rows: [["Subtotal", money(s.subtotal)], ...(s.discount ? [["Discount", money(s.discount)]] : []), ["Total", money(s.total)], ["Amount paid", money(s.amount_paid)], ...(s.change_given ? [["Change", money(s.change_given)]] : [])] }] }),
  // The labels for the medicines handed to a patient: what it is, how much, how often, for how long.
  medicine_label: (d) => ({ type: "medicine_label", id: d.case.id, ref: d.case.case_no, title: "Medicine labels",
    meta: [["Patient", d.patient.full_name], ["Patient no.", d.patient.patient_no], ["Date", fmtStamp(new Date().toISOString())]],
    sections: d.prescriptions.filter((r) => r.status === "dispensed").map((r) => ({ heading: r.drug, rows: [["Dosage", r.dosage], ["How often", r.frequency], ["For how long", r.duration], ["Quantity", r.quantity], ["Directions", "Keep out of reach of children. Finish the course unless told otherwise."]] })) }),
  expense_voucher: (r) => ({ type: "expense_voucher", id: r.id, ref: `EXP ${String(r.id).padStart(5, "0")}`, title: "Expense voucher",
    meta: [["Date", r.expense_date || when(r)], ["Category", r.category], ["Paid from", r.paid_from_wallet ? "Clinic wallet" : "Outside the wallet"]],
    sections: [{ heading: "Description", text: r.description }, { rows: [["Amount", money(r.amount)]] }] }),
  case_file: (d) => {
    const c = d.case, p = d.patient, t = d.totals;
    return { type: "case_file", id: c.id, ref: c.case_no, title: "Patient case file",
      ready: ["awaiting_payment", "completed"].includes(c.stage), readyNote: "The case file can be stamped once the pharmacy has generated the bill.",
      meta: [["Patient", p.full_name], ["Patient no.", p.patient_no], ["Visit No.", c.visit_no ? `No. ${c.visit_no}` : "-"], ["Opened", fmtStamp(c.created_at)], ["Stage", label(c.stage)], ["Closed", c.closed_at ? fmtStamp(c.closed_at) : "-"]],
      sections: [
        { heading: "Patient information", rows: [["Gender", p.gender], ["Date of birth", p.date_of_birth], ["Phone", p.phone], ["Address", p.address], ["Blood group", p.blood_group], ["Allergies", p.allergies],
          ["Next of kin", [p.next_of_kin, p.next_of_kin_phone].filter(Boolean).join(" · ")]] },
        { heading: "Consultation", rows: [["Temperature", c.temperature], ["Blood pressure", c.blood_pressure], ["Pulse", c.pulse], ["Respiratory rate", c.respiratory_rate], ["Oxygen saturation", c.oxygen_saturation], ["Weight", c.weight], ["Height", c.height]] },
        { heading: "Complaints", text: c.complaints }, { heading: "Examination", text: c.examination }, { heading: "Diagnosis", text: c.diagnosis }, { heading: "Treatment notes", text: c.treatment_notes },
        d.labs.length ? { heading: "Laboratory", table: { cols: ["Test", "Result", "Status"], rows: d.labs.map((l) => [l.test_name, l.result, label(l.status)]) } } : null,
        d.prescriptions.length ? { heading: "Prescribed drugs", table: { cols: ["Drug", "Dosage", "Duration", "Qty", "Status"], rows: d.prescriptions.map((r) => [r.drug, r.dosage, r.duration, r.quantity, label(r.status)]) } } : null,
        { heading: "Bill", table: { cols: ["Item", "Qty", "Unit price", "Amount"], rows: d.charges.map((x) => [x.description, x.quantity, ugx(x.unit_price), ugx(x.amount)]) } },
        { rows: [["Consultation and registration", ugx(t.registration + t.consultation)], ["Laboratory", ugx(t.lab)], ["Drugs", ugx(t.drug + t.other)], ["Total", ugx(t.total)], ["Paid", ugx(t.paid)], ["Balance", ugx(t.balance)]] },
        d.payments.length ? { heading: "Payments received", table: { cols: ["Receipt", "Date", "Method", "Amount"], rows: d.payments.map((x) => [x.receipt_no, fmtStamp(x.created_at), label(x.method), ugx(x.amount)]) } } : null,
        { heading: "Patient workflow", table: { cols: ["When", "Step"], rows: d.events.map((e) => [fmtStamp(e.created_at), `${EVENT_LABEL[e.kind] || e.kind}${e.details ? ": " + e.details : ""}`]) } },
      ].filter(Boolean) };
  },
  sale_receipt: (s) => ({ type: "sale_receipt", id: s.id, ref: s.receipt_no, title: "Sales receipt", optionalStamp: true,
    meta: [["Date", fmtStamp(s.created_at)], ["Customer", s.customer_name || "Walk-in customer"], ["Served by", s.sold_by], ["Payment", label(s.payment_method)], ...(s.payment_ref ? [["Reference", s.payment_ref]] : []),
      ["Status", s.status === "voided" ? "CANCELLED" : s.payment_method === "credit" ? "On credit (not yet paid)" : "Paid"]],
    sections: [{ table: { cols: ["Item", "Qty", "Price", "Amount"], rows: s.lines.map((l) => [l.product_name, l.quantity, ugx(l.unit_price), ugx(l.line_total)]) } },
      { rows: [["Subtotal", ugx(s.subtotal)], ...(s.discount ? [["Discount", ugx(s.discount)]] : []), ["Total", ugx(s.total)], ["Amount paid", ugx(s.amount_paid)], ["Change", ugx(s.change_given)]] }] }),
};
