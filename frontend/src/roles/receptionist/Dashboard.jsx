import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Front desk: registrations, bookings, the queue and today's arrivals."
    stats={[["appointments_today", "Appointments today"], ["checked_in", "Checked in"], ["queue_waiting", "Waiting in the queue"], ["queue_served", "Served today"], ["patients", "Patients"], ["complaints_open", "Open complaints"], ["referrals_open", "Open referrals"]]}
    list="today_list" listTitle="Today's appointments"
    links={[["/app/registration", "Registration and visits", "Register patients, receive a visit, search"], ["/app/schedule", "Appointments and calendar", "Book, remind, the month at a glance"],
      ["/app/front-desk", "Check-in and queue", "Arrivals, walk-ins, departments"], ["/app/referrals", "Referrals", "Administrative arrangements"], ["/app/exits", "Discharge and follow-up", "Patient exit"],
      ["/app/complaints", "Patient complaints", "Inquiries and complaints"], ["/app/reports", "Reception reports", "Attendance and appointments"], ["/app/my-activity", "My activity", "What you recorded"]]} />;
}
