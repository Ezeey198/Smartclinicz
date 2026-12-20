// A report for any range of dates: totals first, then the tables behind them. It can be printed or downloaded.
import { useEffect, useState } from "react";
import api, { errMsg } from "../api";
import { Empty, Notice, PageHead, Spinner } from "./ui";
import { ExportBar, PrintHeader } from "./exportTools";

const today = () => new Date().toISOString().slice(0, 10);

export default function RangeReport({ kind, title, sub, tables }) {
  const [range, setRange] = useState({ start: today(), end: today() });
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = () => { setErr(""); setD(null); api.get(`/ops/report/${kind}`, { params: range }).then((r) => setD(r.data)).catch((e) => setErr(errMsg(e))); };
  useEffect(load, []);
  const quick = (days) => { const e = new Date(), s = new Date(Date.now() - (days - 1) * 864e5); setRange({ start: s.toISOString().slice(0, 10), end: e.toISOString().slice(0, 10) }); };
  const extra = d ? tables(d) : [];
  const getCsv = () => ({ header: ["Report", title, `${d.start} to ${d.end}`], rows: [[], ["Totals"], ...d.summary, ...extra.flatMap((t) => [[], [t.title], t.cols, ...t.rows])] });

  return (
    <>
      <PageHead title={title} sub={sub}>{d && <ExportBar name={kind + "-report"} getCsv={getCsv} />}</PageHead>
      <div className="range-bar no-print">
        <label>From<input className="input" type="date" value={range.start} max={range.end} onChange={(e) => setRange({ ...range, start: e.target.value })} /></label>
        <label>To<input className="input" type="date" value={range.end} min={range.start} onChange={(e) => setRange({ ...range, end: e.target.value })} /></label>
        <button className="btn primary" onClick={load}>Show report</button>
        <button className="btn ghost" onClick={() => { quick(1); setTimeout(load, 0); }}>Today</button>
        <button className="btn ghost" onClick={() => { quick(7); setTimeout(load, 0); }}>Last 7 days</button>
        <button className="btn ghost" onClick={() => { quick(30); setTimeout(load, 0); }}>Last 30 days</button>
      </div>
      {err && <Notice tone="error">{err}</Notice>}
      {!d && !err && <Spinner />}
      {d && (
        <div className="stack-gap">
          <PrintHeader title={title} sub={`${d.start} to ${d.end}`} />
          <div className="strip">{d.summary.map(([l, n]) => <div key={l} className="strip-item"><b>{n}</b><span>{l}</span></div>)}</div>
          {extra.map((t) => (
            <div key={t.title}>
              <h3 className="section">{t.title}</h3>
              <div className="panel">{t.rows.length === 0 ? <Empty text="Nothing in this period." /> : (
                <div className="scroll"><table className="table"><thead><tr>{t.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>)}</div>
            </div>))}
        </div>
      )}
    </>
  );
}
