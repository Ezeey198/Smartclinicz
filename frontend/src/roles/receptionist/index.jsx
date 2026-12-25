import ReceptionDesk from "./ReceptionDesk";
import Dashboard from "./Dashboard";
import Patients from "./Patients";
import Invoices from "./Invoices";
import Wallet from "./Wallet";
import PriceList from "./PriceList";
import Calendar from "./Calendar";
import { Appointments, CheckIn, Complaints, Directory, Exits, Queue, Referrals, Reports } from "./records";
import { AppointmentsAndCalendar, CheckInAndQueue, RegistrationAndVisits } from "./Combined";
import MyActivity from "../shared/MyActivity";
import Account from "../shared/Account";

export default {
  nav: [
    { to: "/app", label: "Dashboard", group: "OVERVIEW", icon: "LayoutDashboard", end: true },
    { to: "/app/registration", label: "Registration and visits", group: "FRONT DESK", icon: "UserPlus" },
    { to: "/app/schedule", label: "Appointments and calendar", group: "FRONT DESK", icon: "CalendarDays" },
    { to: "/app/front-desk", label: "Check-in and queue", group: "FRONT DESK", icon: "UserCheck" },
    { to: "/app/referrals", label: "Referrals", group: "FRONT DESK", icon: "Share2", module: "referral_desk" },
    { to: "/app/exits", label: "Discharge and follow-up", group: "FRONT DESK", icon: "DoorOpen", module: "exits" },
    { to: "/app/complaints", label: "Patient complaints", group: "FRONT DESK", icon: "MessageSquareWarning", module: "complaints" },
    { to: "/app/chat", label: "Chats", group: "COMMUNICATION", icon: "MessagesSquare" },
  ],
  routes: [{ path: "registration", element: <RegistrationAndVisits /> }, { path: "schedule", element: <AppointmentsAndCalendar /> }, { path: "front-desk", element: <CheckInAndQueue /> }, { path: "desk", element: <ReceptionDesk /> }, { index: true, element: <Dashboard /> }, { path: "patients", element: <Patients /> }, { path: "directory", element: <Directory /> },
    { path: "appointments", element: <Appointments /> }, { path: "calendar", element: <Calendar /> }, { path: "checkin", element: <CheckIn /> }, { path: "queue", element: <Queue /> },
    { path: "referrals", element: <Referrals /> }, { path: "exits", element: <Exits /> }, { path: "complaints", element: <Complaints /> }, { path: "reports", element: <Reports /> }, { path: "my-activity", element: <MyActivity /> },
    { path: "invoices", element: <Invoices /> }, { path: "prices", element: <PriceList /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
