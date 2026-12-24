import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, money } from "../../components/ui";

// The clinic admin decides what staff ask for: stock the pharmacist needs (approve and buy it), refunds and payroll sheets the accountant prepares. Nothing is bought or paid out until it is approved here.
function BuyModal({ req, suppliers, onClose, onDone }) {
  const [f, setF] = useState({ supplier_id: suppliers[0]?.id || "", quantity: req.quantity, unit_cost: "", pay_from_wallet: true });
  const [err, setErr] = useState("");
  const total = (Number(f.quantity) || 0) * (Number(f.unit_cost) || 0);
  const submit = async (e) => { e.preventDefault(); setErr(""); try { await api.post(`/stock_requests/${req.id}/buy`, { ...f, supplier_id: Number(f.supplier_id), quantity: Number(f.quantity), unit_cost: Number(f.unit_cost) }); onDone(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title={`Approve and buy: ${req.item_name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="hint" style={{ marginTop: 0 }}>Asked for by {req.recorded_by}: {req.quantity} {req.unit || ""}{req.reason ? ` · ${req.reason}` : ""}. This makes a purchase order with the supplier. The pharmacist receives the delivery when it arrives.</p>
        {suppliers.length === 0 ? <Notice tone="error">There is no supplier yet. Add one under Purchases and suppliers first.</Notice> : (
          <div className="grid2">
            <Input label="Supplier"><select className="input" value={f.supplier_id} onChange={(e) => setF({ ...f, supplier_id: e.target.value })} required>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Input>
            <Input label="Quantity to buy" type="number" min="0" step="any" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} required />
            <Input label="Price of one unit (UGX)" type="number" min="0" step="any" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} required />
            <Input label="Total"><div style={{ padding: "10px 0", fontWeight: 700 }}>UGX {money(total)}</div></Input>
          </div>)}
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}><input type="checkbox" checked={f.pay_from_wallet} onChange={(e) => setF({ ...f, pay_from_wallet: e.target.checked })} />Pay now from the clinic wallet</label>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={suppliers.length === 0}>Approve and buy</button></div>
      </form>
    </Modal>
  );
}

export default function Approvals() {
  const [refunds, setRefunds] = useState(null);
  const [sheets, setSheets] = useState(null);
  const [msg, setMsg] = useState(null);
  const [stock, setStock] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [buy, setBuy] = useState(null);
  const load = () => {
    api.get("/stock_requests").then((r) => setStock(r.data)).catch(() => setStock([]));
    api.get("/pharm/suppliers").then((r) => setSuppliers(r.data)).catch(() => {}); api.get("/refunds").then((r) => setRefunds(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) })); api.get("/payroll_sheets").then((r) => setSheets(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) })); };
  useEffect(load, []);
  const act = (url, body, ok) => api.post(url, body).then(() => { setMsg({ tone: "success", text: ok }); load(); }).catch((e) => setMsg({ tone: "error", text: errMsg(e) }));
  if (!refunds || !sheets || !stock) return <Spinner />;
  const rf = refunds.filter((r) => r.status === "requested"), sh = sheets.filter((s) => s.status === "draft");
  return (
    <>
      <PageHead title="Approvals" sub="Refunds and payroll sheets wait here for your decision. The accountant can only pay them after you approve." />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <h3 className="section">Stock requests</h3>
      <div className="panel">{stock.filter((r) => r.status === "requested").length === 0 ? <Empty text="No stock requests are waiting." /> : (
        <table className="table"><thead><tr><th>Asked</th><th>Item</th><th>Quantity</th><th>Urgency</th><th>Reason</th><th>Asked by</th><th /></tr></thead>
          <tbody>{stock.filter((r) => r.status === "requested").map((r) => <tr key={r.id}><td className="sub">{new Date(r.created_at + "Z").toLocaleDateString()}</td><td><b>{r.item_name}</b></td><td>{r.quantity} {r.unit}</td>
            <td><Pill tone={r.urgency === "urgent" ? "coral" : "gray"}>{r.urgency}</Pill></td><td>{r.reason}</td><td>{r.recorded_by}</td>
            <td className="row-actions"><button className="btn sm primary" onClick={() => setBuy(r)}>Approve and buy</button>
              <button className="btn sm ghost" onClick={() => { const note = window.prompt("Why is it declined? (the pharmacist will see this)", ""); if (note !== null) act(`/stock_requests/${r.id}/reject`, { note }, "Request declined."); }}>Decline</button></td></tr>)}</tbody></table>)}</div>
      {stock.filter((r) => r.status === "bought").length > 0 && <p className="hint">Bought and waiting for delivery: {stock.filter((r) => r.status === "bought").map((r) => `${r.item_name} (${r.purchase_ref})`).join(", ")}.</p>}
      {buy && <BuyModal req={buy} suppliers={suppliers} onClose={() => setBuy(null)} onDone={() => { setBuy(null); setMsg({ tone: "success", text: "Approved and bought. The pharmacist was told." }); load(); }} />}
      <h3 className="section">Refunds to approve</h3>
      <div className="panel">{rf.length === 0 ? <Empty text="No refunds are waiting." /> : (
        <table className="table"><thead><tr><th>Invoice</th><th>Patient</th><th>Amount</th><th>Reason</th><th>Asked by</th><th /></tr></thead>
          <tbody>{rf.map((r) => <tr key={r.id}><td><b>{r.invoice_no}</b></td><td>{r.patient_name}</td><td>{money(r.amount)}</td><td>{r.reason}</td><td>{r.recorded_by}</td>
            <td className="row-actions"><button className="btn sm primary" onClick={() => act(`/refunds/${r.id}/decide`, { status: "approved" }, "Refund approved.")}>Approve</button><button className="btn sm ghost" onClick={() => act(`/refunds/${r.id}/decide`, { status: "rejected" }, "Refund rejected.")}>Reject</button></td></tr>)}</tbody></table>)}</div>
      <h3 className="section">Payroll to authorize</h3>
      <div className="panel">{sh.length === 0 ? <Empty text="No payroll sheets are waiting." /> : (
        <table className="table"><thead><tr><th>Month</th><th>Staff member</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Net pay</th><th>Prepared by</th><th /></tr></thead>
          <tbody>{sh.map((s) => <tr key={s.id}><td><b>{s.month}</b></td><td>{s.staff_name}</td><td>{money(s.basic)}</td><td>{money(s.allowances)}</td><td>{money(s.deductions)}</td><td><b>{money(s.net)}</b></td><td>{s.recorded_by}</td>
            <td className="row-actions"><button className="btn sm primary" onClick={() => act(`/payroll_sheets/${s.id}/authorize`, {}, "Payroll authorized.")}>Authorize</button></td></tr>)}</tbody></table>)}</div>
      <h3 className="section">Authorized, not yet paid</h3>
      <div className="panel">{sheets.filter((s) => s.status === "authorized").length === 0 ? <Empty text="Nothing is waiting for payment." /> : (
        <table className="table"><tbody>{sheets.filter((s) => s.status === "authorized").map((s) => <tr key={s.id}><td><b>{s.month}</b></td><td>{s.staff_name}</td><td>{money(s.net)}</td><td><Pill tone="blue">authorized by {s.authorized_by}</Pill></td>
          <td className="row-actions"><button className="btn sm ghost" onClick={() => act(`/payroll_sheets/${s.id}/return`, {}, "Returned to the accountant.")}>Return</button></td></tr>)}</tbody></table>)}</div>
    </>
  );
}
