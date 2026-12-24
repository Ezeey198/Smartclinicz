import TabbedPage from "../../components/TabbedPage";
import MyPatients from "./MyPatients";
import Cases from "./Cases";
import Triage from "./Triage";
import { Assessments, Procedures, Specimens } from "./records";

export const MyPatientsAndCases = () => <TabbedPage tabs={[{ key: "mine", label: "My patients", element: <MyPatients />, module: "cases" }, { key: "cases", label: "Patient cases", element: <Cases />, module: "cases" }]} />;
export const TriageAndAssessment = () => <TabbedPage tabs={[{ key: "triage", label: "Triage and vitals", element: <Triage /> }, { key: "assessment", label: "Nursing assessment", element: <Assessments />, module: "nursing_assess" }]} />;
export const ProceduresAndSpecimens = () => <TabbedPage tabs={[{ key: "procedures", label: "Procedures", element: <Procedures />, module: "procedures" }, { key: "specimens", label: "Specimen collection", element: <Specimens />, module: "specimens_nurse" }]} />;
