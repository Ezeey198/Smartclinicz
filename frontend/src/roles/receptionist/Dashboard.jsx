import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Front desk: registrations, bookings, the queue and today's arrivals."
    stats={[["appointments_today", "Appointments today"], ["checked_in", "Checked in"], ["queue_waiting", "Waiting in the queue"], ["queue_served", "Served today"], ["patients", "Patients"], ["complaints_open", "Open complaints"], ["referrals_open", "Open referrals"]]}
    list="today_list" listTitle="Today's appointments"
    links={[["/app/patients", "Patient registration", "Register new patients"], ["/app/directory", "Patient directory", "Search and verify patients"], ["/app/appointments", "Appointments", "Book, reschedule, remind"],
      ["/app/calendar", "Appointment calendar", "The month at a glance"], ["/app/checkin", "Patient check-in", "Arrivals and walk-ins"], ["/app/queue", "Queue management", "Direct patients to departments"],
      ["/app/desk", "Visit management", "Receive a visit, assign a doctor", "cases"], ["/app/referrals", "Referrals", "Administrative arrangements"], ["/app/exits", "Discharge and follow-up", "Patient exit"],
      ["/app/complaints", "Patient complaints", "Inquiries and complaints"], ["/app/reports", "Reception reports", "Attendance and appointments"], ["/app/my-activity", "My activity", "What you recorded"]]} />;
}
