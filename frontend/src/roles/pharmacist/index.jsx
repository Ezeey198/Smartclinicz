import Dashboard from "./Dashboard";
import Prescriptions from "./Prescriptions";
import Stock from "./Stock";
import Patients from "./Patients";
import Wallet from "./Wallet";
import PharmacyDesk from "./PharmacyDesk";
import Payments from "./Payments";
import Account from "../shared/Account";
import Sales from "./Sales";
import Purchases from "./Purchases";
import Returns from "./Returns";
import PharmReports from "./PharmReports";
import RequestStock from "./RequestStock";

export default {
  nav: [
    { to: "/app", label: "Dashboard", group: "OVERVIEW", icon: "LayoutDashboard", end: true },
    { to: "/app/desk", label: "Pharmacy desk", group: "PHARMACY", icon: "ReceiptText", module: "cases" },
    { to: "/app/sales", label: "Walk-in sales", group: "PHARMACY", icon: "ShoppingCart", module: "inventory" },
    { to: "/app/request-stock", label: "Request stock", group: "PHARMACY", icon: "Truck", module: "stock_requests" },
    { to: "/app/returns", label: "Returns and expired", group: "PHARMACY", icon: "RotateCcw", module: "inventory" },
    { to: "/app/chat", label: "Chats", group: "COMMUNICATION", icon: "MessagesSquare" },
  ],
  routes: [{ index: true, element: <Dashboard /> }, { path: "request-stock", element: <RequestStock /> }, { path: "sales", element: <Sales /> }, { path: "purchases", element: <Purchases /> }, { path: "returns", element: <Returns /> }, { path: "pharmacy-reports", element: <PharmReports /> }, { path: "desk", element: <PharmacyDesk /> }, { path: "prescriptions", element: <Prescriptions /> }, { path: "payments", element: <Payments /> }, { path: "stock", element: <Stock /> },
    { path: "patients", element: <Patients /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
