import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import QuickForm from "../../components/clinical/QuickForm";
import DocumentModal from "../../components/DocumentModal";
import LabOrderModal from "../../components/lab/LabOrderModal";
import { StagePill } from "../../components/lab/LabResultView";
import { TabBar, today, useMsg } from "../../components/pharmacy/kit";
import { DOCS } from "../../config/documents";
import { Empty, Input, Notice, PageHead, Pill, Spinner, fmtStamp, label } from "../../components/ui";

const TABS = [["summary", "Summary"], ["history", "Medical history"], ["diagnoses", "Diagnoses"], ["notes", "Clinical notes"], ["plans", "Treatment plans"], ["referrals", "Referrals"], ["followups", "Follow-ups"], ["discharge", "Discharge"], ["labs", "Lab results"], ["rx", "Prescriptions"]];
const HISTORY = [["past_illnesses", "Previous illnesses"], ["operations", "Operations and surgeries"], ["allergies", "Allergies"], ["chronic_conditions", "Chronic conditions"], ["current_medicines", "Medicines now"], ["family_history", "Family history"], ["social_history", "Social history (smoking, alcohol, work)"]];
const TONE = { active: "amber", resolved: "green", ruled_out: "gray", entered_in_error: "gray", completed: "green", stopped: "gray", sent: "blue", seen: "green", closed: "green", cancelled: "gray", scheduled: "amber", done: "green", missed: "coral" };

