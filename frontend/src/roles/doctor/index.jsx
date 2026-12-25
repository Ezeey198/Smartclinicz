import Dashboard from "./Dashboard";
import Appointments from "./Appointments";
import Consultations from "./Consultations";
import LabRequests from "./LabRequests";
import Prescriptions from "./Prescriptions";
import ImagingRequests from "./ImagingRequests";
import PatientFiles from "./PatientFiles";
import Wallet from "./Wallet";
import PatientDesk from "./PatientDesk";
import LabResultsReady from "./LabResultsReady";
import ClinicalRecords from "./ClinicalRecords";
import ClinicalReport from "./ClinicalReport";
import Account from "../shared/Account";

export default {
  nav: [
    { to: "/app", label: "Dashboard", group: "OVERVIEW", icon: "LayoutDashboard", end: true },
    { to: "/app/desk", label: "Patient desk", group: "PATIENT CARE", icon: "ClipboardPlus", module: "cases" },
    { to: "/app/appointments", label: "Appointments", group: "PATIENT CARE", icon: "CalendarDays" },
    { to: "/app/lab-queue", label: "Lab queues", group: "PATIENT CARE", icon: "FlaskConical", module: "labwork" },
    { to: "/app/chat", label: "Chats", group: "COMMUNICATION", icon: "MessagesSquare" },
  ],
  routes: [
    { index: true, element: <Dashboard /> }, { path: "desk", element: <PatientDesk /> }, { path: "clinical", element: <ClinicalRecords /> }, { path: "clinical-report", element: <ClinicalReport /> }, { path: "appointments", element: <Appointments /> }, { path: "consultations", element: <Consultations /> },
    { path: "lab", element: <LabRequests /> }, { path: "lab-queue", element: <LabResultsReady /> }, { path: "prescriptions", element: <Prescriptions /> }, { path: "imaging", element: <ImagingRequests /> },
    { path: "files", element: <PatientFiles /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> },
  ],
};
