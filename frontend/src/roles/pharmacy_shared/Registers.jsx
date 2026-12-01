import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { isAdminUser, today, useMsg } from "../../components/pharmacy/kit";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, fmtStamp, label, ugx } from "../../components/ui";

// What each register asks for. [key, label, type, options]. `amount` is the money or quantity field, when the register has one.
const FIELDS = {
  temperature: { fields: [["area", "Storage area"], ["temperature", "Temperature (°C)", "number"], ["humidity", "Humidity (%)", "number"], ["action", "Action taken, if out of range"]], summary: "Storage area and reading" },
  refrigerator: { fields: [["fridge", "Refrigerator"], ["temperature", "Temperature (°C)", "number"], ["in_range", "Within 2 to 8 °C?", "select", ["yes", "no"]], ["action", "Action taken"]], summary: "Refrigerator and reading" },
  storage_inspection: { fields: [["area", "Area inspected"], ["condition", "Condition", "select", ["good", "needs attention", "poor"]], ["findings", "Findings"], ["action", "Action"]], summary: "What was inspected" },
  quality_inspection: { fields: [["medicine", "Medicine"], ["batch", "Batch"], ["result", "Result", "select", ["pass", "fail"]], ["findings", "Findings (colour, seals, packaging…)"], ["action", "Action"]], summary: "Medicine inspected" },
  quarantine: { fields: [["medicine", "Medicine"], ["batch", "Batch"], ["quantity", "Quantity", "number"], ["reason", "Reason"]], summary: "Medicine quarantined", note: "Quarantine and recall entries are made automatically when you set a batch to quarantined or recalled in Stock control." },
  recall: { fields: [["medicine", "Medicine"], ["batch", "Batch"], ["supplier", "Supplier or manufacturer"], ["reason", "Reason for the recall"], ["action", "Action taken"]], summary: "Medicine recalled", note: "Set the batch to Recalled in Stock control so it can never be sold." },
  adverse_reaction: { fields: [["medicine", "Medicine"], ["batch", "Batch"], ["customer", "Customer"], ["reaction", "Reaction described"], ["severity", "Severity", "select", ["mild", "moderate", "severe"]], ["reported_to", "Reported to (doctor, regulator)"], ["action", "Action"]], summary: "Medicine and reaction" },
  medication_error: { fields: [["medicine", "Medicine"], ["error_type", "Type of error", "select", ["wrong medicine", "wrong dose", "wrong quantity", "wrong customer", "label error", "other"]], ["customer", "Customer"], ["description", "What happened"], ["action", "Action taken"]], summary: "Short description" },
  controlled: { fields: [["medicine", "Medicine"], ["quantity", "Quantity", "number"], ["balance_after", "Balance after", "number"], ["customer", "Customer"], ["prescriber", "Prescriber"], ["note", "Note"]], summary: "Controlled medicine entry", note: "Every sale of a controlled medicine is entered here automatically. Use this only for other movements such as receipts." },
  cleaning: { fields: [["area", "Area cleaned"], ["cleaned_by", "Cleaned by"], ["notes", "Notes"]], summary: "Cleaning done" },
  pest_control: { fields: [["provider", "Pest control provider"], ["findings", "Findings"], ["action", "Treatment or action"]], summary: "Inspection or treatment" },
  equipment: { fields: [["equipment", "Equipment (refrigerator, scale…)"], ["work_done", "Work done"], ["next_due", "Next due", "date"]], amount: "Cost (UGX)", summary: "Equipment serviced" },
  incident: { fields: [["type", "Type", "select", ["theft", "loss", "damaged medicine", "stock error", "suspicious transaction", "accident", "other"]], ["medicine", "Medicine involved"], ["quantity", "Quantity", "number"], ["description", "What happened"], ["action", "Action taken"]], summary: "Short description" },
  complaint: { fields: [["customer", "Customer"], ["phone", "Phone"], ["complaint", "Complaint"]], summary: "What the complaint is about" },
  handover: { fields: [["to", "Handed over to"], ["cash", "Cash handed over (UGX)", "number"], ["stock_notes", "Stock notes (low, damaged, expired)"], ["pending", "Pending issues"]], summary: "Shift handover" },
  low_stock: { fields: [["medicine", "Medicine"], ["quantity_left", "Quantity left", "number"], ["note", "Note"]], summary: "Medicine running low" },
  cash_handover: { fields: [["to", "Handed to"], ["note", "Note"]], amount: "Amount handed over (UGX)", summary: "Cash handed over" },
  supplier_return: { fields: [["supplier", "supplier"], ["medicine", "Medicine"], ["batch", "Batch"], ["quantity", "Quantity", "number"], ["reason", "Reason"]], amount: "Value (UGX)", summary: "Medicine returned to supplier" },
  supplier_credit: { fields: [["supplier", "supplier"], ["reference", "Credit note number"], ["note", "Note"]], amount: "Credit amount (UGX)", summary: "Credit note received" },
  staff_duty: { fields: [["staff", "Staff member"], ["duty", "Assigned duty"], ["period", "Period"]], summary: "Duty assigned" },
  staff_shift: { fields: [["staff", "Staff member"], ["date", "Date", "date"], ["start", "Starts"], ["end", "Ends"]], summary: "Shift assigned" },
};