// The doctor's clinical record of one patient. Records name who wrote them; signed records are final and are corrected by a new note, never by editing or deleting.
export default function ClinicalRecords() {
  const { user } = useAuth();
  const canWrite = user.modules?.clinical === "write";
  const [sp, setSp] = useSearchParams();
  const pid = sp.get("patient"), caseId = sp.get("case");
  const [pats, setPats] = useState([]);
  const [q, setQ] = useState("");
  const [d, setD] = useState(null);
  const [tab, setTab] = useState("summary");
  const [form, setForm] = useState(null);
  const [lab, setLab] = useState(null);
  const [doc, setDoc] = useState(null);
  const m = useMsg();
  useEffect(() => { api.get("/patients").then((r) => setPats(r.data)).catch(() => {}); }, []);
  const load = () => (pid ? api.get(`/clin/patient/${pid}`).then((r) => setD(r.data)).catch((e) => { m.bad(errMsg(e)); setD(null); }) : setD(null));
  useEffect(() => { setD(null); load(); }, [pid]);
  const found = useMemo(() => (q.trim().length < 2 ? [] : pats.filter((p) => `${p.full_name} ${p.patient_no} ${p.phone || ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8)), [q, pats]);
  const saved = (t) => () => { setForm(null); m.ok(t); load(); };
  const post = (path, body) => api.post(`/clin/${path}`, body);
  const patch = async (path, body, t) => { try { await api.patch(`/clin/${path}`, body); m.ok(t); load(); } catch (x) { m.bad(errMsg(x)); } };
  const act = async (path, t) => { try { await api.post(`/clin/${path}`); m.ok(t); load(); } catch (x) { m.bad(errMsg(x)); } };
  const caseOpts = (d?.cases || []).map((c) => ({ value: c.id, label: `${c.case_no} · ${fmtStamp(c.created_at)}` }));
  const withCase = (v) => ({ ...v, patient_id: Number(pid), encounter_id: v.encounter_id ? Number(v.encounter_id) : null });
  const caseField = ["encounter_id", "Attach to a case (optional)", "select", caseOpts];

  const picker = (
    <div className="panel pad no-print" style={{ marginBottom: 14 }}>
      <Input label="Find a patient (name, patient number or phone)" value={q} onChange={(e) => setQ(e.target.value)} />
      {found.length > 0 && <div className="panel" style={{ marginTop: 8 }}><table className="table"><tbody>{found.map((p) => <tr key={p.id} className="click" onClick={() => { setSp({ patient: p.id }); setQ(""); setTab("summary"); }}><td><b>{p.full_name}</b></td><td>{p.patient_no}</td><td className="sub">{p.phone}</td></tr>)}</tbody></table></div>}
    </div>
  );
  if (!pid) return <><PageHead title="Clinical records" sub="Open a patient's clinical record: medical history, diagnoses, notes, treatment plans, referrals, follow-ups, discharge and lab results." />{m.view}{picker}<Empty text="Search for a patient above." /></>;
  if (!d) return <>{picker}{m.view}<Spinner /></>;
  const p = d.patient;
  const openCrit = d.labs.filter((l) => l.critical_id && !l.critical_acknowledged);
  const W = (children) => (canWrite ? children : null);

  return (
    <>
      <PageHead title={p.full_name} sub={`${p.patient_no} · ${label(p.gender) || "sex not recorded"} · born ${p.date_of_birth || "not recorded"} · ${p.phone || "no phone"}${p.blood_group ? ` · blood group ${p.blood_group}` : ""}`} />
      {m.view}{picker}
      {p.allergies && <Notice tone="error"><b>Allergies:</b> {p.allergies}</Notice>}
      {openCrit.map((l) => <Notice key={l.id} tone="error"><b>Critical lab result:</b> {l.test_name}. <button className="btn ghost sm" onClick={() => setLab(l.id)}>Open and acknowledge</button></Notice>)}
      {caseId && <p className="sub no-print">New records you add are attached to case {d.cases.find((c) => String(c.id) === caseId)?.case_no || caseId} unless you choose another.</p>}
      <TabBar value={tab} onChange={setTab} tabs={TABS.map(([k, l]) => [k, l, k === "labs" ? openCrit.length : 0])} />

      {tab === "summary" && (
        <div className="grid2" style={{ alignItems: "start" }}>
          <Card title="Active diagnoses">{d.diagnoses.filter((x) => x.status === "active").map((x) => <li key={x.id}>{x.description}{x.code && ` (${x.code})`} <Pill tone={x.kind === "confirmed" ? "green" : "amber"}>{x.kind}</Pill></li>)}</Card>
          <Card title="Active treatment plans">{d.plans.filter((x) => x.status === "active").map((x) => <li key={x.id}>{(x.plan || "").slice(0, 120)}{x.review_date && <span className="sub"> · review {x.review_date}</span>}</li>)}</Card>
          <Card title="Open referrals">{d.referrals.filter((x) => ["sent", "seen"].includes(x.status)).map((x) => <li key={x.id}>{x.destination} <span className="sub">{x.ref_no} · {x.status}</span></li>)}</Card>
          <Card title="Follow-ups to come">{d.followups.filter((x) => x.status === "scheduled").map((x) => <li key={x.id}>{x.due_date}: {x.reason}</li>)}</Card>
          <Card title="Recent cases">{d.cases.slice(0, 4).map((c) => <li key={c.id}>{c.case_no} · {fmtStamp(c.created_at)} · {(c.diagnosis || "no diagnosis yet").split("\n")[0]}</li>)}</Card>
          <Card title="Latest notes">{d.notes.slice(0, 3).map((n) => <li key={n.id}>{n.note.slice(0, 110)} <span className="sub">{n.created_by}</span></li>)}</Card>
        </div>)}

      {tab === "history" && (
        <div className="panel pad">
          {W(<div style={{ float: "right" }}><button className="btn primary" onClick={() => setForm("history")}>Edit history</button></div>)}
          {d.history ? <dl className="facts">{HISTORY.map(([k, l]) => <Fragment key={k}><dt>{l}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{d.history[k] || "Not recorded"}</dd></Fragment>)}</dl> : <Empty text="No medical history recorded yet." />}
          {d.history?.updated_by && <p className="sub">Last updated by {d.history.updated_by} · {fmtStamp(d.history.updated_at)}</p>}
        </div>)}

      {tab === "diagnoses" && <Section title="Diagnoses" onAdd={canWrite && (() => setForm("dx"))} empty="No diagnoses recorded." rows={d.diagnoses} head={["Diagnosis", "Type", "Status", "By", ""]}
        row={(x) => [<><b>{x.description}</b>{x.code && <span className="sub"> ({x.code})</span>}{x.notes && <div className="sub">{x.notes}</div>}</>, <Pill tone={x.kind === "confirmed" ? "green" : "amber"}>{x.kind}</Pill>, <Pill tone={TONE[x.status]}>{label(x.status)}</Pill>, <span className="sub">{x.created_by}<br />{fmtStamp(x.created_at)}</span>,
          canWrite && x.status === "active" && <>{x.kind === "preliminary" && <button className="btn ghost sm" onClick={() => patch(`diagnoses/${x.id}`, { kind: "confirmed" }, "Diagnosis confirmed.")}>Confirm</button>}<button className="btn ghost sm" onClick={() => patch(`diagnoses/${x.id}`, { status: "resolved" }, "Marked resolved.")}>Resolved</button><button className="btn ghost sm" onClick={() => patch(`diagnoses/${x.id}`, { status: "ruled_out" }, "Ruled out.")}>Ruled out</button><button className="btn ghost sm" onClick={() => window.confirm("Mark this diagnosis as entered in error? It stays on record but is final.") && patch(`diagnoses/${x.id}`, { status: "entered_in_error" }, "Marked as entered in error.")}>Entered in error</button></>]} />}

      {tab === "notes" && <Section title="Clinical notes" onAdd={canWrite && (() => setForm("note"))} empty="No clinical notes yet." rows={d.notes} head={["Note", "Type", "By"]} addLabel="Add note"
        row={(n) => [<span style={{ whiteSpace: "pre-wrap" }}>{n.note}</span>, <Pill tone={n.kind === "addendum" ? "amber" : "blue"}>{label(n.kind)}</Pill>, <span className="sub">{n.created_by}<br />{fmtStamp(n.created_at)}</span>]} hint="Notes are never edited or deleted. To correct one, add a new note marked as an addendum." />}

      {tab === "plans" && <Section title="Treatment plans" onAdd={canWrite && (() => setForm("plan"))} empty="No treatment plans yet." rows={d.plans} head={["Plan", "Review", "Status", "By", ""]}
        row={(x) => [<><b>{x.diagnosis}</b><div style={{ whiteSpace: "pre-wrap" }}>{x.plan}</div>{x.procedures && <div className="sub">Procedures: {x.procedures}</div>}{x.recommendations && <div className="sub">Advice: {x.recommendations}</div>}</>, x.review_date || "-", <><Pill tone={TONE[x.status]}>{label(x.status)}</Pill>{x.signed_at && <div className="sub">Signed {x.signed_by}</div>}</>, <span className="sub">{x.created_by}</span>,
          canWrite && x.status === "active" && <>{!x.signed_at && <button className="btn primary sm" onClick={() => act(`plans/${x.id}/sign`, "Plan signed. It is now final.")}>Sign</button>}<button className="btn ghost sm" onClick={() => patch(`plans/${x.id}`, { status: "completed" }, "Plan completed.")}>Complete</button><button className="btn ghost sm" onClick={() => patch(`plans/${x.id}`, { status: "stopped" }, "Plan stopped.")}>Stop</button></>]} />}

      {tab === "referrals" && <Section title="Referrals" onAdd={canWrite && (() => setForm("ref"))} empty="No referrals yet." rows={d.referrals} head={["Referral", "Urgency", "Status", ""]}
        row={(x) => [<><b>{x.destination}</b>{x.specialty && <span className="sub"> · {x.specialty}</span>}<div>{x.reason}</div>{x.outcome && <div className="sub">Outcome: {x.outcome}</div>}<div className="sub">{x.ref_no} · {x.created_by} · {fmtStamp(x.created_at)}</div></>, <Pill tone={x.urgency === "routine" ? "gray" : "coral"}>{label(x.urgency)}</Pill>, <Pill tone={TONE[x.status]}>{label(x.status)}</Pill>,
          <><button className="btn ghost sm" onClick={() => setDoc(DOCS.referral_letter(x, p))}>Print letter</button>{canWrite && ["sent", "seen"].includes(x.status) && <button className="btn ghost sm" onClick={() => setForm({ refup: x })}>Update</button>}</>]} />}

      {tab === "followups" && <Section title="Follow-up and review" onAdd={canWrite && (() => setForm("fu"))} empty="No follow-ups scheduled." rows={d.followups} head={["Review", "Status", ""]} addLabel="Schedule a review"
        row={(x) => [<><b>{x.due_date}</b> · {x.reason}{x.progress && <div className="sub" style={{ whiteSpace: "pre-wrap" }}>Progress: {x.progress}</div>}<div className="sub">{x.created_by}</div></>, <Pill tone={TONE[x.status]}>{label(x.status)}</Pill>,
          canWrite && x.status === "scheduled" && <><button className="btn primary sm" onClick={() => setForm({ fudone: x })}>Review done</button><button className="btn ghost sm" onClick={() => patch(`followups/${x.id}`, { status: "missed" }, "Marked as missed.")}>Missed</button><button className="btn ghost sm" onClick={() => patch(`followups/${x.id}`, { status: "cancelled" }, "Cancelled.")}>Cancel</button></>]} />}

      {tab === "discharge" && <Section title="Discharge" onAdd={canWrite && (() => setForm("dis"))} empty="No discharge records." rows={d.discharges} head={["Discharge summary", "Status", ""]} addLabel="Write discharge summary"
        row={(x) => [<><div style={{ whiteSpace: "pre-wrap" }}>{x.summary}</div>{x.condition && <div className="sub">Condition: {x.condition}</div>}{x.instructions && <div className="sub" style={{ whiteSpace: "pre-wrap" }}>Instructions: {x.instructions}</div>}{x.follow_up && <div className="sub">Follow-up: {x.follow_up}</div>}<div className="sub">{x.created_by} · {fmtStamp(x.created_at)}</div></>,
          x.signed_at ? <><Pill tone="green">Signed</Pill><div className="sub">{x.signed_by}</div></> : <Pill tone="amber">Draft</Pill>,
          <>{x.signed_at && <button className="btn ghost sm" onClick={() => setDoc(DOCS.discharge_summary(x, p))}>Print</button>}{canWrite && !x.signed_at && <><button className="btn ghost sm" onClick={() => setForm({ disedit: x })}>Edit</button><button className="btn primary sm" onClick={() => window.confirm("Sign this discharge summary? It becomes final.") && act(`discharges/${x.id}/sign`, "Discharge summary signed. It is now final.")}>Sign</button></>}</>]}
        hint="Once signed, a discharge summary is final. To add to or correct it, write a clinical note marked as an addendum." />}

      {tab === "labs" && (
        <>
          <div className="toolbar">{canWrite && <button className="btn primary" onClick={() => setForm("lab")}><Plus size={16} />Request a lab test</button>}</div>
          <div className="panel">{d.labs.length === 0 ? <Empty text="No lab requests." /> : (
            <div className="scroll"><table className="table"><thead><tr><th>Requested</th><th>Test</th><th>Step</th><th>Result</th><th /></tr></thead>
              <tbody>{d.labs.map((l) => (
                <tr key={l.id} className="click" onClick={() => setLab(l.id)}><td className="sub">{fmtStamp(l.created_at)}<br />{l.requested_by}</td><td><b>{l.test_name}</b> {l.priority === "urgent" && <Pill tone="coral">Urgent</Pill>}{l.notes && <div className="sub">{l.notes}</div>}</td>
                  <td><StagePill stage={l.stage || (l.status === "completed" ? "released" : l.status === "in_progress" ? "processing" : "requested")} /></td>
                  <td style={{ whiteSpace: "pre-wrap", maxWidth: 300 }}>{l.status === "completed" ? l.result : <span className="sub">Not released yet</span>}{l.critical && <div><Pill tone="coral">Critical</Pill> {l.critical_id && !l.critical_acknowledged && <b style={{ color: "var(--coral)" }}>not acknowledged</b>}</div>}</td>
                  <td className="row-actions"><button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); setLab(l.id); }}>Open</button></td></tr>))}</tbody></table></div>)}</div>
        </>)}

      {tab === "rx" && <Section title="Prescriptions" empty="No prescriptions." rows={d.prescriptions} head={["Medicine", "Dosage", "Duration", "Status", "By"]}
        row={(x) => [<b>{x.drug}</b>, `${x.dosage || ""} ${x.frequency || ""}`.trim() || "-", x.duration || "-", <Pill value={x.status} />, <span className="sub">{x.prescribed_by}<br />{fmtStamp(x.created_at)}</span>]} hint="Prescriptions are written from the patient desk, in the case." />}

      {form === "history" && <QuickForm title="Medical history" wide onClose={() => setForm(null)} initial={d.history || {}} onSubmit={(v) => api.put(`/clin/history/${pid}`, v).then(saved("Medical history saved."))} fields={HISTORY.map(([k, l]) => [k, l, "textarea"])} />}
      {form === "dx" && <QuickForm title="Record a diagnosis" onClose={() => setForm(null)} initial={{ encounter_id: caseId || "", kind: "preliminary" }} onSubmit={(v) => post("diagnoses", withCase(v)).then(saved("Diagnosis recorded."))}
        fields={[["description", "Diagnosis", "text", null, true], ["code", "Diagnosis code (e.g. ICD-10 B50)"], ["kind", "Type", "select", ["preliminary", "confirmed"], true], caseField, ["notes", "Notes", "textarea"]]} />}
      {form === "note" && <QuickForm title="Clinical note" wide onClose={() => setForm(null)} initial={{ encounter_id: caseId || "", kind: "progress" }} onSubmit={(v) => post("notes", withCase(v)).then(saved("Note added."))}
        fields={[["kind", "Type", "select", [{ value: "progress", label: "Progress note" }, { value: "observation", label: "Observation" }, { value: "decision", label: "Clinical decision" }, { value: "addendum", label: "Addendum (correction or addition)" }], true], caseField, ["note", "Note", "textarea", null, true]]} />}
      {form === "plan" && <QuickForm title="Treatment plan" wide onClose={() => setForm(null)} initial={{ encounter_id: caseId || "" }} onSubmit={(v) => post("plans", withCase({ ...v, review_date: v.review_date || null })).then(saved("Treatment plan saved."))}
        fields={[["diagnosis", "For which diagnosis"], caseField, ["plan", "Treatment plan", "textarea", null, true], ["procedures", "Procedures", "textarea"], ["recommendations", "Recommendations to the patient", "textarea"], ["review_date", "Review date", "date"]]} />}
      {form === "ref" && <QuickForm title="Refer the patient" wide onClose={() => setForm(null)} initial={{ encounter_id: caseId || "", urgency: "routine" }} onSubmit={(v) => post("referrals", withCase(v)).then(saved("Referral recorded. The patient was told."))}
        fields={[["destination", "Specialist or facility", "text", null, true], ["specialty", "Specialty"], ["urgency", "Urgency", "select", ["routine", "urgent", "emergency"], true], caseField, ["reason", "Reason for referral", "textarea", null, true]]} />}
      {form?.refup && <QuickForm title={`Update ${form.refup.ref_no}`} onClose={() => setForm(null)} initial={{ status: form.refup.status }} onSubmit={(v) => api.patch(`/clin/referrals/${form.refup.id}`, { status: v.status, outcome: v.outcome || null }).then(saved("Referral updated."))}
        fields={[["status", "Status", "select", ["sent", "seen", "closed", "cancelled"], true], ["outcome", "Outcome", "textarea"]]} />}
      {form === "fu" && <QuickForm title="Schedule a follow-up" onClose={() => setForm(null)} initial={{ encounter_id: caseId || "", book_appointment: true }} onSubmit={(v) => post("followups", withCase(v)).then(saved("Follow-up scheduled. The patient was told."))}
        fields={[["due_date", "Review date", "date", null, true], ["reason", "What will be reviewed", "text", null, true], caseField, ["book_appointment", "Also book it as an appointment", "check"]]} />}
      {form?.fudone && <QuickForm title="Review done" onClose={() => setForm(null)} onSubmit={(v) => api.patch(`/clin/followups/${form.fudone.id}`, { status: "done", progress: v.progress }).then(saved("Review recorded."))}
        fields={[["progress", "How is the patient recovering?", "textarea", null, true]]} />}
      {form === "dis" && <QuickForm title="Discharge summary" wide onClose={() => setForm(null)} initial={{ encounter_id: caseId || "" }} onSubmit={(v) => post("discharges", withCase(v)).then(saved("Discharge summary saved as a draft. Sign it to make it final."))}
        fields={[caseField, ["summary", "Summary of the illness and treatment", "textarea", null, true], ["condition", "Condition at discharge"], ["instructions", "Instructions to the patient", "textarea"], ["follow_up", "Follow-up arrangements"]]} />}
      {form?.disedit && <QuickForm title="Edit discharge summary" wide onClose={() => setForm(null)} initial={form.disedit} onSubmit={(v) => api.patch(`/clin/discharges/${form.disedit.id}`, { patient_id: Number(pid), summary: v.summary, condition: v.condition || null, instructions: v.instructions || null, follow_up: v.follow_up || null }).then(saved("Saved."))}
        fields={[["summary", "Summary of the illness and treatment", "textarea", null, true], ["condition", "Condition at discharge"], ["instructions", "Instructions to the patient", "textarea"], ["follow_up", "Follow-up arrangements"]]} />}
      {form === "lab" && <LabRequest patientId={pid} onClose={() => setForm(null)} onDone={saved("Lab test requested.")} />}
      {lab && <LabOrderModal id={lab} mode="doctor" onClose={() => setLab(null)} onChanged={load} />}
      {doc && <DocumentModal doc={doc} onClose={() => setDoc(null)} />}
    </>
  );
}

const Card = ({ title, children }) => {
  const items = Array.isArray(children) ? children : [children];
  return <div className="panel pad"><h3 style={{ marginTop: 0 }}>{title}</h3>{items.filter(Boolean).length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{children}</ul> : <p className="sub" style={{ margin: 0 }}>None.</p>}</div>;
};

function Section({ title, rows, head, row, empty, onAdd, addLabel = "Add", hint }) {
  return (
    <>
      <div className="toolbar"><h3 style={{ margin: 0, flex: 1 }}>{title}</h3>{onAdd && <button className="btn primary" onClick={onAdd}><Plus size={16} />{addLabel}</button>}</div>
      {hint && <p className="sub">{hint}</p>}
      <div className="panel">{rows.length === 0 ? <Empty text={empty} /> : (
        <div className="scroll"><table className="table"><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.id}>{row(r).map((c, i) => <td key={i} className={i === head.length - 1 && head[i] === "" ? "row-actions" : undefined}>{c}</td>)}</tr>)}</tbody></table></div>)}</div>
    </>
  );
}

function LabRequest({ patientId, onClose, onDone }) {
  const [names, setNames] = useState([]);
  useEffect(() => { api.get("/prices").then((r) => setNames(r.data.filter((p) => p.category === "lab" && p.name).map((p) => p.name))).catch(() => {}); }, []);
  return (
    <QuickForm title="Request a lab test" onClose={onClose} initial={{ priority: "routine" }} onSubmit={(v) => api.post("/lab", { patient_id: Number(patientId), test_name: v.test_name, notes: v.notes || null, priority: v.priority }).then(onDone)}
      intro="The laboratory accepts the request, collects the specimen, tests it and releases the verified result to you. You are alerted to critical results straight away."
      fields={[["test_name", "Test", names.length ? "select" : "text", names, true], ["priority", "Priority", "select", ["routine", "urgent"], true], ["notes", "Reason for the investigation", "textarea"]]} />
  );
}
