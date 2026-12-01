import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { TabBar, isAdminUser, today, useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, fmtStamp } from "../../components/ui";

const TONE = { pending: "amber", verified: "green", rejected: "coral", dispensed: "blue" };

// Prescriptions: the seller records one and refers it; the admin (the authorised professional) verifies it. Only a verified prescription can be used for prescription-only and controlled medicines.
export default function Prescriptions() {
  const { user } = useAuth();
  const admin = isAdminUser(user);
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState("pending");
  const [modal, setModal] = useState(null);
  const m = useMsg();
  const load = () => api.get("/ph/rx").then((r) => setRows(r.data)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); }, []);
  if (!rows) return <Spinner />;
  const count = (s) => rows.filter((r) => r.status === s).length;
  const shown = rows.filter((r) => r.status === tab);
  return (
    <>
      <PageHead title="Prescriptions" sub={admin ? "Verify each prescription before its medicines are dispensed. A rejected prescription needs a reason." : "Record the prescription you receive and refer it. The pharmacy admin verifies it; then you can use it at the counter."}>
        <button className="btn primary" onClick={() => setModal({ type: "new" })}><Plus size={16} />Record prescription</button></PageHead>
      {m.view}
      {admin && count("pending") > 0 && <Notice>{count("pending")} prescription{count("pending") > 1 ? "s are" : " is"} waiting for you to verify.</Notice>}
      <TabBar value={tab} onChange={setTab} tabs={[["pending", "Waiting", count("pending")], ["verified", "Verified"], ["dispensed", "Dispensed"], ["rejected", "Rejected"]]} />
      <div className="panel">{shown.length === 0 ? <Empty text="Nothing here." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Prescription</th><th>Customer</th><th>Prescriber</th><th>Medicines</th><th>Status</th><th /></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id}><td><b>{r.rx_no}</b><div className="sub">{r.rx_date} · by {r.created_by}</div></td><td>{r.customer_name}<div className="sub">{r.customer_phone}</div></td>
              <td>{r.prescriber}<div className="sub">{r.facility}</div></td><td style={{ maxWidth: 260 }}>{r.items}{r.notes && <div className="sub">{r.notes}</div>}</td>
              <td><Pill tone={TONE[r.status]}>{r.status[0].toUpperCase() + r.status.slice(1)}</Pill>{r.decided_by && <div className="sub">{r.decided_by}{r.decision_note ? ` · ${r.decision_note}` : ""}</div>}{r.sale_id && <div className="sub">Sale #{r.sale_id}</div>}</td>
              <td className="row-actions">{admin && r.status === "pending" && <button className="btn primary sm" onClick={() => setModal({ type: "decide", r })}>Review</button>}</td></tr>))}</tbody></table></div>)}</div>
      {modal?.type === "new" && <NewRx onClose={() => setModal(null)} onDone={() => { setModal(null); m.ok(admin ? "Prescription recorded and verified." : "Prescription recorded and sent to the pharmacy admin to verify."); load(); }} />}
      {modal?.type === "decide" && <Decide r={modal.r} onClose={() => setModal(null)} onDone={(t) => { setModal(null); m.ok(t); load(); }} />}
    </>
  );
}

function NewRx({ onClose, onDone }) {
  const [f, setF] = useState({ customer_name: "", customer_phone: "", prescriber: "", facility: "", rx_date: today(), items: "", notes: "" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => { e.preventDefault(); setErr(""); try { await api.post("/ph/rx", f); onDone(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title="Record a prescription" onClose={onClose} wide>
      <form onSubmit={submit}><div className="grid2">
        <Input label="Customer name" value={f.customer_name} onChange={set("customer_name")} required /><Input label="Customer phone" type="tel" value={f.customer_phone} onChange={set("customer_phone")} />
        <Input label="Prescriber (doctor)" value={f.prescriber} onChange={set("prescriber")} required /><Input label="Clinic or hospital" value={f.facility} onChange={set("facility")} />
        <Input label="Date on the prescription" type="date" value={f.rx_date} max={today()} onChange={set("rx_date")} />
        <Input full label="Medicines written (name, strength, quantity, directions)"><textarea className="input" rows={4} required value={f.items} onChange={set("items")} /></Input>
        <Input full label="Notes" value={f.notes} onChange={set("notes")} /></div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Record</button></div></form>
    </Modal>
  );
}

function Decide({ r, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const go = async (ok) => { setErr(""); try { await api.post(`/ph/rx/${r.id}/${ok ? "verify" : "reject"}`, { note }); onDone(`${r.rx_no} ${ok ? "verified" : "rejected"}.`); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title={`Review ${r.rx_no}`} onClose={onClose}>
      <p><b>{r.customer_name}</b> · prescribed by {r.prescriber}{r.facility ? `, ${r.facility}` : ""} on {r.rx_date}</p>
      <div className="panel pad" style={{ whiteSpace: "pre-wrap" }}>{r.items}</div>
      <p className="sub">Recorded by {r.created_by} · {fmtStamp(r.created_at)}</p>
      <Input label="Note (needed when rejecting)" value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <Notice tone="error">{err}</Notice>}
      <div className="modal-foot"><button className="btn ghost" onClick={() => go(false)}>Reject</button><button className="btn primary" onClick={() => go(true)}>Verify</button></div>
    </Modal>
  );
}
