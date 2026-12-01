import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { today } from "../../components/pharmacy/kit";
import { Input, Notice, PageHead, Spinner, ugx } from "../../components/ui";

const NO_RANGE = ["stock", "low", "out", "expiry", "held", "suppliers", "customers", "debts", "staff"];

// Every pharmacy record and report in one place: pick a report and a period, view it, and print it.
export default function Records() {
  const { user } = useAuth();
  const [list, setList] = useState([]);
  const [kind, setKind] = useState("sales");
  const [range, setRange] = useState({ start: today(), end: today() });
  const [rep, setRep] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.get("/ph/reports").then((r) => setList(r.data)).catch((e) => setErr(errMsg(e))); }, []);
  useEffect(() => { setRep(null); setErr(""); api.get(`/ph/report/${kind}`, { params: range }).then((r) => setRep(r.data)).catch((e) => setErr(errMsg(e))); }, [kind, range.start, range.end]);
  const noRange = NO_RANGE.includes(kind);
  const cell = (c, v) => (c.kind === "money" ? ugx(v) : c.kind === "num" ? Number(v || 0).toLocaleString() : v === "" || v == null ? "-" : String(v).replace(/_/g, " "));
  const preset = (days) => { const e = new Date(); const s = new Date(); s.setDate(e.getDate() - days + 1); setRange({ start: s.toISOString().slice(0, 10), end: e.toISOString().slice(0, 10) }); };
  return (
    <>
      <PageHead title="Records and reports" sub="Daily, weekly and monthly reports and every pharmacy register: sales, stock, expiry, purchases, refunds, discounts, controlled medicines, debts, expenses and profit.">
        <button className="btn ghost" onClick={() => window.print()}><Printer size={16} />Print</button></PageHead>
      {err && <Notice tone="error">{err}</Notice>}
      <div className="row no-print" style={{ alignItems: "end", marginBottom: 12 }}>
        <Input label="Report"><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{list.map((r) => <option key={r.kind} value={r.kind}>{r.label}</option>)}</select></Input>
        {!noRange && <>
          <Input label="From" type="date" value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} /><Input label="To" type="date" value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} />
          <button className="btn ghost sm" onClick={() => preset(1)}>Today</button><button className="btn ghost sm" onClick={() => preset(7)}>Last 7 days</button><button className="btn ghost sm" onClick={() => preset(30)}>Last 30 days</button></>}
      </div>
      <div className="panel print-area">
        {!rep ? (err ? null : <Spinner />) : (
          <>
            <div className="pad" style={{ paddingBottom: 0 }}><h3 style={{ margin: 0 }}>{user.clinic?.name} · {rep.title}</h3>
              <div className="sub">{noRange ? `As at ${today()}` : rep.start === rep.end ? rep.start : `${rep.start} to ${rep.end}`} · {rep.rows.length} record{rep.rows.length === 1 ? "" : "s"}{Object.entries(rep.totals || {}).map(([k, v]) => ` · Total ${ugx(v)}`).join("")}</div></div>
            {rep.rows.length === 0 ? <p className="sub pad">Nothing to show for this report.</p> : (
              <div className="scroll"><table className="table"><thead><tr>{rep.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                <tbody>{rep.rows.map((r, i) => <tr key={i}>{rep.columns.map((c) => <td key={c.key}>{cell(c, r[c.key])}</td>)}</tr>)}</tbody></table></div>)}
          </>)}
      </div>
    </>
  );
}
