// Admin pages that gather related work under one sidebar item.
import TabbedPage from "../../components/TabbedPage";
import ClinicalRecords from "../doctor/ClinicalRecords";
import ClinicalReport from "../doctor/ClinicalReport";
import PatientFiles from "./PatientFiles";
import Billing from "./Billing";
import LabReports from "../lab_technician/LabReports";
import PharmReports from "../pharmacist/PharmReports";
import NursingReports from "../nurse/Reports";
import { Reports as ReceptionReports } from "../receptionist/records";
import { Reports as FinancialReports, Statements } from "../accountant/Finance";

export const ClinicalAndFiles = () => <TabbedPage tabs={[{ key: "records", label: "Clinical records", element: <ClinicalRecords />, module: "clinical" }, { key: "files", label: "Patient files", element: <PatientFiles /> }]} />;

export const BillingAndFinance = () => <TabbedPage tabs={[{ key: "billing", label: "Billing", element: <Billing />, module: "billing" }, { key: "reports", label: "Financial reports", element: <FinancialReports />, module: "accounts" },
  { key: "statements", label: "Financial statements", element: <Statements />, module: "accounts" }]} />;

// Every department's report in one place.
export const AllReports = () => <TabbedPage tabs={[{ key: "clinical", label: "Clinical", element: <ClinicalReport />, module: "clinical" }, { key: "nursing", label: "Nursing", element: <NursingReports />, module: "reports_ops" },
  { key: "reception", label: "Reception", element: <ReceptionReports />, module: "reports_ops" }, { key: "lab", label: "Laboratory", element: <LabReports />, module: "labwork" }, { key: "pharmacy", label: "Pharmacy", element: <PharmReports />, module: "inventory" }]} />;
