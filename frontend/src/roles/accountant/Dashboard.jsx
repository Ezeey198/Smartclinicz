import StatDashboard from "../../components/StatDashboard";

export default function Dashboard() {
  return <StatDashboard intro="Billing, payments, spending and the clinic's financial position."
    stats={[["wallet_balance", "Clinic wallet", "money"], ["payments_today", "Received today", "money"], ["collected", "Collected", "money"], ["outstanding", "Still owed", "money"], ["expenses_total", "Expenses", "money"],
      ["invoices_unpaid", "Unpaid invoices"], ["payments_unverified", "Payments to verify"], ["bills_due", "Supplier bills due"], ["bank_unreconciled", "Unreconciled bank entries"], ["refunds_pending", "Refunds open"], ["payroll_drafts", "Payroll to finish"], ["budgets_over", "Budgets overspent"]]}
    links={[["/app/bills", "Patient bills", "Bills from the pharmacist", "cases"], ["/app/invoices", "Invoices", "All billing"], ["/app/payments", "Payments", "Record and verify"], ["/app/receipts", "Receipts", "Print official receipts"],
      ["/app/cashbook", "Cashbook", "Money in and out"], ["/app/expenses", "Expenses", "Record spending"], ["/app/banks", "Bank accounts", "Accounts and balances"], ["/app/reconciliation", "Bank reconciliation", "Match the statement"],
      ["/app/receivable", "Accounts receivable", "Who owes the clinic"], ["/app/payable", "Accounts payable", "Supplier bills"], ["/app/suppliers", "Suppliers", "Who we buy from"], ["/app/payroll", "Payroll", "Prepare and pay salaries"],
      ["/app/budgets", "Budgets", "Plan against spending"], ["/app/refunds", "Refunds", "Request and pay back"], ["/app/statements", "Financial statements", "Income and position"], ["/app/reports", "Financial reports", "Daily to annual"],
      ["/app/my-activity", "Financial activity", "Audit trail"]]} />;
}
