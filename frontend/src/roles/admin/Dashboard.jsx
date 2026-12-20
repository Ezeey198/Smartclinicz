import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="You have full control of this clinic."
    stats={[["cases_lab", "Cases at the lab"], ["cases_pharmacy", "Cases at the pharmacy"], ["cases_unpaid", "Bills awaiting payment"], ["cases_done_today", "Cases completed today"], ["patients", "Patients"], ["appointments_today", "Appointments today"], ["lab_open", "Lab tests pending"], ["rx_pending", "Prescriptions waiting"],
      ["low_stock", "Low stock"], ["invoices_unpaid", "Unpaid invoices"], ["wallet_balance", "Wallet balance", "money"], ["alerts", "New alerts"], ["collected", "Collected", "money"], ["staff", "Staff accounts"], ["staff_pending", "Awaiting activation"]]}
    list="today_list" listTitle="Today's appointments"
    links={[["/app/cases", "Case tracking", "Every patient journey, step by step", "cases"], ["/app/activity", "Audit trail", "Everything staff do, and when"], ["/app/clinical", "Clinical records", "Histories, diagnoses and plans", "clinical"],
      ["/app/billing", "Billing", "Invoices and payments", "billing"], ["/app/reports", "Reports", "Financial summary", "accounts"], ["/app/stock", "Stock", "View pharmacy and lab stock", "inventory"],
      ["/app/staff", "Staff", "Add people and manage roles"], ["/app/attendance", "Attendance", "Who is at work"], ["/app/subscription", "Subscription", "Keep the clinic active"],
      ["/app/wallet", "Wallet", "Payments and balance"], ["/app/files", "Patient files", "Full histories"], ["/app/settings", "Clinic settings", "Profile and details"]]} />;
}