export default function Registers() {
  const { user } = useAuth();
  const admin = isAdminUser(user);
  const [kinds, setKinds] = useState(null);
  const [kind, setKind] = useState("");
  const [rows, setRows] = useState(null);
  const [modal, setModal] = useState(null);
  const m = useMsg();
  useEffect(() => { api.get("/ph/registers/kinds").then((r) => { setKinds(r.data); setKind((k) => k || (r.data.find((x) => x.mine)?.kind || "")); }).catch((e) => m.bad(errMsg(e))); }, []);
  const load = () => { if (!kind) return; setRows(null); api.get("/ph/registers", { params: { kind } }).then((r) => setRows(r.data)).catch((e) => { m.bad(errMsg(e)); setRows([]); }); };
  useEffect(load, [kind]);
  if (!kinds) return <Spinner />;
  const cur = kinds.find((k) => k.kind === kind);
  const cfg = FIELDS[kind] || { fields: [], summary: "Summary" };
  const groups = [...new Set(kinds.map((k) => k.group))];
  const detail = (d) => Object.entries(d || {}).filter(([k]) => k !== "supplier_id").map(([k, v]) => `${label(k)}: ${v}`).join(" · ");
  return (
    <>
      <PageHead title="Registers" sub={admin ? "The pharmacy's operating and safety records: storage, quality, incidents, complaints, equipment, handovers and staff duties." : "Record incidents, damaged or expired medicine, low stock, cleaning, storage temperatures and shift handovers."}>
        {cur && <button className="btn primary" onClick={() => setModal({ type: "new" })}><Plus size={16} />Add entry</button>}</PageHead>
      {m.view}
      <div className="row no-print" style={{ marginBottom: 14, alignItems: "end" }}>
        <Input label="Register"><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{groups.map((g) => <optgroup key={g} label={g}>{kinds.filter((k) => k.group === g).map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}</optgroup>)}</select></Input>
      </div>
      {cfg.note && <Notice>{cfg.note}</Notice>}
      <div className="panel">{!rows ? <Spinner /> : rows.length === 0 ? <Empty text="No entries yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Date</th><th>Entry</th><th>Details</th>{cfg.amount || kind === "controlled" ? <th>{cfg.amount ? "Amount" : "Quantity"}</th> : null}<th>Status</th><th>Recorded by</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td>{r.record_date}<div className="sub">{fmtStamp(r.created_at)}</div></td><td><b>{r.title}</b></td><td className="sub" style={{ maxWidth: 340 }}>{detail(r.details)}</td>
              {cfg.amount || kind === "controlled" ? <td>{cfg.amount ? ugx(r.amount) : r.amount}</td> : null}
              <td>{r.status === "open" ? <Pill tone="amber">Open</Pill> : r.status === "resolved" ? <Pill tone="green">Resolved</Pill> : <Pill tone="gray">{label(r.status)}</Pill>}{r.resolution && <div className="sub">{r.resolved_by}: {r.resolution}</div>}</td><td>{r.recorded_by}</td>
              <td className="row-actions">{admin && r.status === "open" && <button className="btn ghost sm" onClick={() => setModal({ type: "resolve", r })}>Resolve</button>}</td></tr>))}</tbody></table></div>)}</div>
      {modal?.type === "new" && <EntryForm kind={kind} cfg={cfg} title={cur.label} onClose={() => setModal(null)} onDone={() => { setModal(null); m.ok("Entry recorded."); load(); }} />}
      {modal?.type === "resolve" && <Resolve r={modal.r} onClose={() => setModal(null)} onDone={() => { setModal(null); m.ok("Marked as resolved."); load(); }} />}
    </>
  );
}

