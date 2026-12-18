import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { TabBar, isAdminUser, today, useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, ugx } from "../../components/ui";

// Money. Everyone sees their own day and closes it (cash counted against cash expected). The admin also sees the whole pharmacy, customer debts and supplier payments.
export default function Finance() {
  const { user } = useAuth();
  const admin = isAdminUser(user);
  const [tab, setTab] = useState("day");
  return (
    <>
      <PageHead title={admin ? "Finance" : "My day"} sub={admin ? "Daily takings by payment method, cash reconciliation, customer debts and supplier payments. Expenses are under Expenses." : "What you sold today by payment method, and the cash you must account for. Close your day when you hand over."} />
      {admin && <TabBar value={tab} onChange={setTab} tabs={[["day", "Daily takings"], ["debts", "Customer debts"], ["suppliers", "Supplier payments"], ["history", "Cash reconciliations"]]} />}
      {tab === "day" && <Day admin={admin} />}
      {admin && tab === "debts" && <Debts />}
      {admitodayn && tab === "suppliers" && <Suppliers />}
      {admin && tab === "history" && <History />}
    </>
  );
}

function Day({ admin }) {
  const [day, setDay] = useState(today());
  const [scope, setScope] = useState(admin ? "all" : "mine");
  const [d, setD] = useState(null);
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const m = useMsg();
  const load = () => { setD(null); api.get("/ph/cash/summary", { params: { day, scope } }).then((r) => setD(r.data)).catch((e) => m.bad(errMsg(e))); };
  useEffect(load, [day, scope]);
  const close = async () => {
    try { await api.post("/ph/cash/close", { day, scope, counted_cash: Number(counted), note: note || null }); m.ok("Day closed."); setCounted(""); setNote(""); load(); } catch (e) { m.bad(errMsg(e)); }
  };
  const cells = d && [["Sales", d.sales_count], ["Total sold", ugx(d.total)], ["Cash", ugx(d.by_method.cash)], ["Mobile money", ugx(d.by_method.mobile_money)], ["Card", ugx(d.by_method.card)], ["On credit", ugx(d.by_method.credit)], ["Discounts given", ugx(d.discounts)]];
  const diff = d && counted !== "" ? Number(counted) - d.expected_cash : null;
  return (
    <>
      {m.view}
      <div className="row" style={{ alignItems: "end", marginBottom: 12 }}>
        <Input label="Day" type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} />
        {admin && <Input label="Show"><select className="input" value={scope} onChange={(e) => setScope(e.target.value)}><option value="all">Whole pharmacy</option><option value="mine">Only my sales</option></select></Input>}
      </div>
      {!d ? <Spinner /> : (
        <>
          <div className="strip">{cells.map(([l, n]) => <div key={l} className="strip-item"><b>{n}</b><span>{l}</span></div>)}</div>
          <div className="panel pad" style={{ marginTop: 16 }}>
            <h3 style={{ marginTop: 0 }}>Cash reconciliation</h3>
            <p>Cash the system expects: <b>{ugx(d.expected_cash)}</b>{d.refunds_cash > 0 && <span className="sub"> (after {ugx(d.refunds_cash)} cash refunds)</span>}</p>
            {d.closed ? (
              <Notice tone={d.closed.status === "balanced" ? "success" : "error"}>Closed by {d.closed.recorded_by}: counted {ugx(d.closed.details.counted_cash)}, {d.closed.status === "balanced" ? "the cash balances." : `difference ${ugx(d.closed.details.difference)}.`}</Notice>
            ) : day !== today() && !admin ? <p className="sub">Only today can be closed.</p> : (
              <>
                <div className="grid2"><Input label="Cash actually counted (UGX)" type="number" min="0" step="any" value={counted} onChange={(e) => setCounted(e.target.value)} /><Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} /></div>
                {diff != null && <p>{Math.abs(diff) < 0.5 ? <Pill tone="green">Balances</Pill> : <Pill tone="coral">{diff < 0 ? "Short" : "Over"} by {ugx(Math.abs(diff))}</Pill>}</p>}
                <button className="btn primary" disabled={counted === ""} onClick={close}>Close the day</button>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}

function Debts() {
  const [rows, setRows] = useState(null);
  const [pay, setPay] = useState(null);
  const m = useMsg();
  const load = () => api.get("/ph/debts").then((r) => setRows(r.data)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); }, []);
  if (!rows) return <Spinner />;
  return (
    <>
      {m.view}
      <Notice>Credit (pay later) sales are made by the admin at the counter for registered customers. Record the money here when the customer pays.</Notice>
      <div className="panel">{rows.length === 0 ? <Empty text="No credit sales yet." /> : (
        <table className="table"><thead><tr><th>Customer</th><th>Phone</th><th>Credit sales</th><th>Paid</th><th>Balance</th><th /></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.customer_id}><td><b>{r.name}</b></td><td>{r.phone || "-"}</td><td>{ugx(r.credit_sales)}</td><td>{ugx(r.paid)}</td><td><b style={{ color: r.balance > 0 ? "var(--coral)" : undefined }}>{ugx(r.balance)}</b></td>
            <td className="row-actions">{r.balance > 0 && <button className="btn primary sm" onClick={() => setPay(r)}>Receive payment</button>}</td></tr>)}</tbody></table>)}</div>
      {pay && <PayDebt r={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); m.ok("Payment recorded."); load(); }} />}
    </>
  );
}

