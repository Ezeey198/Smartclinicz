import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Triage, nursing care and patient flow."
    stats={[["queue_waiting", "Waiting in the queue"], ["checked_in", "Checked in"], ["visits_today", "Vitals recorded today"], ["assessments_today", "Assessments today"], ["meds_given_today", "Medicines given today"],
      ["injections_today", "Injections today"], ["wounds_today", "Wounds dressed today"], ["specimens_today", "Specimens collected today"], ["followups_due", "Follow-ups due"], ["referrals_open", "Open referrals"], ["lab_open", "Lab tests pending"]]}
    list="today_list" listTitle="Today's appointments"
    links={[["/app/queue", "Patient queue", "Receive the next patient"], ["/app/triage", "Triage and vitals", "Urgency and vital signs"], ["/app/assessments", "Nursing assessment", "Complaints and care plan"],
      ["/app/med-admin", "Medication administration", "Give prescribed medicines"], ["/app/injections", "Injections and vaccinations", "With batch and next dose"], ["/app/wounds", "Wound care", "Dressings"],
      ["/app/procedures", "Procedures", "Authorized nursing procedures"], ["/app/specimens", "Specimen collection", "Collect and label"], ["/app/monitoring", "Monitoring and follow-up", "Progress, education, emergencies"],
      ["/app/referrals", "Referrals", "Refer critical cases"], ["/app/reports", "Nursing reports", "Print or download"], ["/app/my-activity", "My activity", "What you recorded"]]} />;
}
