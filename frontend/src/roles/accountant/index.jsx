import Bills from "./Bills";
import Dashboard from "./Dashboard";
import Invoices from "./Invoices";
import Expenses from "./Expenses";
import Prices from "./Prices";
import Wallet from "./Wallet";
import { BankAccounts, Payables, Payments, PayrollSheets, Receipts, Receivables, Refunds, Suppliers } from "./books";
import { Budgets, Cashbook, Reconciliation, Reports, Statements } from "./Finance";
import MyActivity from "../shared/MyActivity";
import Account from "../shared/Account";

export default {
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/bills", label: "Patient bills", icon: "ReceiptText", module: "cases" },
    { to: "/app/invoices", label: "Invoices", icon: "Receipt" },
    { to: "/app/payments", label: "Payments", icon: "CreditCard" },
    { to: "/app/receipts", label: "Receipts", icon: "FileCheck" },
    { to: "/app/expenses", label: "Expenses", icon: "Banknote" },
    { to: "/app/cashbook", label: "Cashbook", icon: "BookOpen" },
    { to: "/app/banks", label: "Bank accounts", icon: "Landmark", module: "bank_accounts" },
    { to: "/app/reconciliation", label: "Bank reconciliation", icon: "Scale", module: "bank_entries" },
    { to: "/app/receivable", label: "Accounts receivable", icon: "HandCoins" },
    { to: "/app/payable", label: "Accounts payable", icon: "FileMinus", module: "supplier_bills" },
    { to: "/app/suppliers", label: "Suppliers", icon: "Truck", module: "suppliers" },
    { to: "/app/payroll", label: "Payroll", icon: "Users", module: "payroll_sheets" },
    { to: "/app/budgets", label: "Budgets", icon: "PiggyBank", module: "budgets" },
    { to: "/app/refunds", label: "Refunds", icon: "Undo2", module: "refunds" },
    { to: "/app/prices", label: "Price list", icon: "Tags" },
    { to: "/app/statements", label: "Financial statements", icon: "Landmark" },
    { to: "/app/reports", label: "Financial reports", icon: "TrendingUp" },
    { to: "/app/my-activity", label: "Financial activity", icon: "History", module: "my_activity" },
    { to: "/app/wallet", label: "My wallet", icon: "Wallet" },
    { to: "/app/account", label: "My account", icon: "CircleUser" },
  ],
  routes: [{ path: "bills", element: <Bills /> }, { index: true, element: <Dashboard /> }, { path: "invoices", element: <Invoices /> }, { path: "payments", element: <Payments /> }, { path: "receipts", element: <Receipts /> },
    { path: "expenses", element: <Expenses /> }, { path: "cashbook", element: <Cashbook /> }, { path: "banks", element: <BankAccounts /> }, { path: "reconciliation", element: <Reconciliation /> },
    { path: "receivable", element: <Receivables /> }, { path: "payable", element: <Payables /> }, { path: "suppliers", element: <Suppliers /> }, { path: "payroll", element: <PayrollSheets /> },
    { path: "budgets", element: <Budgets /> }, { path: "refunds", element: <Refunds /> }, { path: "prices", element: <Prices /> }, { path: "statements", element: <Statements /> }, { path: "reports", element: <Reports /> },
    { path: "my-activity", element: <MyActivity /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
