import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { Empty, Input, Modal, Notice, Pill, Spinner, fmtStamp, label, ugx } from "../ui";

export function AddBatchModal({ product, onClose, onDone }) {
  const [f, setF] = useState({ batch_no: "", mfg_date: "", expiry_date: "", location: product.location || "", quantity: "", cost_price: product.buying_price ?? "" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    try { await api.post(`/pharmacy/products/${product.id}/batches`, { ...f, batch_no: f.batch_no.trim(), quantity: Number(f.quantity), cost_price: Number(f.cost_price || 0), mfg_date: f.mfg_date || null, expiry_date: f.expiry_date || null }); onDone(); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <Modal title={`Add stock · ${product.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="grid2">
          <Input label="Quantity" type="number" min="0" step="any" value={f.quantity} onChange={set("quantity")} required />
          <Input label="Cost price per unit (UGX)" type="number" min="0" step="any" value={f.cost_price} onChange={set("cost_price")} />
          <Input label="Batch number" value={f.batch_no} onChange={set("batch_no")} required hint="Type it exactly as printed on the pack." />
          <Input label="Storage location" value={f.location} onChange={set("location")} />
          <Input label="Manufacturing date" type="date" value={f.mfg_date} onChange={set("mfg_date")} />
          <Input label="Expiry date" type="date" value={f.expiry_date} onChange={set("expiry_date")} required />
        </div>
        <Notice>For stock that came from a supplier, use Purchases so the supplier and cost are recorded. This is for opening stock. A Stock ID is made automatically; the batch number is the one you type from the pack.</Notice>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Add to stock</button></div>
      </form>
    </Modal>
  );
}

export function BatchesModal({ product, onClose, onChanged }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const load = () => api.get(`/pharmacy/products/${product.id}/batches`).then((r) => setRows(r.data)).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); }, []);
  const today = new Date().toISOString().slice(0, 10);
  const adjust = async (b) => {
    const q = window.prompt(`Counted quantity for ${b.stock_no || "this batch"} (batch ${b.batch_no || "no number"})? Now ${b.quantity}.`, String(b.quantity));
    if (q === null || q === "" || Number.isNaN(Number(q)) || Number(q) < 0) return;
    const reason = window.prompt("Why is it being changed? (for example: stock count, breakage, expired)", "Stock count");
    if (!reason || reason.trim().length < 3) return;
    try { await api.post(`/pharmacy/batches/${b.id}/adjust`, { quantity: Number(q), reason }); await load(); onChanged(); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <Modal title={`Batches · ${product.name}`} onClose={onClose} wide>
      {err && <Notice tone="error">{err}</Notice>}
      {!rows ? <Spinner /> : rows.length === 0 ? <Empty text="No stock batches yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Stock ID</th><th>Batch</th><th>Expiry</th><th>Quantity</th><th>Cost price</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((b) => (
            <tr key={b.id}><td><b>{b.stock_no}</b><div className="sub">{b.location || ""}</div></td><td>{b.batch_no || "-"}</td>
              <td style={{ color: b.expiry_date && b.expiry_date < today ? "var(--coral)" : undefined }}>{b.expiry_date || "-"}{b.expiry_date && b.expiry_date < today && " (expired)"}</td>
              <td>{b.quantity}</td><td>{ugx(b.cost_price)}</td><td>{(b.status || "usable") === "usable" ? <Pill tone="green">Usable</Pill> : <Pill tone="coral">{label(b.status)}</Pill>}</td>
              <td className="row-actions"><button className="btn ghost sm" onClick={() => adjust(b)}>Correct quantity</button></td></tr>))}</tbody></table></div>
      )}
    </Modal>
  );
}

// The stock card: everything received, sold, returned and adjusted for one medicine.
export function StockCardModal({ product, onClose }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api.get(`/ph/stockcard/${product.id}`).then((r) => setD(r.data)).catch((e) => setErr(errMsg(e))); }, []);
  return (
    <Modal title={`Stock card · ${product.name}`} onClose={onClose} wide>
      {err && <Notice tone="error">{err}</Notice>}
      {!d ? !err && <Spinner /> : d.rows.length === 0 ? <Empty text="No stock movements yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>When</th><th>Stock ID</th><th>Movement</th><th>Change</th><th>Balance after</th><th>Reason</th><th>By</th></tr></thead>
          <tbody>{d.rows.map((x) => <tr key={x.id}><td className="sub">{fmtStamp(x.created_at)}</td><td>{x.stock_no || "-"}</td><td><Pill tone={x.change < 0 ? "coral" : x.change > 0 ? "green" : "gray"}>{label(x.kind)}</Pill></td>
            <td><b>{x.change > 0 ? "+" : ""}{x.change}</b></td><td>{x.after}</td><td className="sub">{x.reason}</td><td>{x.user_name}</td></tr>)}</tbody></table></div>
      )}
    </Modal>
  );
}
