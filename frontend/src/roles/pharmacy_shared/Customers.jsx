import { useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import { useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, fmtStamp, label, ugx } from "../../components/ui";

// The customer register: the necessary details of the people the pharmacy serves, and what they bought.
export default function Customers() {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const [hist, setHist] = useState(null);
  const m = useMsg();
  const load = () => api.get("/ph/customers").then((r) => setRows(r.data)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); }, []);
  const open = async (c) => { try { setHist((await api.get(`/ph/customers/${c.id}/history`)).data); } catch (e) { m.bad(errMsg(e)); } };
  if (!rows) return <Spinner />;
  const shown = rows.filter((c) => `${c.name} ${c.phone || ""} ${c.address || ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title="Customers" sub="Keep only the details you need: name, phone and address. A phone number typed at the counter also saves the customer here.">
        <button className="btn primary" onClick={() => setEdit({})}><Plus size={16} />Add customer</button></PageHead>
      {m.view}
      <div className="toolbar"><input className="input search" placeholder="Search customers" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="panel">{shown.length === 0 ? <Empty text={rows.length ? "Nothing matches." : "No customers registered yet."} /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Customer</th><th>Phone</th><th>Address</th><th>Purchases</th><th>Spent</th><th /></tr></thead>
          <tbody>{shown.map((c) => (
            <tr key={c.id}><td><b>{c.name}</b>{c.notes && <div className="sub">{c.notes}</div>}</td><td>{c.phone || "-"}</td><td>{c.address || "-"}</td><td>{c.purchases}</td><td>{ugx(c.spent)}</td>
              <td className="row-actions"><button className="btn ghost sm" onClick={() => open(c)}>Purchase history</button><button className="icon-btn" title="Edit" onClick={() => setEdit(c)}><Pencil size={16} /></button></td></tr>))}</tbody></table></div>)}</div>
      {edit && <CustomerForm c={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); m.ok("Saved."); load(); }} />}
      {hist && (
        <Modal title={`Purchases · ${hist.customer.name}`} onClose={() => setHist(null)} wide>
          {hist.sales.length === 0 ? <Empty text="No purchases yet." /> : (
            <div className="scroll"><table className="table"><thead><tr><th>Receipt</th><th>When</th><th>Items</th><th>Total</th><th>Paid by</th></tr></thead>
              <tbody>{hist.sales.map((s) => <tr key={s.id}><td><b>{s.receipt_no}</b> {s.status === "voided" && <Pill tone="coral">Cancelled</Pill>}</td><td className="sub">{fmtStamp(s.created_at)}</td><td>{s.items}</td><td>{ugx(s.total)}</td><td>{label(s.payment_method)}</td></tr>)}</tbody></table></div>)}
        </Modal>)}
    </>
  );
}

function CustomerForm({ c, onClose, onDone }) {
  const [f, setF] = useState({ name: c.name || "", phone: c.phone || "", address: c.address || "", notes: c.notes || "" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    try { c.id ? await api.patch(`/ph/customers/${c.id}`, f) : await api.post("/ph/customers", f); onDone(); } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <Modal title={c.id ? "Edit customer" : "Add customer"} onClose={onClose}>
      <form onSubmit={submit}><div className="grid2">
        <Input full label="Full name" value={f.name} onChange={set("name")} required minLength={2} /><Input label="Phone" type="tel" value={f.phone} onChange={set("phone")} /><Input label="Address" value={f.address} onChange={set("address")} />
        <Input full label="Notes (allergies, regular medicines…)" value={f.notes} onChange={set("notes")} /></div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Save</button></div></form>
    </Modal>
  );
}
