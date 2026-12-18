import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import { useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, ugx } from "../../components/ui";

const TONE = { ordered: "amber", partial: "blue", received: "green", cancelled: "gray" };

export default function Orders() {
  const [rows, setRows] = useState(null);
  const [modal, setModal] = useState(null);
  const m = useMsg();
  const load = () => api.get("/ph/orders").then((r) => setRows(r.data)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); }, []);
  const cancel = async (o) => { if (window.confirm(`Cancel order ${o.ref_no}?`)) { try { await api.post(`/ph/orders/${o.id}/cancel`); m.ok("Order cancelled."); load(); } catch (e) { m.bad(errMsg(e)); } } };
  if (!rows) return <Spinner />;
  return (
    <>
      <PageHead title="Purchase orders" sub="Order medicines from a supplier. When the delivery arrives, check it line by line (quantity, batch number and expiry date); the stock goes in then.">
        <button className="btn primary" onClick={() => setModal({ type: "new" })}><Plus size={16} />New order</button></PageHead>
      {m.view}
      <div className="panel">{rows.length === 0 ? <Empty text="No purchase orders yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Order</th><th>Supplier</th><th>Items</th><th>Total</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((o) => (
            <tr key={o.id}><td><b>{o.ref_no}</b><div className="sub">{o.purchase_date} · {o.created_by}</div></td><td>{o.supplier_name}</td>
              <td className="sub">{o.lines.map((l) => `${l.product_name} ${l.qty_received}/${l.qty_ordered}`).join("; ")}</td><td>{ugx(o.total)}</td><td><Pill tone={TONE[o.status]}>{o.status[0].toUpperCase() + o.status.slice(1)}</Pill></td>
              <td className="row-actions">{["ordered", "partial"].includes(o.status) && <button className="btn primary sm" onClick={() => setModal({ type: "receive", o })}>Receive delivery</button>}
                {o.status === "ordered" && <button className="btn ghost sm" onClick={() => cancel(o)}>Cancel</button>}</td></tr>))}</tbody></table></div>)}</div>
      {modal?.type === "new" && <NewOrder onClose={() => setModal(null)} onDone={() => { setModal(null); m.ok("Order created."); load(); }} />}
      {modal?.type === "receive" && <Receive o={modal.o} onClose={() => setModal(null)} onDone={() => { setModal(null); m.ok("Delivery received and the stock was added."); load(); }} />}
    </>
  );
}

function NewOrder({ onClose, onDone }) {
  const [products, setProducts] = useState([]);
  const [sups, setSups] = useState([]);
  const [sup, setSup] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([{ product_id: "", quantity: "", unit_cost: "" }]);
  const [err, setErr] = useState("");
  useEffect(() => { api.get("/pharmacy/stock").then((r) => setProducts(r.data)); api.get("/suppliers").then((r) => setSups(r.data)); }, []);
  const upd = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v, ...(k === "product_id" && !l.unit_cost ? { unit_cost: products.find((p) => String(p.id) === v)?.buying_price ?? "" } : {}) } : l)));
  const fill = async () => {
    const low = (await api.get("/ph/reorder")).data;
    if (low.length === 0) return setErr("Nothing is at its reorder level.");
    setErr(""); setLines(low.map((p) => ({ product_id: String(p.id), quantity: String(Math.max(1, (p.reorder_level || 0) * 2 - p.stock)), unit_cost: p.buying_price ?? "" })));
  };
  const valid = lines.filter((l) => l.product_id && Number(l.quantity) > 0);
  const total = valid.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_cost || 0), 0);
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    try { await api.post("/ph/orders", { supplier_id: Number(sup), notes: notes || null, lines: valid.map((l) => ({ product_id: Number(l.product_id), quantity: Number(l.quantity), unit_cost: Number(l.unit_cost || 0) })) }); onDone(); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <Modal title="New purchase order" onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="grid2"><Input label="Supplier"><select className="input" required value={sup} onChange={(e) => setSup(e.target.value)}><option value="">Choose a supplier…</option>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Input><Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <p className="group-title">Medicines to order <button type="button" className="btn ghost sm" onClick={fill}>Fill from low stock</button></p>
        {lines.map((l, i) => (
          <div className="line pline" key={i}>
            <select className="input" style={{ flex: "2 1 220px" }} value={l.product_id} onChange={(e) => upd(i, "product_id", e.target.value)}><option value="">Choose a product…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stock} in stock)</option>)}</select>
            <input className="input" type="number" min="0" step="any" placeholder="Quantity" value={l.quantity} onChange={(e) => upd(i, "quantity", e.target.value)} />
            <input className="input" type="number" min="0" step="any" placeholder="Unit cost" value={l.unit_cost} onChange={(e) => upd(i, "unit_cost", e.target.value)} /></div>))}
        <button type="button" className="btn ghost sm" onClick={() => setLines([...lines, { product_id: "", quantity: "", unit_cost: "" }])}>+ Add another medicine</button>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!sup || valid.length === 0}>Create order ({ugx(total)})</button></div>
      </form>
    </Modal>
  );
}

function Receive({ o, onClose, onDone }) {
  const [inv, setInv] = useState(o.supplier_invoice || "");
  const [wallet, setWallet] = useState("no");
  const [rows, setRows] = useState(o.lines.filter((l) => l.qty_received < l.qty_ordered).map((l) => ({ line_id: l.id, name: l.product_name, left: l.qty_ordered - l.qty_received, quantity: String(l.qty_ordered - l.qty_received), batch_no: "", mfg_date: "", expiry_date: "" })));
  const [err, setErr] = useState("");
  const upd = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    try { await api.post(`/ph/orders/${o.id}/receive`, { supplier_invoice: inv || null, pay_from_wallet: wallet === "yes", lines: rows.map((r) => ({ line_id: r.line_id, quantity: Number(r.quantity || 0), batch_no: r.batch_no.trim() || null, mfg_date: r.mfg_date || null, expiry_date: r.expiry_date || null })) }); onDone(); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <Modal title={`Receive delivery · ${o.ref_no}`} onClose={onClose} wide="xl">
      <form onSubmit={submit}>
        <Notice>Check each item against the delivery note. Enter 0 for an item that did not arrive. Type the batch number from the pack for every item you receive; the expiry date must not have passed.</Notice>
        <div className="scroll"><table className="table"><thead><tr><th>Medicine</th><th>Still to come</th><th>Received</th><th>Batch no.</th><th>Made</th><th>Expires</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.line_id}><td><b>{r.name}</b></td><td>{r.left}</td><td><input className="input" type="number" min="0" max={r.left} step="any" value={r.quantity} onChange={(e) => upd(i, "quantity", e.target.value)} style={{ width: 90 }} /></td>
              <td><input className="input" value={r.batch_no} onChange={(e) => upd(i, "batch_no", e.target.value)} style={{ width: 120 }} /></td><td><input className="input" type="date" value={r.mfg_date} onChange={(e) => upd(i, "mfg_date", e.target.value)} /></td>
              <td><input className="input" type="date" value={r.expiry_date} onChange={(e) => upd(i, "expiry_date", e.target.value)} /></td></tr>))}</tbody></table></div>
        <div className="grid2" style={{ marginTop: 14 }}>
          <Input label="Supplier's invoice number" value={inv} onChange={(e) => setInv(e.target.value)} />
          <Input label="Pay the supplier from the pharmacy wallet?"><select className="input" value={wallet} onChange={(e) => setWallet(e.target.value)}><option value="no">No, pay later or another way</option><option value="yes">Yes, take the cost from the wallet</option></select></Input></div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Receive and add to stock</button></div>
      </form>
    </Modal>
  );
}
