import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import api, { errMsg } from "../../api";
import LabOrderModal from "../../components/lab/LabOrderModal";
import { TabBar, today, useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, PageHead, Pill, Spinner, fmtStamp, label } from "../../components/ui";

// The daily laboratory report, critical results and the specimen register.
export default function LabReports() {
  const [tab, setTab] = useState("report");
  const [range, setRange] = useState({ start: today(), end: today() });
  const [rep, setRep] = useState(null);
  const [crit, setCrit] = useState(null);
  const [spec, setSpec] = useState(null);
  const [open, setOpen] = useState(null);
  const m = useMsg();
  useEffect(() => { setRep(null); setSpec(null); api.get("/labwork/report", { params: range }).then((r) => setRep(r.data)).catch((e) => m.bad(errMsg(e))); api.get("/labwork/specimens", { params: range }).then((r) => setSpec(r.data)).catch(() => setSpec([])); }, [range.start, range.end]);
  const loadCrit = () => api.get("/labwork/criticals").then((r) => setCrit(r.data)).catch(() => setCrit([]));
  useEffect(() => { loadCrit(); }, []);
  const preset = (days) => { const e = new Date(), s = new Date(); s.setDate(e.getDate() - days + 1); setRange({ start: s.toISOString().slice(0, 10), end: e.toISOString().slice(0, 10) }); };
  const cards = rep && [["Tests received", rep.received], ["Completed (released)", rep.completed], ["Still pending", rep.pending], ["Specimens rejected", rep.rejected_specimens], ["Critical results", rep.critical_results], ["Urgent requests", rep.urgent_received],
    ["Average turnaround", rep.average_turnaround_minutes == null ? "-" : rep.average_turnaround_minutes >= 60 ? `${Math.floor(rep.average_turnaround_minutes / 60)} h ${rep.average_turnaround_minutes % 60} min` : `${rep.average_turnaround_minutes} min`], ["QC checks (failed)", `${rep.qc_checks} (${rep.qc_failed})`]];
  return (
    <>
      <PageHead title="Lab reports" sub="Tests received, completed, pending and rejected; critical results; and every specimen handled."><button className="btn ghost no-print" onClick={() => window.print()}><Printer size={16} />Print</button></PageHead>
      {m.view}
      <TabBar value={tab} onChange={setTab} tabs={[["report", "Daily report"], ["critical", "Critical results", (crit || []).filter((c) => !c.acknowledged_at).length], ["specimens", "Specimen register"]]} />
      {tab !== "critical" && (
        <div className="row no-print" style={{ alignItems: "end", marginBottom: 12 }}>
          <Input label="From" type="date" value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} /><Input label="To" type="date" value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} />
          <button className="btn ghost sm" onClick={() => preset(1)}>Today</button><button className="btn ghost sm" onClick={() => preset(7)}>Last 7 days</button><button className="btn ghost sm" onClick={() => preset(30)}>Last 30 days</button></div>)}

      {tab === "report" && (!rep ? <Spinner /> : (
        <>
          <div className="strip">{cards.map(([l, n]) => <div key={l} className="strip-item"><b>{n}</b><span>{l}</span></div>)}</div>
          {Object.keys(rep.pending_by_stage).length > 0 && <p className="sub" style={{ marginTop: 12 }}>Pending by step: {Object.entries(rep.pending_by_stage).map(([k, v]) => `${label(k)} ${v}`).join(" · ")}</p>}
          <div className="grid2" style={{ marginTop: 12, alignItems: "start" }}>
            <div className="panel pad"><h3 style={{ marginTop: 0 }}>Most requested tests</h3>{rep.top_tests.length === 0 ? <p className="sub">None released in this period.</p> : <table className="table"><tbody>{rep.top_tests.map((t) => <tr key={t.test}><td>{t.test}</td><td><b>{t.count}</b></td></tr>)}</tbody></table>}</div>
            <div className="panel pad"><h3 style={{ marginTop: 0 }}>By technician</h3>{rep.by_technician.length === 0 ? <p className="sub">None released in this period.</p> : <table className="table"><tbody>{rep.by_technician.map((t) => <tr key={t.name}><td>{t.name}</td><td><b>{t.count}</b></td></tr>)}</tbody></table>}</div>
          </div>
          {rep.rejections.length > 0 && <div className="panel pad" style={{ marginTop: 12 }}><h3 style={{ marginTop: 0 }}>Rejected specimens</h3><table className="table"><tbody>{rep.rejections.map((r) => <tr key={r.specimen_no}><td><b>{r.specimen_no}</b></td><td>{r.type}</td><td>{r.reason}</td><td className="sub">{r.by}</td></tr>)}</tbody></table></div>}
        </>))}

      {tab === "critical" && <div className="panel">{!crit ? <Spinner /> : crit.length === 0 ? <Empty text="No critical results." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Found</th><th>Patient</th><th>Test</th><th>Critical finding</th><th>Doctor told</th><th>Acknowledged</th></tr></thead>
          <tbody>{crit.map((c) => (
            <tr key={c.id} className="click" onClick={() => setOpen(c.lab_order_id)}><td className="sub">{fmtStamp(c.found_at)}<br />{c.found_by}</td><td><b>{c.patient_name}</b></td><td>{c.test_name}</td><td style={{ color: "var(--coral)" }}>{c.finding}</td>
              <td>{c.notified_at ? <>{c.doctor_name}<div className="sub">{c.notified_via}{c.spoke_to ? `, ${c.spoke_to}` : ""} · {fmtStamp(c.notified_at)}</div></> : <Pill tone="coral">Not yet</Pill>}</td>
              <td>{c.acknowledged_at ? <>{c.acknowledged_by}<div className="sub">{fmtStamp(c.acknowledged_at)}</div></> : <Pill tone="amber">Waiting</Pill>}</td></tr>))}</tbody></table></div>)}</div>}

      {tab === "specimens" && <div className="panel">{!spec ? <Spinner /> : spec.length === 0 ? <Empty text="No specimens in this period." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Specimen</th><th>Patient</th><th>Test</th><th>Collected</th><th>Received</th><th>Status</th></tr></thead>
          <tbody>{spec.map((s) => (
            <tr key={s.id} className="click" onClick={() => setOpen(s.lab_order_id)}><td><b>{s.specimen_no}</b><div className="sub">{s.specimen_type}{s.container ? ` · ${s.container}` : ""}</div></td><td>{s.patient_name}</td><td>{s.test_name}</td>
              <td className="sub">{s.collected_by}<br />{fmtStamp(s.collected_at)}</td><td className="sub">{s.received_by ? <>{s.received_by}<br />{fmtStamp(s.received_at)}</> : "-"}</td>
              <td>{s.status === "rejected" ? <><Pill tone="coral">Rejected</Pill><div className="sub">{s.rejection_reason}</div></> : <Pill tone={s.status === "received" ? "green" : "blue"}>{label(s.status)}</Pill>}</td></tr>))}</tbody></table></div>)}</div>}
      {open && <LabOrderModal id={open} onClose={() => setOpen(null)} onChanged={loadCrit} />}
    </>
  );
}
