// The receptionist's pages built on the shared table-and-form page.
import { useState } from "react";
import { Link } from "react-router-dom";
import { BellRing } from "lucide-react";
import api, { errMsg } from "../../api";
import DataPage from "../../components/DataPage";
import OpenCaseModal from "../../components/cases/OpenCaseModal";
import QueuePage from "../../components/QueuePage";
import RangeReport from "../../components/RangeReport";
import { DOCS } from "../../config/documents";
import { Notice } from "../../components/ui";
import { APPT_STATUS, apptColumns, apptFields, patientColumns, patientFields } from "../../config/schemas";
import { complaintColumns, complaintFields, exitColumns, exitFields, referralColumns, referralFields, REF_STATUS } from "../../config/opsSchemas";

const todayStr = () => new Date().toISOString().slice(0, 10);

export const Queue = () => <QueuePage />;

// ---- appointments: book, reschedule, cancel, check in and send reminders
export function Appointments() {
  const [msg, setMsg] = useState(null);
  const [k, setK] = useState(0);
  const remindDay = async () => {
    const d = window.prompt("Send reminders for which date? (YYYY-MM-DD)", new Date(Date.now() + 864e5).toISOString().slice(0, 10));
    if (!d) return;
    try { const r = await api.post("/ops/appointments/remind-day", { date: d }); setMsg({ tone: "success", text: `${r.data.sent} of ${r.data.appointments} patients reminded for ${r.data.date}.` }); } catch (e) { setMsg({ tone: "error", text: errMsg(e) }); }
  };
  return (
    <>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <DataPage key={k} docBuilder={DOCS.appointment_slip} module="appointments" title="Appointments" single="appointment" createLabel="Book appointment" empty="No appointments yet. Book the first one."
        sub="Book, reschedule, cancel and remind. Press the pencil to change the date or time." columns={apptColumns} fields={apptFields} statuses={APPT_STATUS}
        extra={<button className="btn ghost sm no-print" onClick={remindDay}><BellRing size={15} />Send reminders for a day</button>}
        tabs={[{ key: "up", label: "Upcoming", filter: (r) => ["scheduled", "checked_in"].includes(r.status) }, { key: "all", label: "All", filter: () => true }]}
        rowActions={(r, { patch, notify }) => r.status === "scheduled" ? [
          { label: "Check in", tone: "primary", onClick: () => patch(r, { status: "checked_in" }, "Patient checked in and added to the queue.") },
          { label: "Remind", onClick: () => api.post(`/ops/appointments/${r.id}/remind`).then(() => notify({ tone: "success", text: "Reminder sent." })).catch((e) => notify({ tone: "error", text: errMsg(e) })) },
          { label: "Cancel", onClick: () => patch(r, { status: "cancelled" }, "Appointment cancelled.") }] : []} />
    </>
  );
}

// ---- patient check-in: arrivals with an appointment, and walk-ins through the queue
export const CheckIn = () => (
  <DataPage module="appointments" title="Patient check-in" single="appointment" noEdit canCreate={false} empty="No appointments yet."
    sub="Check in patients as they arrive. Checking in adds them to today's queue and tells the nurses. Walk-ins without an appointment go straight to the queue."
    extra={<Link className="btn ghost sm no-print" to="/app/queue">Walk-in: add to queue</Link>}
    columns={apptColumns} statuses={APPT_STATUS} fields={apptFields} exportName="attendance"
    tabs={[{ key: "wait", label: "Expected today", filter: (r) => r.status === "scheduled" && (r.scheduled_at || "").startsWith(todayStr()) }, { key: "in", label: "Checked in", filter: (r) => ["checked_in", "completed"].includes(r.status) && (r.scheduled_at || "").startsWith(todayStr()) },
      { key: "late", label: "Earlier, still scheduled", filter: (r) => r.status === "scheduled" && (r.scheduled_at || "") < todayStr() }, { key: "all", label: "All", filter: () => true }]}
    rowActions={(r, { patch }) => r.status === "scheduled" ? [{ label: "Check in", tone: "primary", onClick: () => patch(r, { status: "checked_in" }, "Patient checked in and added to the queue.") }] : []} />
);

// ---- patient directory and search (find any patient by name, number or phone)
export function Directory() {
  const [recv, setRecv] = useState(null);
  const [msg, setMsg] = useState(null);
  const [k, setK] = useState(0);
  return (
    <>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <DataPage key={k} docBuilder={DOCS.patient_summary} module="patients" title="Patient directory" single="patient" readOnly canCreate={false} empty="No patients yet."
        sub="Search by name, patient number, phone or next of kin. Open a patient to verify their details." columns={[...patientColumns, { key: "next_of_kin", label: "Next of kin" }, { key: "next_of_kin_phone", label: "Kin phone" }]} fields={patientFields} exportName="patient-directory"
        rowActions={(r) => [{ label: "Add to queue", onClick: () => api.post("/queue", { patient_id: r.id, department: "triage" }).then(() => setMsg({ tone: "success", text: `${r.full_name} was added to the queue.` })).catch((e) => setMsg({ tone: "error", text: errMsg(e) })) },
          { label: "Receive visit", tone: "primary", onClick: () => setRecv(r) }]} />
      {recv && <OpenCaseModal reception presetPatient={recv} onClose={() => setRecv(null)} onDone={() => { setRecv(null); setK(k + 1); }} />}
    </>
  );
}

export const Complaints = () => (
  <DataPage module="complaints" title="Patient complaints" single="complaint" createLabel="Record complaint" empty="No complaints recorded."
    sub="Receive and follow up inquiries and complaints until they are resolved." columns={complaintColumns} fields={complaintFields} statuses={["open", "investigating", "resolved", "closed"]} defaults={{ status: "open" }}
    tabs={[{ key: "open", label: "Open", filter: (r) => ["open", "investigating"].includes(r.status) }, { key: "all", label: "All", filter: () => true }]}
    rowActions={(r, { patch }) => ["open", "investigating"].includes(r.status) ? [{ label: "Resolve", tone: "primary", onClick: () => patch(r, { status: "resolved" }, "Complaint resolved.") }] : []} exportName="complaints" />
);

export const Referrals = () => (
  <DataPage module="referral_desk" title="Referrals" single="referral" createLabel="Arrange referral" empty="No referrals yet."
    sub="Arrange the administrative side of referrals: where the patient is going, transport and the feedback that comes back." columns={referralColumns} fields={referralFields} statuses={REF_STATUS} defaults={{ urgency: "routine" }} exportName="referrals" />
);

export const Exits = () => (
  <DataPage module="exits" title="Discharge and follow-up" single="patient exit" createLabel="Discharge patient" empty="No patients discharged yet."
    sub="Record the patient's exit. A follow-up date books the appointment, texts the patient and closes today's queue entries." columns={exitColumns} fields={exitFields} exportName="discharges" />
);

export const Reports = () => (
  <RangeReport kind="reception" title="Reception reports" sub="Daily attendance, appointments, the queue and complaints."
    tables={(d) => [
      { title: "Appointments", cols: ["When", "Patient", "Doctor", "Reason", "Status"], rows: d.appointments.map((a) => [a.scheduled_at, a.patient_name, a.doctor_name, a.reason, a.status]) },
      { title: "Attendance and queue", cols: ["Date", "No.", "Patient", "Went to", "Priority", "Status", "Added by"], rows: d.attendance.map((x) => [x.queue_date, x.queue_no, x.patient_name, x.department, x.priority, x.status, x.added_by]) },
    ]} />
);
