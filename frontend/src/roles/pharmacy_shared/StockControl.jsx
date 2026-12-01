import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { TabBar, useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, fmtStamp, label } from "../../components/ui";

// Stock control for the admin: batches (separate quarantined and recalled stock) and the disposal register for expired, damaged and lost medicine.
export default function StockControl() {
  const [tab, setTab] = useState("batches");
  const [batches, setBatches] = useState(null);
  const [disp, setDisp] = useState(null);
  const [q, setQ] = useState("");
  const [modal, setModal] = useState(null);
  const m = useMsg();
  const load = () => { api.get("/ph/batches").then((r) => setBatches(r.data)).catch((e) => m.bad(errMsg(e))); api.get("/ph/disposals").then((r) => setDisp(r.data)).catch(() => {}); };
  useEffect(() => { load(); }, []);
  if (!batches || !disp) return <Spinner />;
  const held = batches.filter((b) => (b.status || "usable") !== "usable");
  const shown = batches.filter((b) => (tab === "held" ? (b.status || "usable") !== "usable" : tab === "expired" ? b.expired : true)).filter((b) => `${b.product_name} ${b.stock_no} ${b.batch_no || ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title="Stock control" sub="Expired, recalled, damaged or quarantined medicine must be separated from usable stock. Held and expired batches are never sold." />
      {m.view}
      <TabBar value={tab} onChange={setTab} tabs={[["batches", "All batches"], ["expired", "Expired", batches.filter((b) => b.expired).length], ["held", "Quarantine and recall", held.length], ["disposals", "Disposal register"]]} />
      {tab !== "disposals" ? (
        <>
          <div className="toolbar"><input className="input search" placeholder="Search medicine, stock ID or batch" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="panel">{shown.length === 0 ? <Empty text="Nothing here." /> : (
            <div className="scroll"><table className="table"><thead><tr><th>Medicine</th><th>Stock ID</th><th>Batch</th><th>Expiry</th><th>Quantity</th><th>Status</th><th /></tr></thead>
              <tbody>{shown.map((b) => (
                <tr key={b.id}><td><b>{b.product_name}</b><div className="sub">{b.location || ""}</div></td><td>{b.stock_no}</td><td>{b.batch_no || "-"}</td>
                  <td>{b.expiry_date || "-"} {b.expired ? <Pill tone="coral">Expired</Pill> : b.days_left != null && b.days_left <= 90 ? <Pill tone="amber">{b.days_left} days</Pill> : null}</td><td>{b.quantity}</td>
                  <td>{(b.status || "usable") === "usable" ? <Pill tone="green">Usable</Pill> : <><Pill tone="coral">{label(b.status)}</Pill><div className="sub">{b.status_note}</div></>}</td>
                  <td className="row-actions">
                    {(b.status || "usable") === "usable" ? <><button className="btn ghost sm" onClick={() => setModal({ type: "status", b, status: "quarantined" })}>Quarantine</button><button className="btn ghost sm" onClick={() => setModal({ type: "status", b, status: "recalled" })}>Recall</button></>
                      : <button className="btn ghost sm" onClick={() => setModal({ type: "status", b, status: "usable" })}>Release</button>}
                    <button className="btn danger sm" onClick={() => setModal({ type: "dispose", b })}>Remove</button></td></tr>))}</tbody></table></div>)}</div>
        </>
      ) : (
        <div className="panel">{disp.length === 0 ? <Empty text="Nothing has been removed from stock yet." /> : (
          <div className="scroll"><table className="table"><thead><tr><th>Record</th><th>When</th><th>Medicine</th><th>Batch</th><th>Qty</th><th>Expiry</th><th>Reason</th><th>Disposal</th><th>By</th></tr></thead>
            <tbody>{disp.map((d) => <tr key={d.id}><td><b>{d.ref_no}</b></td><td className="sub">{fmtStamp(d.created_at)}</td><td>{d.item_name}</td><td>{d.stock_no} {d.batch_no}</td><td>{d.quantity}</td><td>{d.expiry_date || "-"}</td><td><Pill tone="coral">{label(d.reason)}</Pill></td><td>{d.method}{d.notes && <div className="sub">{d.notes}</div>}</td><td>{d.disposed_by}</td></tr>)}</tbody></table></div>)}</div>
      )}
      {modal?.type === "status" && <StatusModal {...modal} onClose={() => setModal(null)} onDone={(t) => { setModal(null); m.ok(t); load(); }} />}
      {modal?.type === "dispose" && <DisposeModal b={modal.b} onClose={() => setModal(null)} onDone={() => { setModal(null); m.ok("Removed from stock and recorded."); load(); }} />}
    </>
  );
}

function StatusModal({ b, status, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const go = async () => { try { await api.post(`/ph/batches/${b.id}/status`, { status, note }); onDone(`${b.stock_no} is now ${status}.`); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title={`${status === "usable" ? "Release" : label(status)} · ${b.product_name} (${b.stock_no})`} onClose={onClose}>
      <p className="sub">{status === "usable" ? "The batch becomes usable and can be sold again." : "The batch is kept apart and cannot be sold until it is released."}</p>
      <Input label="Reason" value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <Notice tone="error">{err}</Notice>}
      <div className="modal-foot"><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={note.trim().length < 3} onClick={go}>Confirm</button></div>
    </Modal>
  );
}

function DisposeModal({ b, onClose, onDone }) {
  const [f, setF] = useState({ quantity: b.quantity, reason: b.expired ? "expired" : "damaged", method: "", notes: "" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => { e.preventDefault(); try { await api.post("/ph/disposals", { batch_id: b.id, quantity: Number(f.quantity), reason: f.reason, method: f.method, notes: f.notes || null }); onDone(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title={`Remove from stock · ${b.product_name} (${b.stock_no})`} onClose={onClose}>
      <form onSubmit={submit}><div className="grid2">
        <Input label={`Quantity (up to ${b.quantity})`} type="number" min="0" max={b.quantity} step="any" required value={f.quantity} onChange={set("quantity")} />
        <Input label="Reason"><select className="input" value={f.reason} onChange={set("reason")}><option value="expired">Expired</option><option value="damaged">Damaged</option><option value="lost">Lost</option></select></Input>
        <Input full label="How it is disposed of" required minLength={2} value={f.method} onChange={set("method")} hint="For example: returned to supplier, incinerated by an approved company." /><Input full label="Notes" value={f.notes} onChange={set("notes")} /></div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn danger">Remove from stock</button></div></form>
    </Modal>
  );
}
