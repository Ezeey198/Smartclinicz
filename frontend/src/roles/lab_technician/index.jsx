import LabStock from "./LabStock";
import Dashboard from "./Dashboard";
import LabQueue from "./LabQueue";
import LabQuality from "./LabQuality";
import LabReports from "./LabReports";
import Patients from "./Patients";
import Wallet from "./Wallet";
import Account from "../shared/Account";

export default {
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/queue", label: "Lab queue", icon: "FlaskConical" },
    { to: "/app/lab-quality", label: "Quality & equipment", icon: "ShieldCheck", module: "labwork" },
    { to: "/app/lab-reports", label: "Lab reports", icon: "ClipboardList", module: "labwork" },
    { to: "/app/stock", label: "Reagents & supplies", icon: "Boxes", module: "inventory" },
    { to: "/app/patients", label: "Patients", icon: "Users", module: "patients" },
    { to: "/app/account", label: "My account", icon: "CircleUser" },
  ],
  routes: [{ path: "stock", element: <LabStock /> }, { index: true, element: <Dashboard /> }, { path: "queue", element: <LabQueue /> }, { path: "lab-quality", element: <LabQuality /> }, { path: "lab-reports", element: <LabReports /> }, { path: "patients", element: <Patients /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
