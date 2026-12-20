import DataPage from "../../components/DataPage";
import { APPT_STATUS, apptColumns } from "../../config/schemas";

// The nurse sees today's appointments and who has checked in. Booking and checking in is the front desk's work; the nurse receives patients from the queue.
export default function Appointments() {
  return <DataPage module="appointments" title="Appointments and check-ins" single="appointment" readOnly empty="No appointments yet."
    sub="View only: who is expected and who has checked in." columns={apptColumns} statuses={APPT_STATUS}
    tabs={[{ key: "in", label: "Checked in", filter: (r) => r.status === "checked_in" }, { key: "wait", label: "Expected", filter: (r) => r.status === "scheduled" }, { key: "all", label: "All", filter: () => true }]} />;
}
