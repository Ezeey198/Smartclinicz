import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import QuickForm from "../../components/clinical/QuickForm";
import LabOrderModal from "../../components/lab/LabOrderModal";
import { StagePill } from "../../components/lab/LabResultView";
import { TabBar, useMsg } from "../../components/pharmacy/kit";
import { Empty, PageHead, Pill, Spinner, fmtStamp } from "../../components/ui";

// The doctor's lab requests: where each one is in the laboratory, the verified results (only released results are shown), and critical results to acknowledge.
export default function LabRequests() {
  const [rows, setRows] = useState(null);
  const [crit, setCrit] = useState([]);
  const [tab, setTab] = useState("ready");
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(false);
  const m = useMsg();
  const load = () => {
    api.get("/labwork/orders").then((r) => setRows(r.data)).catch((e) => m.bad(errMsg(e)));
    api.get("/labwork/criticals", { params: { open_only: true } }).then((r) => setCrit(r.data)).catch(() => {});
  };
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  const critIds = useMemo(() => new Set(crit.map((c) => c.lab_order_id)), [crit]);
  if (!rows) return <Spinner />;
  const groups = { ready: rows.filter((r) => r.stage === "released"), waiting: rows.filter((r) => r.stage !== "released"), critical: rows.filter((r) => critIds.has(r.id)) };
  const shown = groups[tab];
  return (
    <>
      <PageHead title="Lab requests and results" sub="Request tests and follow them through the laboratory. A result appears here once the laboratory has verified and released it.">
        <button className="btn primary" onClick={() => setForm(true)}><Plus size={16} />Request a test</button></PageHead>
      {m.view}
      <TabBar value={tab} onChange={setTab} tabs={[["ready", "Results ready"], ["waiting", "Waiting in the lab", groups.waiting.length], ["critical", "Critical, not acknowledged", groups.critical.length]]} />
      <div className="panel">{shown.length === 0 ? <Empty text="Nothing here." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Requested</th><th>Patient</th><th>Test</th><th>Step</th><th>Result</th><th /></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} className="click" onClick={() => setOpen(r.id)}><td className="sub">{fmtStamp(r.created_at)}</td><td><b>{r.patient_name}</b><div className="sub">{r.patient_no}{r.case_no ? ` · case ${r.case_no}` : ""}</div></td>
              <td><b>{r.test_name}</b> {r.priority === "urgent" && <Pill tone="coral">Urgent</Pill>}{r.notes && <div className="sub">{r.notes}</div>}</td><td><StagePill stage={r.stage} /></td>
              <td style={{ whiteSpace: "pre-wrap", maxWidth: 300 }}>{r.stage === "released" ? r.result : <span className="sub">Not released yet</span>}{r.critical && <div><Pill tone="coral">Critical</Pill></div>}</td>
              <td className="row-actions"><button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); setOpen(r.id); }}>Open</button></td></tr>))}</tbody></table></div>)}</div>
      {open && <LabOrderModal id={open} mode="doctor" onClose={() => setOpen(null)} onChanged={load} />}
      {form && <Request onClose={() => setForm(false)} onDone={() => { setForm(false); m.ok("Lab test requested."); load(); }} />}
    </>
  );
}

function Request({ onClose, onDone }) {
  const [pats, setPats] = useState([]);
  const [names, setNames] = useState([]);
  useEffect(() => { api.get("/patients").then((r) => setPats(r.data)).catch(() => {}); api.get("/prices").then((r) => setNames(r.data.filter((p) => p.category === "lab" && p.name).map((p) => p.name))).catch(() => {}); }, []);
  return (
    <QuickForm title="Request a lab test" onClose={onClose} initial={{ priority: "routine" }} onSubmit={(v) => api.post("/lab", { patient_id: Number(v.patient_id), test_name: v.test_name, notes: v.notes || null, priority: v.priority }).then(onDone)}
      fields={[["patient_id", "Patient", "select", pats.map((p) => ({ value: p.id, label: `${p.full_name} · ${p.patient_no}` })), true], ["test_name", "Test", names.length ? "select" : "text", names, true], ["priority", "Priority", "select", ["routine", "urgent"], true], ["notes", "Reason for the investigation", "textarea"]]} />
  );
}
