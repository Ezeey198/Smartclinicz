import Attendance from "./Attendance";
import Sales from "../pharmacist/Sales";
import Purchases from "../pharmacist/Purchases";
import Returns from "../pharmacist/Returns";
import PharmReports from "../pharmacist/PharmReports";
import Dashboard from "./Dashboard";
import Staff from "./Staff";
import ClinicSettings from "./ClinicSettings";
import Patients from "./Patients";
import Appointments from "./Appointments";
import Consultations from "./Consultations";
import Laboratory from "./Laboratory";
import QrPage from "../shared/QrPage";
import LabQuality from "../lab_technician/LabQuality";
import LabReports from "../lab_technician/LabReports";
import ClinicalRecords from "../doctor/ClinicalRecords";
import ClinicalReport from "../doctor/ClinicalReport";
import Pharmacy from "./Pharmacy";
import Stock from "./Stock";
import Imaging from "./Imaging";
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
import Account from "../shared/Account";

// The clinic admin sees every module available to the clinic's class and can change anything in it.
export default {
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/cases", label: "Case tracking", icon: "Route", module: "cases" },
    { to: "/app/patients", label: "Patients", icon: "Users", module: "patients" },
    { to: "/app/appointments", label: "Appointments", icon: "CalendarDays", module: "appointments" },
    { to: "/app/consultations", label: "Consultations", icon: "Stethoscope", module: "visits" },
    { to: "/app/clinical", label: "Clinical records", icon: "NotebookPen", module: "clinical" },
    { to: "/app/clinical-report", label: "Clinical report", icon: "FileBarChart", module: "clinical" },
    { to: "/app/lab", label: "Laboratory", icon: "FlaskConical", module: "lab" },
    { to: "/app/lab-quality", label: "Lab quality & equipment", icon: "ShieldCheck", module: "labwork" },
    { to: "/app/lab-reports", label: "Lab reports", icon: "ClipboardList", module: "labwork" },
    { to: "/app/pharmacy", label: "Pharmacy", icon: "Pill", module: "pharmacy" },
    { to: "/app/stock", label: "Stock", icon: "Boxes", module: "inventory" },
    { to: "/app/sales", label: "Walk-in sales", icon: "ShoppingCart", module: "inventory" },
    { to: "/app/purchases", label: "Purchases and suppliers", icon: "Truck", module: "inventory" },
    { to: "/app/returns", label: "Returns and refunds", icon: "RotateCcw", module: "inventory" },
    { to: "/app/pharmacy-reports", label: "Pharmacy reports", icon: "ClipboardList", module: "inventory" },
    { to: "/app/imaging", label: "Imaging", icon: "ScanLine", module: "imaging" },
    { to: "/app/billing", label: "Billing", icon: "Receipt", module: "billing" },
    { to: "/app/expenses", label: "Expenses", icon: "Banknote", module: "accounts" },
    { to: "/app/reports", label: "Reports", icon: "TrendingUp", module: "accounts" },
    { to: "/app/leave", label: "Leave", icon: "CalendarOff", module: "hr" },
    { to: "/app/payroll", label: "Salaries", icon: "HandCoins", module: "payroll" },
    { to: "/app/prices", label: "Price list", icon: "Tags", module: "prices" },
    { to: "/app/files", label: "Patient files", icon: "FolderOpen" },
    { to: "/app/activity", label: "Alerts", icon: "Bell", badge: "alerts" },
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
  routes: [{ path: "attendance", element: <Attendance /> }, { path: "sales", element: <Sales /> }, { path: "purchases", element: <Purchases /> }, { path: "returns", element: <Returns /> }, { path: "pharmacy-reports", element: <PharmReports /> }, 
    { index: true, element: <Dashboard /> }, { path: "cases", element: <Cases /> }, { path: "patients", element: <Patients /> }, { path: "appointments", element: <Appointments /> },
    { path: "consultations", element: <Consultations /> }, { path: "lab", element: <Laboratory /> }, { path: "lab-quality", element: <LabQuality /> }, { path: "lab-reports", element: <LabReports /> }, { path: "clinical", element: <ClinicalRecords /> }, { path: "clinical-report", element: <ClinicalReport /> }, { path: "pharmacy", element: <Pharmacy /> },
    { path: "stock", element: <Stock /> }, { path: "imaging", element: <Imaging /> }, { path: "billing", element: <Billing /> },
    { path: "expenses", element: <Expenses /> }, { path: "reports", element: <Reports /> }, { path: "leave", element: <Leave /> }, { path: "payroll", element: <Payroll /> }, { path: "prices", element: <Prices /> },
    { path: "activity", element: <Activity /> }, { path: "subscription", element: <Subscription /> }, { path: "stamp", element: <ClinicStamp /> }, { path: "qr", element: <QrPage /> }, { path: "public", element: <PublicPage /> },
    { path: "files", element: <PatientFiles /> }, { path: "staff", element: <Staff /> }, { path: "settings", element: <ClinicSettings /> },
    { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> },
  ],
};
