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
    { to: "/app", label: "Dashboard", group: "OVERVIEW", icon: "LayoutDashboard", end: true },
    { to: "/app/doctor-queue", label: "Doctor queue", group: "LABORATORY", icon: "FlaskConical", module: "labwork" },
    { to: "/app/lab-quality", label: "Quality and equipment", group: "LABORATORY", icon: "ShieldCheck", module: "labwork" },
    { to: "/app/stock", label: "Reagents and supplies", group: "LABORATORY", icon: "Boxes", module: "inventory" },
    { to: "/app/chat", label: "Chats", group: "COMMUNICATION", icon: "MessagesSquare" },
  ],
  routes: [{ path: "stock", element: <LabStock /> }, { index: true, element: <Dashboard /> }, { path: "queue", element: <LabQueue /> }, { path: "doctor-queue", element: <LabQueue doctorOnly /> }, { path: "lab-quality", element: <LabQuality /> }, { path: "lab-reports", element: <LabReports /> }, { path: "patients", element: <Patients /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
