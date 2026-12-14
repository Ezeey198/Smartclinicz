import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Where every laboratory request is in its journey, critical results waiting for the doctor, and what needs attention in the laboratory."
    stats={[["lab_new", "New requests"], ["lab_to_collect", "Specimens to collect"], ["lab_to_receive", "Specimens to receive"], ["lab_processing", "Being tested"], ["lab_to_verify", "Results to verify"], ["lab_to_release", "Verified, to release"],
      ["critical_open", "Critical results not acknowledged"], ["cases_lab", "Case patients waiting"], ["lab_open", "Tests waiting"], ["lab_completed", "Results released"], ["equipment_due", "Equipment due for service"], ["qc_failed_week", "Failed QC checks this week"],
      ["lab_incidents_open", "Open incidents"], ["low_stock", "Reagents running low"], ["patients", "Patients"]]}
    list="low_list" listKind="stock" listTitle="Reagents and supplies running low"
    links={[["/app/queue", "Lab queue", "Accept, collect, test, verify, release"], ["/app/lab-quality", "Quality & equipment", "QC, servicing, incidents", "labwork"], ["/app/lab-reports", "Lab reports", "Daily report and specimens", "labwork"],
      ["/app/stock", "Reagents & supplies", "Stock, batches and expiry", "inventory"], ["/app/patients", "Patients", "Look up patient details", "patients"]]} />;
}
