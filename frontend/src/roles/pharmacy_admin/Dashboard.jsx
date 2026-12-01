import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Sales, stock, approvals and money for the whole pharmacy."
    stats={[["revenue_today", "Sold today (UGX)", "money"], ["sales_today", "Sales today"], ["revenue_month", "Sold this month (UGX)", "money"], ["wallet_balance", "Wallet balance", "money"],
      ["pending_rx", "Prescriptions to verify"], ["pending_returns", "Returns to approve"], ["open_orders", "Open purchase orders"], ["customer_debts", "Customer debts (UGX)", "money"],
      ["low_stock", "Products running low"], ["out_of_stock", "Products out of stock"], ["expiring_soon", "Expiring in 90 days"], ["expired_batches", "Expired batches"], ["held_batches", "Quarantined or recalled"],
      ["open_incidents", "Open incidents and complaints"], ["stock_value", "Stock value at cost", "money"], ["products", "Products"], ["staff", "Staff"], ["alerts", "New alerts"]]}
    list="low_list" listKind="stock" listTitle="Running low"
    links={[["/app/sell", "Sell", "Open the counter"], ["/app/prescriptions", "Prescriptions", "Verify prescriptions"], ["/app/returns", "Returns & refunds", "Approve returns"], ["/app/purchases", "Purchases", "Orders and deliveries"],
      ["/app/stock-control", "Stock control", "Quarantine, recall, disposal"], ["/app/stock-count", "Stock count", "Physical count"], ["/app/records", "Records", "Every register and report"], ["/app/finance", "Finance", "Takings, debts, suppliers"],
      ["/app/registers", "Registers", "Safety and operations"], ["/app/staff", "Staff", "Sellers and permissions"]]} />;
}
