import DataPage from "./DataPage";
import { queueColumns, queueFields, QUEUE_STATUS } from "../config/opsSchemas";

// Today's patient queue. The receptionist adds patients and sends them on; the nurse (and the doctor) call the next patient and close each turn.
export default function QueuePage({ nurse }) {
  return (
    <DataPage module="queue" title={nurse ? "Patient queue" : "Queue management"} single="queue entry" createLabel="Add to queue" empty="Nobody is in the queue."
      sub={nurse ? "Call the next patient, start triage and close each turn." : "Add arriving patients, set priority and direct them to the right department."}
      columns={queueColumns} fields={queueFields} statuses={QUEUE_STATUS} defaults={{ department: nurse ? "triage" : "triage", priority: "normal" }}
      tabs={[{ key: "now", label: "Today: waiting and in service", filter: (r) => ["waiting", "called", "in_service"].includes(r.status) && r.queue_date === new Date().toISOString().slice(0, 10) },
        { key: "done", label: "Done today", filter: (r) => ["done", "left"].includes(r.status) && r.queue_date === new Date().toISOString().slice(0, 10) }, { key: "all", label: "All", filter: () => true }]}
      rowActions={(r, { patch }) => [
        r.status === "waiting" && { label: "Call", tone: "primary", onClick: () => patch(r, { status: "called" }, "Patient called.") },
        r.status === "called" && { label: "Start", tone: "primary", onClick: () => patch(r, { status: "in_service" }, "Service started.") },
        ["waiting", "called", "in_service"].includes(r.status) && { label: "Done", onClick: () => patch(r, { status: "done" }, "Marked done.") },
        ["waiting", "called"].includes(r.status) && { label: "Left", onClick: () => patch(r, { status: "left" }, "Marked as left without service.") }]} />
  );
}
