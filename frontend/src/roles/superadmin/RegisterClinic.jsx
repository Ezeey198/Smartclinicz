import { useState } from "react";
import api, { errMsg } from "../../api";
import { Band, Input, Modal, Notice } from "../../components/ui";

const blank = { kind: "clinic", name: "", registration_number: "", license_number: "", email: "", phone: "", website: "", description: "", admin_name: "", admin_email: "", admin_phone: "" };
const KINDS = [
  ["clinic", "Clinic", "Starts with the default roles: admin, doctor, nurse, lab technician and pharmacist, following the doctor-to-lab-to-pharmacy patient journey. Custom roles will come later."],
  ["pharmacy", "Pharmacy", "A pharmacy admin and pharmacy sellers: stock, suppliers, purchases, point of sale and reports."],
];

export default function RegisterClinic({ onClose, onDone }) {
  const [f, setF] = useState(blank);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ph = f.kind === "pharmacy";
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { const { data } = await api.post("/superadmin/clinics", f); onDone(data); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal title="Register a clinic or pharmacy" onClose={onClose} wide>
      <form onSubmit={submit}>
        <p className="group-title">What are you registering?</p>
        <div className="class-pick" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          {KINDS.map(([v, t, d]) => (
            <label key={v} className={f.kind === v ? "on" : ""}>
              <input type="radio" name="kind" checked={f.kind === v} onChange={() => setF({ ...f, kind: v })} />
              <Band code={v === "pharmacy" ? "PH" : "CL"} /><strong>{t}</strong><small>{d}</small>
            </label>
          ))}
        </div>
        <p className="group-title">{ph ? "Pharmacy details" : "Clinic details"}</p>
        <div className="grid2">
          <Input full label={ph ? "Pharmacy name" : "Clinic name"} value={f.name} onChange={set("name")} required />
          <Input label="Registration number" value={f.registration_number} onChange={set("registration_number")} />
          <Input label={ph ? "Pharmacy licence number" : "Health licence number"} value={f.license_number} onChange={set("license_number")} />
          <Input label="Email" type="email" value={f.email} onChange={set("email")} required />
          <Input label="Phone" value={f.phone} onChange={set("phone")} required />
          <Input label="Website" value={f.website} onChange={set("website")} />
          <Input full label="About"><textarea className="input" rows={2} value={f.description} onChange={set("description")} /></Input>
        </div>
        <Notice>No address is entered here. After approving, the {ph ? "pharmacy" : "clinic"} admin presses <b>Use my location</b> the first time they sign in, and the address, town, district and country are filled in from that position.</Notice>
        <p className="group-title">{ph ? "Pharmacy admin" : "Clinic admin"}</p>
        <div className="grid2">
          <Input label="Full name" value={f.admin_name} onChange={set("admin_name")} required />
          <Input label="Email" type="email" value={f.admin_email} onChange={set("admin_email")} required hint="Approval emails go here." />
          <Input label="Phone" value={f.admin_phone} onChange={set("admin_phone")} />
        </div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Registering…" : ph ? "Register pharmacy" : "Register clinic"}</button></div>
      </form>
    </Modal>
  );
}
