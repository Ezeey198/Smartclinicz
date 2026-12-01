import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { isAdminUser, useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, fmtStamp, label, ugx } from "../../components/ui";

const STATUS = { awaiting_approval: ["amber", "Waiting for the admin"], approved: ["green", "Approved"], rejected: ["coral", "Rejected"] };
const INSPECT = { good: ["green", "Passed inspection"], damaged: ["coral", "Damaged"], expired: ["coral", "Expired"] };

// Returns and refunds. The seller receives the request and inspects the medicine; it goes back on the shelf, and any refund is paid, only when the admin approves.
export default function Returns() {
  const { user } = useAuth();
  const admin = isAdminUser(user);
  const [rows, setRows] = useState(null);
  const [modal, setModal] = useState(null);
  const [note, setNote] = useState("");
  const m = useMsg();
  const load = () => api.get("/ph/returns").then((r) => setRows(r.data)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); }, []);
  const decide = async (r, ok) => {
    try { await api.post(`/ph/returns/${r.id}/${ok ? "approve" : "reject"}`, { note }); setNote(""); setModal(null); m.ok(`${r.ref_no} ${ok ? "approved" : "rejected"}.`); load(); } catch (x) { m.bad(errMsg(x)); }
  };
  if (!rows) return <Spinner />;
  const pending = rows.filter((r) => r.status === "awaiting_approval").length;
  return (
    <>
      <PageHead title="Returns and refunds" sub="A returned medicine goes back into stock only if it passes inspection and the admin approves. Damaged or expired returns are never put back on the shelf.">
        <button className="btn primary" onClick={() => setModal({ type: "new" })}><Plus size={16} />{admin ? "Record a return" : "Request a return"}</button></PageHead>
      {m.view}
      {admin && pending > 0 && <Notice>{pending} return{pending > 1 ? "s are" : " is"} waiting for your approval.</Notice>}
      <div className="panel">{rows.length === 0 ? <Empty text="No returns yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Return</th><th>Medicine</th><th>Qty</th><th>Reason</th><th>Inspection</th><th>Refund</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td><b>{r.ref_no}</b><div className="sub">{fmtStamp(r.created_at)} · {r.recorded_by}{r.customer_name ? ` · ${r.customer_name}` : ""}</div></td><td>{r.product_name}<div className="sub">{r.stock_no || ""}</div></td><td>{r.quantity}</td><td>{r.reason}</td>
              <td><Pill tone={INSPECT[r.inspection][0]}>{INSPECT[r.inspection][1]}</Pill>{r.inspection_note && <div className="sub">{r.inspection_note}</div>}</td>
              <td>{r.refund_amount ? `${ugx(r.refund_amount)} (${label(r.refund_method)})` : "-"}</td>
              <td><Pill tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Pill>{r.decision_note && <div className="sub">{r.decided_by}: {r.decision_note}</div>}</td>
              <td className="row-actions">{admin && r.status === "awaiting_approval" && <button className="btn primary sm" onClick={() => { setNote(""); setModal({ type: "decide", r }); }}>Review</button>}</td></tr>))}</tbody></table></div>)}</div>
      {modal?.type === "new" && <ReturnForm admin={admin} onClose={() => setModal(null)} onDone={(t) => { setModal(null); m.ok(t); load(); }} />}
      {modal?.type === "decide" && (
        <Modal title={`Review ${modal.r.ref_no}`} onClose={() => setModal(null)}>
          <p><b>{modal.r.quantity} {modal.r.product_name}</b> returned. Reason: {modal.r.reason}.</p>
          <p className="sub">Inspection: <b>{INSPECT[modal.r.inspection][1]}</b>. {modal.r.inspection === "good" ? `Approving puts it back into ${modal.r.stock_no || "its batch"}.` : "Approving records it as removed; it does not go back into stock."} {modal.r.refund_amount ? `A refund of ${ugx(modal.r.refund_amount)} is paid out of the pharmacy wallet.` : ""}</p>
          <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="modal-foot"><button className="btn ghost" onClick={() => decide(modal.r, false)}>Reject</button><button className="btn primary" onClick={() => decide(modal.r, true)}>Approve</button></div>
        </Modal>)}
    </>
  );
}

