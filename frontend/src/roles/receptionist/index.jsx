import ReceptionDesk from "./ReceptionDesk";
import Dashboard from "./Dashboard";
import Patients from "./Patients";
import Invoices from "./Invoices";
import Wallet from "./Wallet";
import PriceList from "./PriceList";
import Calendar from "./Calendar";
import { Appointments, CheckIn, Complaints, Directory, Exits, Queue, Referrals, Reports } from "./records";
import MyActivity from "../shared/MyActivity";
import Account from "../shared/Account";

export default {
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/patients", label: "Patient registration", icon: "UserPlus" },
    { to: "/app/directory", label: "Patient directory", icon: "Users" },
    { to: "/app/appointments", label: "Appointments", icon: "CalendarDays" },
    { to: "/app/calendar", label: "Appointment calendar", icon: "Calendar" },
    { to: "/app/checkin", label: "Patient check-in", icon: "UserCheck" },
    { to: "/app/queue", label: "Queue management", icon: "ListOrdered", module: "queue" },
    { to: "/app/desk", label: "Visit management", icon: "ClipboardPlus", module: "cases" },
    { to: "/app/referrals", label: "Referrals", icon: "Share2", module: "referral_desk" },
    { to: "/app/exits", label: "Discharge and follow-up", icon: "DoorOpen", module: "exits" },
    { to: "/app/complaints", label: "Patient complaints", icon: "MessageSquareWarning", module: "complaints" },
    { to: "/app/reports", label: "Reception reports", icon: "FileBarChart", module: "reports_ops" },
    { to: "/app/my-activity", label: "My activity", icon: "History", module: "my_activity" },
    { to: "/app/account", label: "My account", icon: "CircleUser" },
  ],
  routes: [{ path: "desk", element: <ReceptionDesk /> }, { index: true, element: <Dashboard /> }, { path: "patients", element: <Patients /> }, { path: "directory", element: <Directory /> },
    { path: "appointments", element: <Appointments /> }, { path: "calendar", element: <Calendar /> }, { path: "checkin", element: <CheckIn /> }, { path: "queue", element: <Queue /> },
    { path: "referrals", element: <Referrals /> }, { path: "exits", element: <Exits /> }, { path: "complaints", element: <Complaints /> }, { path: "reports", element: <Reports /> }, { path: "my-activity", element: <MyActivity /> },
    { path: "invoices", element: <Invoices /> }, { path: "prices", element: <PriceList /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