function EntryForm({ kind, cfg, title, onClose, onDone }) {
  const [title_, setTitle] = useState("");
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState("");
  const [d, setD] = useState({});
  const [sups, setSups] = useState([]);
  const [staff, setStaff] = useState([]);
  const [err, setErr] = useState("");
  const needSup = cfg.fields.some((f) => f[1] === "supplier");
  const needStaff = cfg.fields.some((f) => f[0] === "staff");
  useEffect(() => { if (needSup) api.get("/suppliers").then((r) => setSups(r.data)).catch(() => {}); if (needStaff) api.get("/clinic/staff").then((r) => setStaff(r.data)).catch(() => {}); }, []);
  const submit = async (e) => {
    e.preventDefault(); setErr("");
    const details = { ...d };
    if (needSup && d.supplier) { const s = sups.find((x) => String(x.id) === String(d.supplier)); details.supplier_id = Number(d.supplier); details.supplier = s?.name || d.supplier; }
    try { await api.post("/ph/registers", { kind, record_date: date, title: title_, amount: amount === "" ? null : Number(amount), details }); onDone(); } catch (x) { setErr(errMsg(x)); }
  };
  const control = ([k, l, type, opts]) => {
    if (l === "supplier") return <Input key={k} label="Supplier"><select className="input" required value={d.supplier || ""} onChange={(e) => setD({ ...d, supplier: e.target.value })}><option value="">Choose…</option>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Input>;
    if (k === "staff") return <Input key={k} label={l}><select className="input" value={d.staff || ""} onChange={(e) => setD({ ...d, staff: e.target.value })}><option value="">Choose…</option>{staff.map((s) => <option key={s.id} value={s.full_name}>{s.full_name}</option>)}</select></Input>;
    if (type === "select") return <Input key={k} label={l}><select className="input" value={d[k] || ""} onChange={(e) => setD({ ...d, [k]: e.target.value })}><option value="">Choose…</option>{opts.map((o) => <option key={o}>{o}</option>)}</select></Input>;
    return <Input key={k} label={l} type={type || "text"} step={type === "number" ? "any" : undefined} value={d[k] || ""} onChange={(e) => setD({ ...d, [k]: e.target.value })} />;
  };
  return (
    <Modal title={`New entry · ${title}`} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="grid2">
          <Input full label={cfg.summary} value={title_} onChange={(e) => setTitle(e.target.value)} required minLength={2} /><Input label="Date" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          {cfg.amount && <Input label={cfg.amount} type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />}
          {cfg.fields.map(control)}
        </div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Save entry</button></div>
      </form>
    </Modal>
  );
}

function Resolve({ r, onClose, onDone }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const go = async () => { try { await api.post(`/ph/registers/${r.id}/resolve`, { resolution: text }); onDone(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title="Resolve entry" onClose={onClose}>
      <p><b>{r.title}</b></p><Input label="What was done?" value={text} onChange={(e) => setText(e.target.value)} />
      {err && <Notice tone="error">{err}</Notice>}
      <div className="modal-foot"><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={text.trim().length < 3} onClick={go}>Mark resolved</button></div>
    </Modal>
  );
}
