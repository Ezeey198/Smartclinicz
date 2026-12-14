import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Your patients, results and prescriptions at a glance. Critical lab results and follow-ups due are shown first."
    stats={[["critical_open", "Critical results to acknowledge"], ["cases_with_doctor", "Patients waiting for me"], ["cases_back", "Results back from the lab"], ["cases_lab", "At the lab"], ["cases_pharmacy", "At the pharmacy"], ["my_appointments", "My appointments today"],
      ["followups_due", "Follow-ups due this week"], ["lab_ready", "Lab results released (3 days)"], ["appointments_today", "Clinic appointments today"], ["lab_completed", "Lab results ready"], ["imaging_reported", "Imaging reports ready"], ["patients", "Patients"]]}
    list="my_list" listTitle="My appointments today"
    links={[["/app/desk", "Patient desk", "Receive patients and consult", "cases"], ["/app/clinical", "Clinical records", "History, diagnoses, plans, referrals", "clinical"], ["/app/appointments", "My appointments", "Today's queue"], ["/app/consultations", "Consultations", "Diagnosis and treatment notes"],
      ["/app/lab", "Lab requests & results", "Order tests, read verified results", "lab"], ["/app/prescriptions", "Prescriptions", "Send drugs to the pharmacy"], ["/app/imaging", "Imaging requests", "X-ray, ultrasound and more", "imaging"],
      ["/app/clinical-report", "Clinical report", "Your activity for a period", "clinical"], ["/app/files", "Patient files", "Full patient history"]]} />;
}
