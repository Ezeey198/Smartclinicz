// The nurse's record pages. Each one is the shared table-and-form page set up for one kind of nursing record.
import DataPage from "../../components/DataPage";
import QueuePage from "../../components/QueuePage";
import { DOCS } from "../../config/documents";
import { assessColumns, assessFields, injectionColumns, injectionFields, MED_STATUS, medColumns, medFields, noteColumns, noteFields, procedureColumns, procedureFields,
  referralColumns, referralFields, REF_STATUS, specimenColumns, specimenFields, SPECIMEN_STATUS, woundColumns, woundFields } from "../../config/opsSchemas";

export const Queue = () => <QueuePage nurse />;

export const Assessments = () => (
  <DataPage module="nursing_assess" title="Nursing assessment" single="assessment" createLabel="New assessment" empty="No nursing assessments yet."
    sub="Document each patient's complaints, condition, nursing diagnosis and care plan." columns={assessColumns} fields={assessFields} exportName="nursing-assessments" />
);

export const MedAdmin = () => (
  <DataPage module="med_admin" title="Medication administration" single="medication record" createLabel="Record medicine given" empty="No medicines recorded yet."
    sub="Record every prescribed medicine you give (or withhold). A medicine matching the patient's allergies is blocked." columns={medColumns} fields={medFields} statuses={MED_STATUS}
    defaults={{ status: "given", route: "Oral" }} exportName="medication-administration" />
);

export const Injections = () => (
  <DataPage module="injections" title="Injections and vaccinations" single="injection record" createLabel="Record injection" empty="No injections or vaccinations recorded yet."
    sub="Injections and vaccinations with batch numbers, sites and the date the next dose is due." columns={injectionColumns} fields={injectionFields} defaults={{ kind: "injection", status: "given" }}
    tabs={[{ key: "all", label: "All", filter: () => true }, { key: "inj", label: "Injections", filter: (r) => r.kind === "injection" }, { key: "vac", label: "Vaccinations", filter: (r) => r.kind === "vaccination" },
      { key: "due", label: "Next dose due", filter: (r) => !!r.next_due }]} exportName="injections-vaccinations" />
);

export const WoundCare = () => (
  <DataPage module="wound_care" title="Wound care" single="wound care record" createLabel="Record wound care" empty="No wound care recorded yet."
    sub="Wound assessment, dressing and the date of the next dressing." columns={woundColumns} fields={woundFields} defaults={{ status: "dressed" }}
    tabs={[{ key: "open", label: "Needs follow-up", filter: (r) => r.status !== "healed" }, { key: "all", label: "All", filter: () => true }]} exportName="wound-care" />
);

export const Procedures = () => (
  <DataPage module="procedures" title="Nursing procedures" single="procedure" createLabel="Record procedure" empty="No procedures recorded yet."
    sub="Other authorized nursing procedures: catheterisation, suturing assistance, nebulisation and so on." columns={procedureColumns} fields={procedureFields} defaults={{ status: "done" }} exportName="nursing-procedures" />
);

export const Specimens = () => (
  <DataPage module="specimens_nurse" title="Specimen collection" single="specimen" createLabel="Record specimen" empty="No specimens collected yet."
    sub="Collect and label laboratory specimens, then mark them sent to the lab." columns={specimenColumns} fields={specimenFields} statuses={SPECIMEN_STATUS} defaults={{ status: "collected" }}
    rowActions={(r, { patch }) => r.status === "collected" ? [{ label: "Send to lab", tone: "primary", onClick: () => patch(r, { status: "sent_to_lab" }, "Marked as sent to the lab.") }] : []} exportName="specimens" />
);

export const Monitoring = () => (
  <DataPage module="nursing_notes" title="Monitoring, education and follow-up" single="nursing note" createLabel="Add note" empty="No nursing notes yet."
    sub="Progress and treatment response, patient education, emergency care, and follow-ups you must coordinate." columns={noteColumns} fields={noteFields} defaults={{ kind: "progress" }}
    tabs={[{ key: "all", label: "All", filter: () => true }, { key: "fu", label: "Follow-ups to do", filter: (r) => r.follow_up_date && !r.follow_up_done },
      { key: "edu", label: "Patient education", filter: (r) => r.kind === "education" }, { key: "em", label: "Emergency", filter: (r) => r.kind === "emergency" }]}
    rowActions={(r, { patch }) => r.follow_up_date && !r.follow_up_done ? [{ label: "Follow-up done", onClick: () => patch(r, { follow_up_done: "yes" }, "Follow-up marked done.") }] : []} exportName="nursing-notes" />
);

export const Referrals = () => (
  <DataPage module="referral_desk" title="Referrals" single="referral" createLabel="Refer a patient" empty="No referrals yet."
    sub="Refer critical or specialist cases. Urgent and emergency referrals alert the doctors at once." columns={referralColumns} fields={referralFields} statuses={REF_STATUS}
    defaults={{ urgency: "routine" }} exportName="referrals" />
);
