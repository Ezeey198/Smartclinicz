import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import QuickForm from "../../components/clinical/QuickForm";
import { TabBar, today, useMsg } from "../../components/pharmacy/kit";
import { Empty, Modal, PageHead, Pill, Spinner, fmtStamp, label, ugx } from "../../components/ui";

// Quality control checks, equipment (servicing and calibration) and laboratory incidents.
export default function LabQuality() {
  const [tab, setTab] = useState("qc");
  const [qc, setQc] = useState(null);
  const [eq, setEq] = useState(null);
  const [inc, setInc] = useState(null);
  const [form, setForm] = useState(null);
  const [logs, setLogs] = useState(null);
  const m = useMsg();
  const load = () => {
    api.get("/labwork/qc").then((r) => setQc(r.data)).catch((e) => m.bad(errMsg(e)));
    api.get("/labwork/equipment").then((r) => setEq(r.data)).catch(() => {});
    api.get("/labwork/incidents").then((r) => setInc(r.data)).catch(() => {});
  };
  useEffect(() => { load(); }, []);
  if (!qc || !eq || !inc) return <Spinner />;
  const saved = (t) => () => { setForm(null); m.ok(t); load(); };
  const openLogs = async (e) => setLogs({ e, rows: (await api.get(`/labwork/equipment/${e.id}/logs`)).data });
  return (
    <>
      <PageHead title="Quality and equipment" sub="Daily quality control checks, equipment servicing and calibration, and laboratory incidents with the action taken.">
        {tab === "qc" && <button className="btn primary" onClick={() => setForm("qc")}><Plus size={16} />Record QC check</button>}
        {tab === "equipment" && <button className="btn primary" onClick={() => setForm("equip")}><Plus size={16} />Add equipment</button>}
        {tab === "incidents" && <button className="btn primary" onClick={() => setForm("incident")}><Plus size={16} />Report an incident</button>}</PageHead>
      {m.view}
      <TabBar value={tab} onChange={setTab} tabs={[["qc", "Quality control"], ["equipment", "Equipment", eq.filter((e) => e.due.length || e.condition !== "working").length], ["incidents", "Incidents", inc.filter((i) => i.status === "open").length]]} />

      {tab === "qc" && <div className="panel">{qc.length === 0 ? <Empty text="No quality control checks recorded yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Date</th><th>Test</th><th>Control</th><th>Expected</th><th>Observed</th><th>Result</th><th>Corrective action</th><th>By</th></tr></thead>
          <tbody>{qc.map((x) => <tr key={x.id}><td>{x.qc_date}</td><td><b>{x.test}</b></td><td>{x.control || "-"}</td><td>{x.expected || "-"}</td><td>{x.observed || "-"}</td><td><Pill tone={x.result === "pass" ? "green" : "coral"}>{label(x.result)}</Pill></td><td className="sub" style={{ maxWidth: 260 }}>{x.corrective_action || "-"}</td><td>{x.done_by}</td></tr>)}</tbody></table></div>)}</div>}

      {tab === "equipment" && <div className="panel">{eq.length === 0 ? <Empty text="No equipment registered yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Equipment</th><th>Location</th><th>Condition</th><th>Service</th><th>Calibration</th><th /></tr></thead>
          <tbody>{eq.map((e) => (
            <tr key={e.id}><td><b>{e.name}</b><div className="sub">{[e.model, e.serial_no].filter(Boolean).join(" · ")}</div></td><td>{e.location || "-"}</td>
              <td><Pill tone={e.condition === "working" ? "green" : "coral"}>{label(e.condition)}</Pill></td>
              <td>{e.last_service || "-"}<div className="sub" style={{ color: e.due.includes("service") ? "var(--coral)" : undefined }}>next {e.next_service || "-"}{e.due.includes("service") && " (due)"}</div></td>
              <td>{e.last_calibration || "-"}<div className="sub" style={{ color: e.due.includes("calibration") ? "var(--coral)" : undefined }}>next {e.next_calibration || "-"}{e.due.includes("calibration") && " (due)"}</div></td>
              <td className="row-actions"><button className="btn ghost sm" onClick={() => setForm({ log: e })}>Record work</button><button className="btn ghost sm" onClick={() => openLogs(e)}>History</button></td></tr>))}</tbody></table></div>)}</div>}

      {tab === "incidents" && <div className="panel">{inc.length === 0 ? <Empty text="No incidents reported." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Date</th><th>Type</th><th>What happened</th><th>Corrective action</th><th>Status</th><th /></tr></thead>
          <tbody>{inc.map((i) => (
            <tr key={i.id}><td>{i.incident_date}<div className="sub">{i.reported_by}</div></td><td>{label(i.kind)}</td><td style={{ maxWidth: 280 }}>{i.description}</td><td className="sub" style={{ maxWidth: 240 }}>{i.corrective_action || "-"}</td>
              <td><Pill tone={i.status === "open" ? "amber" : "green"}>{label(i.status)}</Pill></td><td className="row-actions">{i.status === "open" && <button className="btn ghost sm" onClick={() => setForm({ close: i })}>Close</button>}</td></tr>))}</tbody></table></div>)}</div>}

      {form === "qc" && <QuickForm title="Quality control check" wide onClose={() => setForm(null)} onSubmit={(v) => api.post("/labwork/qc", { ...v, qc_date: v.qc_date || null }).then(saved("QC check recorded."))} initial={{ qc_date: today(), result: "pass" }}
        fields={[["qc_date", "Date", "date"], ["test", "Test or analyte", "text", null, true], ["control", "Control material or level"], ["expected", "Expected value"], ["observed", "Observed value"], ["result", "Result", "select", ["pass", "fail"], true], ["corrective_action", "Corrective action (needed if it failed)", "textarea"]]} />}
      {form === "equip" && <QuickForm title="Add equipment" wide onClose={() => setForm(null)} onSubmit={(v) => api.post("/labwork/equipment", { ...v, next_service: v.next_service || null, next_calibration: v.next_calibration || null }).then(saved("Equipment added."))}
        fields={[["name", "Name", "text", null, true], ["model", "Model"], ["serial_no", "Serial number"], ["location", "Location"], ["next_service", "Next service due", "date"], ["next_calibration", "Next calibration due", "date"], ["notes", "Notes", "textarea"]]} />}
      {form?.log && <QuickForm title={`Record work · ${form.log.name}`} onClose={() => setForm(null)} initial={{ log_date: today() }} onSubmit={(v) => api.post(`/labwork/equipment/${form.log.id}/log`, { ...v, cost: v.cost === "" ? null : Number(v.cost), next_due: v.next_due || null, log_date: v.log_date || null }).then(saved("Recorded."))}
        intro="Servicing and calibration update the dates above; a fault marks the equipment as needing service."
        fields={[["kind", "What was done", "select", ["service", "calibration", "fault", "repair"], true], ["log_date", "Date", "date"], ["details", "Details", "textarea", null, true], ["cost", "Cost (UGX)", "number"], ["next_due", "Next due (service or calibration)", "date"]]} />}
      {form === "incident" && <QuickForm title="Report a laboratory incident" wide onClose={() => setForm(null)} initial={{ incident_date: today() }} onSubmit={(v) => api.post("/labwork/incidents", { ...v, incident_date: v.incident_date || null }).then(saved("Incident reported. The admin was told."))}
        fields={[["kind", "Type", "select", [{ value: "error", label: "Error" }, { value: "accident", label: "Accident" }, { value: "spill", label: "Spill" }, { value: "needle_stick", label: "Needle-stick injury" }, { value: "equipment", label: "Equipment" }, { value: "other", label: "Other" }], true], ["incident_date", "Date", "date"], ["description", "What happened", "textarea", null, true], ["corrective_action", "Action taken so far", "textarea"]]} />}
      {form?.close && <QuickForm title="Close incident" submitLabel="Close incident" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/incidents/${form.close.id}/close`, v).then(saved("Incident closed."))} fields={[["corrective_action", "Corrective action taken", "textarea", null, true]]} initial={{ corrective_action: form.close.corrective_action || "" }} />}
      {logs && <Modal title={`History · ${logs.e.name}`} onClose={() => setLogs(null)} wide>{logs.rows.length === 0 ? <Empty text="Nothing recorded yet." /> : (
        <table className="table"><tbody>{logs.rows.map((l) => <tr key={l.id}><td className="sub">{l.log_date}</td><td><b>{label(l.kind)}</b></td><td>{l.details}</td><td>{l.cost ? ugx(l.cost) : ""}</td><td className="sub">{l.done_by}</td></tr>)}</tbody></table>)}</Modal>}
    </>
  );
}
