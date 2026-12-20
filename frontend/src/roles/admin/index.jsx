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
import Account from "../shared/Account";

// The clinic admin runs and oversees the clinic. The work of the doctors, nurses, lab technicians, pharmacists, receptionists and accountants is not done from here: everything they do
// is gathered in the Audit trail. (Leave and Salaries are opened from the Staff page.)
export default {
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/cases", label: "Case tracking", icon: "Route", module: "cases" },
    { to: "/app/clinical", label: "Clinical records", icon: "NotebookPen", module: "clinical" },
    { to: "/app/reports", label: "Reports", icon: "TrendingUp", module: "accounts" },
    { to: "/app/stock", label: "Stock (view only)", icon: "Boxes", module: "inventory" },
    { to: "/app/billing", label: "Billing", icon: "Receipt", module: "billing" },
    { to: "/app/expenses", label: "Expenses", icon: "Banknote", module: "accounts" },
    { to: "/app/prices", label: "Price list", icon: "Tags", module: "prices" },
    { to: "/app/files", label: "Patient files", icon: "FolderOpen" },
    { to: "/app/approvals", label: "Approvals", icon: "BadgeCheck", module: "refunds" },
    { to: "/app/activity", label: "Audit trail", icon: "ScrollText", badge: "alerts" },
    { to: "/app/public", label: "Public page", icon: "Globe" },
    { to: "/app/qr", label: "QR code", icon: "QrCode" },
    { to: "/app/stamp", label: "Clinic stamp", icon: "Stamp" },
    { to: "/app/subscription", label: "Subscription", icon: "BadgeCheck" },
    { to: "/app/staff", label: "Staff", icon: "UserCog" },
    { to: "/app/attendance", label: "Attendance", icon: "Clock3" },
    { to: "/app/settings", label: "Clinic settings", icon: "Settings" },
    { to: "/app/wallet", label: "My wallet", icon: "Wallet" },
    { to: "/app/account", label: "My account", icon: "CircleUser" },
  ],
  routes: [
    { index: true, element: <Dashboard /> }, { path: "cases", element: <Cases /> }, { path: "clinical", element: <ClinicalRecords /> }, { path: "reports", element: <Reports /> }, { path: "stock", element: <Stock /> },
    { path: "billing", element: <Billing /> }, { path: "expenses", element: <Expenses /> }, { path: "prices", element: <Prices /> }, { path: "files", element: <PatientFiles /> }, { path: "activity", element: <Activity /> }, { path: "approvals", element: <Approvals /> },
    { path: "public", element: <PublicPage /> }, { path: "qr", element: <QrPage /> }, { path: "stamp", element: <ClinicStamp /> }, { path: "subscription", element: <Subscription /> }, { path: "staff", element: <Staff /> },
    { path: "attendance", element: <Attendance /> }, { path: "settings", element: <ClinicSettings /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> },
    { path: "leave", element: <Leave /> }, { path: "payroll", element: <Payroll /> },          // opened from the Staff page
  ],
};
