import Attendance from "./Attendance";
import Dashboard from "./Dashboard";
import Staff from "./Staff";
import ClinicSettings from "./ClinicSettings";
import QrPage from "../shared/QrPage";
import ClinicalRecords from "../doctor/ClinicalRecords";
import Stock from "./Stock";
import Billing from "./Billing";
import Expenses from "./Expenses";
import Reports from "./Reports";
import Leave from "./Leave";
import PatientFiles from "./PatientFiles";
import Wallet from "./Wallet";
import PublicPage from "./PublicPage";
import Cases from "./Cases";
import Subscription from "./Subscription";
import ClinicStamp from "./Stamp";
import Activity from "./Activity";
import Prices from "./Prices";
import Payroll from "./Payroll";
import Approvals from "./Approvals";
import { AllReports, BillingAndFinance, ClinicalAndFiles } from "./Combined";
import Account from "../shared/Account";

// The clinic admin runs and oversees the clinic. The work of the doctors, nurses, lab technicians, pharmacists, receptionists and accountants is not done from here: everything they do
// is gathered in the Audit trail. (Leave and Salaries are opened from the Staff page.)
export default {
  nav: [
    { to: "/app", label: "Dashboard", group: "OVERVIEW", icon: "LayoutDashboard", end: true },
    { to: "/app/cases", label: "Case tracking", group: "PATIENT CARE", icon: "Route", module: "cases" },
    { to: "/app/clinical", label: "Clinical records and files", group: "PATIENT CARE", icon: "NotebookPen", module: "clinical" },
    { to: "/app/billing", label: "Billing and financial reports", group: "FINANCE AND STOCK", icon: "Receipt", module: "billing" },
    { to: "/app/stock", label: "Stock", group: "FINANCE AND STOCK", icon: "Boxes", module: "inventory" },
    { to: "/app/expenses", label: "Expenses", group: "FINANCE AND STOCK", icon: "Banknote", module: "accounts" },
    { to: "/app/prices", label: "Price list", group: "FINANCE AND STOCK", icon: "Tags", module: "prices" },
    { to: "/app/approvals", label: "Approvals", group: "GOVERNANCE", icon: "BadgeCheck", module: "refunds" },
    { to: "/app/activity", label: "Audit trail", group: "GOVERNANCE", icon: "ScrollText", badge: "alerts" },
    { to: "/app/public", label: "Public page", group: "CLINIC", icon: "Globe" },
    { to: "/app/qr", label: "QR code", group: "CLINIC", icon: "QrCode" },
    { to: "/app/stamp", label: "Clinic stamp", group: "CLINIC", icon: "Stamp" },
    { to: "/app/subscription", label: "Subscription", group: "CLINIC", icon: "BadgeCheck" },
    { to: "/app/staff", label: "Staff", group: "CLINIC", icon: "UserCog" },
    { to: "/app/attendance", label: "Attendance", group: "CLINIC", icon: "Clock3" },
    { to: "/app/settings", label: "Clinic settings", group: "CLINIC", icon: "Settings" },
    { to: "/app/wallet", label: "Wallet", group: "FINANCE AND STOCK", icon: "Wallet" },
    { to: "/app/chat", label: "Chats", group: "COMMUNICATION", icon: "MessagesSquare" },
    { to: "/app/reports", label: "Reports", group: "OVERVIEW", icon: "FileBarChart" },
  ],
  routes: [
    { index: true, element: <Dashboard /> }, { path: "cases", element: <Cases /> }, { path: "clinical", element: <ClinicalAndFiles /> }, { path: "reports", element: <AllReports /> }, { path: "stock", element: <Stock /> },
    { path: "billing", element: <BillingAndFinance /> }, { path: "expenses", element: <Expenses /> }, { path: "prices", element: <Prices /> }, { path: "files", element: <PatientFiles /> }, { path: "activity", element: <Activity /> }, { path: "approvals", element: <Approvals /> },
    { path: "public", element: <PublicPage /> }, { path: "qr", element: <QrPage /> }, { path: "stamp", element: <ClinicStamp /> }, { path: "subscription", element: <Subscription /> }, { path: "staff", element: <Staff /> },
    { path: "attendance", element: <Attendance /> }, { path: "settings", element: <ClinicSettings /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> },
    { path: "leave", element: <Leave /> }, { path: "payroll", element: <Payroll /> },          // opened from the Staff page
  ],
};
