import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import LabOrderModal from "../../components/lab/LabOrderModal";
import { StagePill } from "../../components/lab/LabResultView";
import QuickForm from "../../components/clinical/QuickForm";
import { TabBar, useMsg } from "../../components/pharmacy/kit";
import { Empty, PageHead, Pill, Spinner, fmtStamp } from "../../components/ui";
import ImagingQueue from "./ImagingQueue";

const TABS = [["requested", "New requests", ["requested"]], ["collect", "To collect", ["accepted", "rejected"]], ["receive", "To receive", ["collected"]], ["test", "Testing", ["received", "processing"]],
  ["verify", "To verify", ["resulted"]], ["release", "To release", ["verified"]], ["released", "Released", ["released"]]];

// The laboratory queue. A request goes: new > accepted > specimen collected > received > tested > result entered > verified > released. The radiologist's imaging queue is separate.
export default function LabQueue({ department = "lab", doctorOnly = false }) {
  return department === "radiology" ? <ImagingQueue /> : <LabWorkflow doctorOnly={doctorOnly} />;
}

function LabWorkflow({ doctorOnly }) {
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState("requested");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const [walk, setWalk] = useState(false);
  const m = useMsg();
  const load = () => api.get("/labwork/orders").then((r) => setRows(doctorOnly ? r.data.filter((o) => o.case_no) : r.data)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  const counts = useMemo(() => Object.fromEntries(TABS.map(([k, , st]) => [k, (rows || []).filter((r) => st.includes(r.stage)).length])), [rows]);
  if (!rows) return <Spinner />;
  const [, , stages] = TABS.find((t) => t[0] === tab);
  const shown = rows.filter((r) => stages.includes(r.stage)).filter((r) => `${r.patient_name} ${r.patient_no} ${r.test_name} ${r.specimen_no || ""} ${r.case_no || ""}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.priority === "urgent") - (a.priority === "urgent") || (tab === "released" ? b.id - a.id : a.id - b.id));
  return (
    <>
      <PageHead title={doctorOnly ? "Doctor queue" : "Lab queue"} sub="Work each request through its steps: accept it, collect and label the specimen, receive it, test it, enter and verify the result, then release it to the doctor.">
        {!doctorOnly && <button className="btn primary" onClick={() => setWalk(true)}><Plus size={16} />Walk-in test</button>}</PageHead>
      {m.view}
      <TabBar value={tab} onChange={setTab} tabs={TABS.map(([k, l]) => [k, l, k === "released" ? 0 : counts[k]])} />
      <div className="toolbar"><input className="input search" placeholder="Search patient, test, specimen number or case" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="panel">{shown.length === 0 ? <Empty text="Nothing here." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Requested</th><th>Patient</th><th>Test</th><th>Specimen</th><th>Step</th><th>Payment</th><th /></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} className="click" onClick={() => setOpen(r.id)}>
              <td className="sub">{fmtStamp(r.created_at)}<br />{r.requested_by}</td>
              <td><b>{r.patient_name}</b><div className="sub">{r.patient_no}{r.case_no ? ` · case ${r.case_no}` : " · walk-in"}</div></td>
              <td><b>{r.test_name}</b> {r.priority === "urgent" && <Pill tone="coral">Urgent</Pill>} {r.critical && <Pill tone="coral">Critical</Pill>}{r.notes && <div className="sub">{r.notes}</div>}</td>
              <td>{r.specimen_no || "-"}{r.rejected_reason && r.stage === "rejected" && <div className="sub" style={{ color: "var(--coral)" }}>{r.rejected_reason}</div>}</td>
              <td><StagePill stage={r.stage} /></td><td>{r.payment_status ? <Pill value={r.payment_status} /> : <span className="sub">No charge</span>}</td>
              <td className="row-actions"><button className="btn primary sm" onClick={(e) => { e.stopPropagation(); setOpen(r.id); }}>Open</button></td></tr>))}</tbody></table></div>)}</div>
      {open && <LabOrderModal id={open} onClose={() => setOpen(null)} onChanged={load} />}
      {walk && <WalkIn onClose={() => setWalk(false)} onDone={(id) => { setWalk(false); load(); setOpen(id); }} />}
    </>
  );
}

function WalkIn({ onClose, onDone }) {
  const [pats, setPats] = useState([]);
  const [prices, setPrices] = useState([]);
  useEffect(() => { api.get("/patients").then((r) => setPats(r.data)).catch(() => {}); api.get("/prices").then((r) => setPrices(r.data.filter((p) => (p.category || "").toLowerCase().includes("lab")))).catch(() => {}); }, []);
  return (
    <QuickForm title="Walk-in test" submitLabel="Create request" onClose={onClose}
      intro="For a patient who comes to the laboratory with no case. The request then follows the same steps."
      onSubmit={async (v) => { const { data } = await api.post("/lab", { patient_id: Number(v.patient_id), test_name: v.test_name, notes: v.notes || null, priority: v.priority || "routine" }); onDone(data.id); }}
      fields={[["patient_id", "Patient", "select", pats.map((p) => ({ value: p.id, label: `${p.full_name} · ${p.patient_no}` })), true], ["test_name", "Test", prices.length ? "select" : "text", prices.map((p) => p.name), true], ["priority", "Priority", "select", ["routine", "urgent"]], ["notes", "Reason or notes", "textarea"]]} />
  );
}
