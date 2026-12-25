import Bills from "./Bills";
import Dashboard from "./Dashboard";
import Invoices from "./Invoices";
import Expenses from "./Expenses";
import Prices from "./Prices";
import Wallet from "./Wallet";
import { BankAccounts, Payables, Payments, PayrollSheets, Receipts, Receivables, Refunds, Suppliers } from "./books";
import { Budgets, Cashbook, Reconciliation, Reports, Statements } from "./Finance";
import { CashbookAndBanks, InvoicesAndPrices, PayableAndSuppliers, StatementsAndReports } from "./Combined";
import MyActivity from "../shared/MyActivity";
import Account from "../shared/Account";

export default {
  nav: [
    { to: "/app", label: "Dashboard", group: "OVERVIEW", icon: "LayoutDashboard", end: true },
    { to: "/app/bills", label: "Patient bills", group: "BILLING", icon: "ReceiptText", module: "cases" },
    { to: "/app/invoices", label: "Invoices", group: "BILLING", icon: "Receipt" },
    { to: "/app/payments", label: "Payments", group: "BILLING", icon: "CreditCard" },
    { to: "/app/receipts", label: "Receipts", group: "BILLING", icon: "FileCheck" },
    { to: "/app/cashbook", label: "Cashbook", group: "BOOKS", icon: "BookOpen" },
    { to: "/app/receivable", label: "Accounts receivable", group: "BOOKS", icon: "HandCoins" },
    { to: "/app/payable", label: "Accounts payable", group: "BOOKS", icon: "FileMinus", module: "supplier_bills" },
    { to: "/app/payroll", label: "Payroll", group: "BOOKS", icon: "Users", module: "payroll_sheets" },
    { to: "/app/budgets", label: "Budgets", group: "BOOKS", icon: "PiggyBank", module: "budgets" },
    { to: "/app/refunds", label: "Refunds", group: "BOOKS", icon: "Undo2", module: "refunds" },
    { to: "/app/statements", label: "Financial statements", group: "REPORTING", icon: "TrendingUp" },
    { to: "/app/wallet", label: "Wallet", group: "REPORTING", icon: "Wallet" },
    { to: "/app/chat", label: "Chats", group: "COMMUNICATION", icon: "MessagesSquare" },
  ],
  routes: [{ path: "bills", element: <Bills /> }, { index: true, element: <Dashboard /> }, { path: "invoices", element: <InvoicesAndPrices /> }, { path: "invoices-only", element: <Invoices /> }, { path: "payments", element: <Payments /> }, { path: "receipts", element: <Receipts /> },
    { path: "expenses", element: <Expenses /> }, { path: "cashbook", element: <CashbookAndBanks /> }, { path: "cashbook-only", element: <Cashbook /> }, { path: "banks", element: <BankAccounts /> }, { path: "reconciliation", element: <Reconciliation /> },
    { path: "receivable", element: <Receivables /> }, { path: "payable", element: <PayableAndSuppliers /> }, { path: "payable-only", element: <Payables /> }, { path: "suppliers", element: <Suppliers /> }, { path: "payroll", element: <PayrollSheets /> },
    { path: "budgets", element: <Budgets /> }, { path: "refunds", element: <Refunds /> }, { path: "prices", element: <Prices /> }, { path: "statements", element: <StatementsAndReports /> }, { path: "statements-only", element: <Statements /> }, { path: "reports", element: <Reports /> },
    { path: "my-activity", element: <MyActivity /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