function PayDebt({ r, onClose, onDone }) {
  const [f, setF] = useState({ amount: r.balance, method: "cash", reference: "" });
  const [err, setErr] = useState("");
  const go = async (e) => { e.preventDefault(); try { await api.post("/ph/debts/pay", { customer_id: r.customer_id, amount: Number(f.amount), method: f.method, reference: f.reference || null }); onDone(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title={`Payment from ${r.name}`} onClose={onClose}>
      <form onSubmit={go}><p className="sub">Balance owed: {ugx(r.balance)}</p><div className="grid2">
        <Input label="Amount (UGX)" type="number" min="1" step="any" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
        <Input label="Paid by"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="cash">Cash</option><option value="mobile_money">Mobile money</option><option value="card">Card</option></select></Input>
        {f.method !== "cash" && <Input full label="Transaction reference" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} required />}</div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Record payment</button></div></form>
    </Modal>
  );
}

function Suppliers() {
  const [bal, setBal] = useState(null);
  const [sups, setSups] = useState([]);
  const [f, setF] = useState({ supplier_id: "", amount: "", method: "wallet", reference: "", purchase_ref: "", note: "" });
  const m = useMsg();
  const load = () => api.get("/ph/report/suppliers").then((r) => setBal(r.data.rows)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); api.get("/suppliers").then((r) => setSups(r.data)).catch(() => {}); }, []);
  const go = async (e) => {
    e.preventDefault();
    try { await api.post("/ph/supplier-payments", { ...f, supplier_id: Number(f.supplier_id), amount: Number(f.amount), reference: f.reference || null, purchase_ref: f.purchase_ref || null, note: f.note || null }); m.ok("Supplier payment recorded."); setF({ ...f, amount: "", reference: "", purchase_ref: "", note: "" }); load(); } catch (x) { m.bad(errMsg(x)); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      {m.view}
      <form className="panel pad" onSubmit={go}><h3 style={{ marginTop: 0 }}>Pay a supplier</h3><div className="grid2">
        <Input label="Supplier"><select className="input" required value={f.supplier_id} onChange={set("supplier_id")}><option value="">Choose…</option>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Input>
        <Input label="Amount (UGX)" type="number" min="1" step="any" required value={f.amount} onChange={set("amount")} />
        <Input label="Paid from"><select className="input" value={f.method} onChange={set("method")}><option value="wallet">Pharmacy wallet</option><option value="cash">Cash</option><option value="mobile_money">Mobile money</option><option value="card">Card</option><option value="bank">Bank</option></select></Input>
        {f.method !== "wallet" && <Input label="Transaction reference" required value={f.reference} onChange={set("reference")} />}
        <Input label="For invoice or delivery (optional)" value={f.purchase_ref} onChange={set("purchase_ref")} /><Input label="Note" value={f.note} onChange={set("note")} /></div>
        <button className="btn primary">Record payment</button></form>
      <h3 className="section">Supplier balances</h3>
      <div className="panel">{!bal ? <Spinner /> : bal.length === 0 ? <Empty text="No suppliers yet." /> : (
        <table className="table"><thead><tr><th>Supplier</th><th>Bought, not paid from wallet</th><th>Paid</th><th>Credit notes</th><th>Owing</th></tr></thead>
          <tbody>{bal.map((r) => <tr key={r.supplier}><td><b>{r.supplier}</b></td><td>{ugx(r.bought_on_credit)}</td><td>{ugx(r.paid)}</td><td>{ugx(r.credit_notes)}</td><td><b>{ugx(r.owing)}</b></td></tr>)}</tbody></table>)}</div>
    </>
  );
}

function History() {
  const [r, setR] = useState(null);
  const [start, setStart] = useState(today().slice(0, 8) + "01");
  const [end, setEnd] = useState(today());
  useEffect(() => { setR(null); api.get("/ph/report/cash", { params: { start, end } }).then((x) => setR(x.data)).catch(() => setR({ rows: [], columns: [] })); }, [start, end]);
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><Input label="From" type="date" value={start} onChange={(e) => setStart(e.target.value)} /><Input label="To" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      <div className="panel">{!r ? <Spinner /> : r.rows.length === 0 ? <Empty text="No closings in this period." /> : (
        <table className="table"><thead><tr>{r.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
          <tbody>{r.rows.map((x, i) => <tr key={i}>{r.columns.map((c) => <td key={c.key}>{c.kind === "money" ? ugx(x[c.key]) : x[c.key] || "-"}</td>)}</tr>)}</tbody></table>)}</div>
    </>
  );
}
