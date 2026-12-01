import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import api, { errMsg } from "../../api";
import { useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Spinner } from "../../components/ui";

export default function Categories() {
  const [rows, setRows] = useState(null);
  const [edit, setEdit] = useState(null);
  const m = useMsg();
  const load = () => api.get("/ph/categories").then((r) => setRows(r.data)).catch((e) => m.bad(errMsg(e)));
  useEffect(() => { load(); }, []);
  const del = async (c) => { if (window.confirm(`Remove the category ${c.name}?`)) { try { await api.delete(`/ph/categories/${c.id}`); load(); } catch (e) { m.bad(errMsg(e)); } } };
  if (!rows) return <Spinner />;
  return (
    <>
      <PageHead title="Medicine categories" sub="Group medicines (antibiotics, analgesics, vitamins…). Categories appear when you add or edit a product."><button className="btn primary" onClick={() => setEdit({})}><Plus size={16} />Add category</button></PageHead>
      {m.view}
      <div className="panel">{rows.length === 0 ? <Empty text="No categories yet. Add the first one, then choose it on your products." /> : (
        <table className="table"><thead><tr><th>Category</th><th>Description</th><th>Products</th><th /></tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id}><td><b>{c.name}</b></td><td>{c.description || "-"}</td><td>{c.items}</td><td className="row-actions"><button className="icon-btn" title="Edit" onClick={() => setEdit(c)}><Pencil size={16} /></button><button className="icon-btn danger" title="Remove" onClick={() => del(c)}><Trash2 size={16} /></button></td></tr>)}</tbody></table>)}</div>
      {edit && <Form c={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); m.ok("Saved."); load(); }} />}
    </>
  );
}

function Form({ c, onClose, onDone }) {
  const [f, setF] = useState({ name: c.name || "", description: c.description || "" });
  const [err, setErr] = useState("");
  const go = async (e) => { e.preventDefault(); try { c.id ? await api.patch(`/ph/categories/${c.id}`, f) : await api.post("/ph/categories", f); onDone(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title={c.id ? "Edit category" : "Add category"} onClose={onClose}>
      <form onSubmit={go}><Input label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /><Input label="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        {err && <Notice tone="error">{err}</Notice>}<div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Save</button></div></form>
    </Modal>
  );
}
