import MyPatients from "./MyPatients";
import Dashboard from "./Dashboard";
import Triage from "./Triage";
import Appointments from "./Appointments";
import Patients from "./Patients";
import Medications from "./Medications";
import LabResults from "./LabResults";
import PatientFiles from "./PatientFiles";
import Wallet from "./Wallet";
import Cases from "./Cases";
import Reports from "./Reports";
import { MyPatientsAndCases, ProceduresAndSpecimens, TriageAndAssessment } from "./Combined";
import { Assessments, Injections, MedAdmin, Monitoring, Procedures, Queue, Referrals, Specimens, WoundCare } from "./records";
import MyActivity from "../shared/MyActivity";
import Account from "../shared/Account";

export default {
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/queue", label: "Patient queue", icon: "ListOrdered", module: "queue" },
    { to: "/app/my-cases", label: "My patients and cases", icon: "BedDouble", module: "cases" },
    { to: "/app/triage-assessment", label: "Triage, vitals and assessment", icon: "HeartPulse" },
    { to: "/app/med-admin", label: "Medication administration", icon: "Pill", module: "med_admin" },
    { to: "/app/injections", label: "Injections", icon: "Syringe", module: "injections" },
    { to: "/app/wounds", label: "Wound care", icon: "Bandage", module: "wound_care" },
    { to: "/app/monitoring", label: "Monitoring and follow-up", icon: "Activity", module: "nursing_notes" },
    { to: "/app/referrals", label: "Referrals", icon: "Share2", module: "referral_desk" },
    { to: "/app/procedures-specimens", label: "Procedures", icon: "ClipboardCheck", module: "procedures" },
    { to: "/app/chat", label: "Chats", icon: "MessagesSquare" },
  ],
  routes: [{ path: "my-cases", element: <MyPatientsAndCases /> }, { path: "triage-assessment", element: <TriageAndAssessment /> }, { path: "procedures-specimens", element: <ProceduresAndSpecimens /> }, { path: "mine", element: <MyPatients /> },
    { index: true, element: <Dashboard /> }, { path: "queue", element: <Queue /> }, { path: "cases", element: <Cases /> }, { path: "triage", element: <Triage /> }, { path: "appointments", element: <Appointments /> },
    { path: "patients", element: <Patients /> }, { path: "medications", element: <Medications /> }, { path: "lab", element: <LabResults /> },
    { path: "assessments", element: <Assessments /> }, { path: "med-admin", element: <MedAdmin /> }, { path: "injections", element: <Injections /> }, { path: "wounds", element: <WoundCare /> },
    { path: "procedures", element: <Procedures /> }, { path: "specimens", element: <Specimens /> }, { path: "monitoring", element: <Monitoring /> }, { path: "referrals", element: <Referrals /> },
    { path: "reports", element: <Reports /> }, { path: "my-activity", element: <MyActivity /> },
    { path: "files", element: <PatientFiles /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> },
  ],
};