function ReturnForm({ admin, onClose, onDone }) {
  const [sales, setSales] = useState([]);
  const [q, setQ] = useState("");
  const [sale, setSale] = useState(null);
  const [f, setF] = useState({ product_id: "", quantity: "", reason: "", inspection: "good", inspection_note: "", refund_amount: "", refund_method: "cash" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/pharmacy/sales", { params: { scope: admin ? "all" : "mine" } }).then((r) => setSales(r.data.filter((s) => s.status === "completed"))).catch((e) => setErr(errMsg(e))); }, []);
  const pick = async (id) => { setErr(""); try { setSale((await api.get(`/pharmacy/sales/${id}`)).data); setF({ ...f, product_id: "" }); } catch (x) { setErr(errMsg(x)); } };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const line = sale && sale.lines.find((l) => String(l.product_id) === String(f.product_id));
  const suggested = line && f.quantity ? Number(f.quantity) * line.unit_price : null;
  const found = sales.filter((s) => !q.trim() || `${s.receipt_no} ${s.customer_name || ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 15);
  const submit = async (e) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const refund = f.refund_amount === "" ? 0 : Number(f.refund_amount);
      await api.post("/ph/returns", { sale_id: sale.id, product_id: Number(f.product_id), quantity: Number(f.quantity), reason: f.reason, inspection: f.inspection, inspection_note: f.inspection_note || null, refund_amount: refund, refund_method: refund > 0 ? f.refund_method : null });
      onDone(admin ? "Return recorded and approved." : "Return recorded. It goes back on the shelf, and any refund is paid, only after the pharmacy admin approves.");
    } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  const uniq = sale ? sale.lines.filter((l, i, a) => a.findIndex((x) => x.product_id === l.product_id) === i) : [];
  return (
    <Modal title={admin ? "Record a return" : "Request a return"} onClose={onClose} wide>
      <form onSubmit={submit}>
        {!sale ? (
          <>
            <Input label="Find the sale (receipt number or customer)" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="panel" style={{ maxHeight: 260, overflowY: "auto" }}>{found.length === 0 ? <Empty text="No sale found." /> : (
              <table className="table"><tbody>{found.map((s) => <tr key={s.id} className="click" onClick={() => pick(s.id)}><td><b>{s.receipt_no}</b></td><td className="sub">{fmtStamp(s.created_at)}</td><td>{s.customer_name || "Walk-in"}</td><td>{ugx(s.total)}</td></tr>)}</tbody></table>)}</div>
          </>
        ) : (
          <>
            <p><b>{sale.receipt_no}</b> · {fmtStamp(sale.created_at)} <button type="button" className="btn ghost sm" onClick={() => setSale(null)}>Change sale</button></p>
            <div className="grid2">
              <Input label="Medicine returned"><select className="input" required value={f.product_id} onChange={set("product_id")}><option value="">Choose…</option>{uniq.map((l) => <option key={l.product_id} value={l.product_id}>{l.product_name}</option>)}</select></Input>
              <Input label="Quantity returned" type="number" min="0" step="any" required value={f.quantity} onChange={set("quantity")} />
              <Input full label="Reason for the return" required minLength={3} value={f.reason} onChange={set("reason")} />
              <Input label="Inspection result"><select className="input" value={f.inspection} onChange={set("inspection")}><option value="good">Good: sealed, in date, fit to sell again</option><option value="damaged">Damaged: not fit to sell</option><option value="expired">Expired</option></select></Input>
              <Input label="Inspection notes" value={f.inspection_note} onChange={set("inspection_note")} />
              <Input label={`Refund (UGX), if any${suggested ? ` · paid for these: ${ugx(suggested)}` : ""}`} type="number" min="0" step="any" value={f.refund_amount} onChange={set("refund_amount")} />
              {Number(f.refund_amount) > 0 && <Input label="Refund paid by"><select className="input" value={f.refund_method} onChange={set("refund_method")}><option value="cash">Cash</option><option value="mobile_money">Mobile money</option><option value="card">Card</option></select></Input>}
            </div>
          </>
        )}
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !sale || !f.product_id || !f.quantity || f.reason.trim().length < 3}>{busy ? "Saving…" : admin ? "Record return" : "Send for approval"}</button></div>
      </form>
    </Modal>
  );
}
