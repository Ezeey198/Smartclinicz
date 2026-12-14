import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import api, { errMsg } from "../../api";
import { today } from "../../components/pharmacy/kit";
import { Input, Notice, PageHead, Spinner } from "../../components/ui";

// A doctor's clinical activity for a period (the clinic admin sees every doctor's).
export default function ClinicalReport() {
  const [range, setRange] = useState({ start: today(), end: today() });
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { setR(null); setErr(""); api.get("/clin/report", { params: range }).then((x) => setR(x.data)).catch((e) => setErr(errMsg(e))); }, [range.start, range.end]);
  const preset = (days) => { const e = new Date(), s = new Date(); s.setDate(e.getDate() - days + 1); setRange({ start: s.toISOString().slice(0, 10), end: e.toISOString().slice(0, 10) }); };
  const cards = r && [["Consultations", r.consultations], ["Cases completed", r.completed_cases], ["Diagnoses recorded", r.diagnoses], ["Lab tests requested", r.lab_requests], ["Lab results released", r.lab_results_ready], ["Critical results", r.critical_results],
    ["Prescriptions", r.prescriptions], ["Treatment plans", r.treatment_plans], ["Referrals", r.referrals], ["Follow-ups scheduled", r.follow_ups_scheduled], ["Discharges", r.discharges], ["Clinical notes", r.notes]];
  return (
    <>
      <PageHead title="Clinical report" sub="Your consultations, diagnoses, investigations, prescriptions, referrals, follow-ups and discharges for a period."><button className="btn ghost no-print" onClick={() => window.print()}><Printer size={16} />Print</button></PageHead>
      <div className="row no-print" style={{ alignItems: "end", marginBottom: 12 }}>
        <Input label="From" type="date" value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} /><Input label="To" type="date" value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} />
        <button className="btn ghost sm" onClick={() => preset(1)}>Today</button><button className="btn ghost sm" onClick={() => preset(7)}>Last 7 days</button><button className="btn ghost sm" onClick={() => preset(30)}>Last 30 days</button></div>
      {err && <Notice tone="error">{err}</Notice>}
      {!r ? (err ? null : <Spinner />) : (
        <>
          <p className="sub">{r.scope} · {r.start === r.end ? r.start : `${r.start} to ${r.end}`}</p>
          <div className="strip">{cards.map(([l, n]) => <div key={l} className="strip-item"><b>{n}</b><span>{l}</span></div>)}</div>
          <div className="panel pad" style={{ marginTop: 14 }}><h3 style={{ marginTop: 0 }}>Most frequent diagnoses</h3>
            {r.top_diagnoses.length === 0 ? <p className="sub">No diagnoses recorded in this period.</p> : <table className="table"><tbody>{r.top_diagnoses.map((x) => <tr key={x.description}><td>{x.description}</td><td><b>{x.count}</b></td></tr>)}</tbody></table>}</div>
        </>)}
    </>
  );
}
