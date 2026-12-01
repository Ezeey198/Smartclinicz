import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Your sales today, your pending requests and what is running low."
    stats={[["sales_today", "My sales today"], ["revenue_today", "Sold today (UGX)", "money"], ["items_today", "Items sold"], ["pending_rx", "Prescriptions waiting"], ["pending_returns", "Return requests waiting"],
      ["low_stock", "Products running low"], ["out_of_stock", "Products out of stock"], ["expiring_soon", "Expiring in 90 days"], ["stock_count_open", "Stock count in progress"]]}
    list="low_list" listKind="stock" listTitle="Running low"
    links={[["/app/sell", "Sell", "Open the counter"], ["/app/sales", "My sales", "Your receipts"], ["/app/prescriptions", "Prescriptions", "Record and refer"], ["/app/returns", "Return requests", "Customer returns"],
      ["/app/registers", "Report & registers", "Incidents, low stock, handover"], ["/app/finance", "My day", "Close your day"]]} />;
}
