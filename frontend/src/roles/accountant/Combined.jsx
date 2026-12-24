// The accountant's sidebar items that gather related books under one name.
import TabbedPage from "../../components/TabbedPage";
import Invoices from "./Invoices";
import Prices from "./Prices";
import Expenses from "./Expenses";
import MyActivity from "../shared/MyActivity";
import { BankAccounts, Payables as Bills, Suppliers } from "./books";
import { Cashbook, Reconciliation, Reports, Statements } from "./Finance";

export const InvoicesAndPrices = () => <TabbedPage tabs={[{ key: "invoices", label: "Invoices", element: <Invoices /> }, { key: "prices", label: "Price list", element: <Prices />, module: "prices" }]} />;
export const CashbookAndBanks = () => <TabbedPage tabs={[{ key: "cashbook", label: "Cashbook", element: <Cashbook /> }, { key: "expenses", label: "Expenses", element: <Expenses />, module: "accounts" },
  { key: "banks", label: "Bank accounts", element: <BankAccounts />, module: "bank_accounts" }, { key: "reconciliation", label: "Bank reconciliation", element: <Reconciliation />, module: "bank_entries" }]} />;
export const PayableAndSuppliers = () => <TabbedPage tabs={[{ key: "bills", label: "Supplier bills", element: <Bills />, module: "supplier_bills" }, { key: "suppliers", label: "Suppliers", element: <Suppliers />, module: "suppliers" }]} />;
export const StatementsAndReports = () => <TabbedPage tabs={[{ key: "statements", label: "Financial statements", element: <Statements /> }, { key: "reports", label: "Financial reports", element: <Reports /> },
  { key: "activity", label: "Financial activity", element: <MyActivity />, module: "my_activity" }]} />;
