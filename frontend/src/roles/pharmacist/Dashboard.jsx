import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Prescriptions to dispense and stock that is running low."
    stats={[["cases_pharmacy", "Patients to serve"], ["cases_unpaid", "Bills awaiting payment"], ["payments_today", "Received today", "money"], ["rx_pending", "Waiting to dispense"], ["rx_dispensed", "Dispensed"], ["stock_items", "Stock items"], ["low_stock", "Low stock"]]}
    list="low_list" listKind="stock" listTitle="Running low"
    links={[["/app/desk", "Pharmacy desk", "Sell drugs and generate the bill", "cases"], ["/app/prescriptions", "Prescriptions", "Dispense to patients"], ["/app/request-stock", "Request stock", "Ask the admin to buy stock, receive deliveries", "stock_requests"], ["/app/stock", "Pharmacy stock", "Check and update stock"], ["/app/patients", "Patients", "Look up patients"]]} />;
}
