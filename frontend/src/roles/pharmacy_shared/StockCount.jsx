import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { isAdminUser, useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Notice, PageHead, Pill, Spinner, fmtStamp } from "../../components/ui";

// Physical stock-taking. The admin starts a count and approves it; sellers help by counting what is on the shelf. The differences are the stock discrepancy register.
export default function StockCount() {
  const { user } = useAuth();
  const admin = isAdminUser(user);
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const [cats, setCats] = useState([]);
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const m = useMsg();
  const load = () => api.get("/ph/stocktakes").then(async (r) => {
    setList(r.data);
    const cur = r.data.find((t) => t.status === "counting");
    setOpen(cur ? (await api.get(`/ph/stocktakes/${cur.id}`)).data : null);
  }).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); if (admin) api.get("/ph/categories").then((r) => setCats(r.data.map((c) => c.name))).catch(() => {}); }, []);
  const start = async () => { try { await api.post("/ph/stocktakes", { category: cat || null }); m.ok("Stock count started. Count each batch and enter the quantity."); load(); } catch (e) { m.bad(errMsg(e)); } };
  const save = async (l, v) => {
    if (v === "" || Number(v) < 0) return;
    try { const { data } = await api.put(`/ph/stocktakes/${open.id}/lines/${l.id}`, { counted_qty: Number(v) }); setOpen({ ...open, lines: open.lines.map((x) => (x.id === l.id ? { ...x, ...data } : x)) }); } catch (e) { m.bad(errMsg(e)); }
  };
  const finalize = async () => {
    if (!window.confirm("Approve this count? Every difference becomes a recorded stock adjustment.")) return;
    try { await api.post(`/ph/stocktakes/${open.id}/finalize`); m.ok("Stock count finalized and the differences were adjusted."); load(); } catch (e) { m.bad(errMsg(e)); }
  };
  const cancel = async () => { if (window.confirm("Cancel this count? Nothing is changed in stock.")) { try { await api.post(`/ph/stocktakes/${open.id}/cancel`); load(); } catch (e) { m.bad(errMsg(e)); } } };
  if (!list) return <Spinner />;
  const lines = (open?.lines || []).filter((l) => `${l.product_name} ${l.stock_no} ${l.batch_no || ""}`.toLowerCase().includes(q.toLowerCase()));
  const done = open ? open.lines.filter((l) => l.counted_qty != null).length : 0;
  const diffs = open ? open.lines.filter((l) => l.counted_qty != null && l.variance !== 0).length : 0;
  return (
    <>
      <PageHead title="Stock count" sub="Count what is physically on the shelf and enter it. The system shows the difference from what it expects; the admin approves the count to correct stock." />
      {m.view}
      {!open ? (
        <div className="panel pad">
          {admin ? (
            <div className="row" style={{ alignItems: "end" }}>
              <Input label="Count which category?"><select className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All stock</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></Input>
              <button className="btn primary" onClick={start}>Start a stock count</button></div>
          ) : <p className="sub">There is no stock count in progress. The pharmacy admin starts one and you will be told.</p>}
        </div>
      ) : (
        <>
          <Notice>{open.ref_no} · {open.scope} · started by {open.started_by}. Counted {done} of {open.lines.length} batches, {diffs} with a difference. Sales made during the count change the system quantity, so finish quickly.</Notice>
          <div className="toolbar"><input className="input search" placeholder="Search medicine, stock ID or batch" value={q} onChange={(e) => setQ(e.target.value)} />
            {admin && <><button className="btn primary" onClick={finalize} disabled={done === 0}>Approve count</button><button className="btn ghost" onClick={cancel}>Cancel count</button></>}</div>
          <div className="panel"><div className="scroll"><table className="table"><thead><tr><th>Medicine</th><th>Stock ID</th><th>Batch</th><th>System</th><th style={{ width: 130 }}>Counted</th><th>Difference</th></tr></thead>
            <tbody>{lines.map((l) => (
              <tr key={l.id}><td><b>{l.product_name}</b></td><td>{l.stock_no}</td><td>{l.batch_no || "-"}</td><td>{l.system_qty}</td>
                <td><input className="input" type="number" min="0" step="any" defaultValue={l.counted_qty ?? ""} onBlur={(e) => e.target.value !== String(l.counted_qty ?? "") && save(l, e.target.value)} /></td>
                <td>{l.variance == null ? <span className="sub">Not counted</span> : l.variance === 0 ? <Pill tone="green">Matches</Pill> : <Pill tone="coral">{l.variance > 0 ? "+" : ""}{l.variance}</Pill>}</td></tr>))}</tbody></table></div></div>
        </>
      )}
      <h3 className="section">Previous counts</h3>
      <div className="panel">{list.filter((t) => t.status === "finalized").length === 0 ? <Empty text="No finished counts yet." /> : (
        <table className="table"><thead><tr><th>Count</th><th>Scope</th><th>Batches counted</th><th>Differences</th><th>Finalized</th></tr></thead>
          <tbody>{list.filter((t) => t.status === "finalized").map((t) => <tr key={t.id}><td><b>{t.ref_no}</b></td><td>{t.scope}</td><td>{t.lines_counted}/{t.lines_total}</td><td>{t.discrepancies}</td><td className="sub">{t.finalized_by} · {fmtStamp(t.finalized_at)}</td></tr>)}</tbody></table>)}</div>
    </>
  );
}
