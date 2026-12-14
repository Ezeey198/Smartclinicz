import { useState } from "react";
import { errMsg } from "../../api";
import { Input, Modal, Notice } from "../ui";

// A small form in a window, described by a list of fields: [name, label, type, options, required, hint]. type: text | textarea | select | date | number | check.
// `onSubmit(values)` should return a promise; an error it throws is shown in the form.
export default function QuickForm({ title, fields, initial = {}, submitLabel = "Save", onSubmit, onClose, wide, intro }) {
  const [v, setV] = useState(() => Object.fromEntries(fields.map(([n, , t, o]) => [n, initial[n] ?? (t === "check" ? false : t === "select" && o && !o.some((x) => (x.value ?? x) === "") ? "" : "")])));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (n) => (e) => setV({ ...v, [n]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try { await onSubmit(v); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      <form onSubmit={submit}>
        {intro && <p className="sub">{intro}</p>}
        <div className="grid2">
          {fields.map(([n, l, t = "text", o, req, hint]) => {
            const full = t === "textarea";
            if (t === "check") return <label key={n} className="check full"><input type="checkbox" checked={!!v[n]} onChange={set(n)} /> {l}</label>;
            if (t === "textarea") return <Input key={n} full label={l} hint={hint}><textarea className="input" rows={3} required={req} value={v[n]} onChange={set(n)} /></Input>;
            if (t === "select") return <Input key={n} label={l} hint={hint}><select className="input" required={req} value={v[n]} onChange={set(n)}><option value="">Choose…</option>{(o || []).map((x) => <option key={x.value ?? x} value={x.value ?? x}>{x.label ?? x}</option>)}</select></Input>;
            return <Input key={n} full={full} label={l} hint={hint} type={t} step={t === "number" ? "any" : undefined} required={req} value={v[n]} onChange={set(n)} />;
          })}
        </div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Saving…" : submitLabel}</button></div>
      </form>
    </Modal>
  );
}
