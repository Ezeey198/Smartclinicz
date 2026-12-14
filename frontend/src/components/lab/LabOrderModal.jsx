import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import api, { errMsg } from "../../api";
import { DOCS } from "../../config/documents";
import QuickForm from "../clinical/QuickForm";
import DocumentModal from "../DocumentModal";
import { Input, Modal, Notice, Pill, Spinner, fmtStamp, label, ugx } from "../ui";
import LabResultView, { FLAG_TONE, StagePill } from "./LabResultView";

const SPECIMENS = ["Blood", "Urine", "Stool", "Sputum", "Swab", "Cerebrospinal fluid", "Other"];
const blankLine = { parameter: "", value: "", unit: "", reference_range: "", flag: "" };

// One laboratory request from start to finish. The technician moves it along (accept, collect, receive, test, result, verify, release); the doctor sees the same
// record read-only and acknowledges critical results. Every step is recorded with who did it and when.
export default function LabOrderModal({ id, mode = "lab", onClose, onChanged }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [form, setForm] = useState(null);
  const [doc, setDoc] = useState(null);
  const load = () => api.get(`/labwork/orders/${id}`).then((r) => setD(r.data)).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); }, [id]);
  const done = async () => { setForm(null); setErr(""); await load(); onChanged && onChanged(); };
  const act = async (path, body) => { setErr(""); try { await api.post(`/labwork/orders/${id}/${path}`, body || {}); await done(); } catch (x) { setErr(errMsg(x)); } };
  const print = async () => { try { setDoc(DOCS.lab_report_released((await api.get(`/labwork/orders/${id}/report`)).data)); } catch (x) { setErr(errMsg(x)); } };
  const ackCritical = async (c) => { try { await api.post(`/labwork/criticals/${c.id}/ack`); await done(); } catch (x) { setErr(errMsg(x)); } };

  if (!d) return <Modal title="Laboratory request" onClose={onClose} wide="xl">{err ? <Notice tone="error">{err}</Notice> : <Spinner />}</Modal>;
  const o = d.order, p = d.patient, st = o.stage, lab = mode === "lab";
  const openCrit = d.criticals.filter((c) => !c.acknowledged_at);

  const actions = () => {
    if (!lab) return null;
    const btn = (text, onClick, tone = "ghost") => <button key={text} className={`btn ${tone}`} onClick={onClick}>{text}</button>;
    const list = [];
    if (st === "requested") list.push(btn("Accept request", () => act("accept"), "primary"));
    if (st === "accepted" || st === "rejected") list.push(btn(st === "rejected" ? "Collect a new specimen" : "Collect specimen", () => setForm("collect"), "primary"));
    if (st === "collected") list.push(btn("Specimen is suitable: receive it", () => act("receive", { suitable: true }), "primary"), btn("Reject specimen", () => setForm("reject")));
    if (st === "received" || st === "processing") list.push(btn("Record processing", () => setForm("process")), btn("Enter results", () => setForm("result"), "primary"), btn("Reject specimen", () => setForm("reject")));
    if (st === "resulted") list.push(btn("Verify result", () => setForm("verify"), "primary"), btn("Correct result", () => setForm("result")), btn("Return for correction", () => setForm("return")));
    if (["resulted", "verified"].includes(st) && o.encounter_id) list.push(btn(o.fee == null ? "Set fee" : `Fee: ${ugx(o.fee)}`, () => setForm("fee")));
    if (st === "verified") list.push(btn("Release result to the doctor", () => (o.encounter_id && o.fee == null ? setForm("fee") : act("release")), "primary"), btn("Return for correction", () => setForm("return")));
    if (["processing", "resulted", "verified"].includes(st)) list.push(btn("Raise a critical finding", () => setForm("critical")));
    if (st === "released") list.push(btn("Print report", print, "primary"));
    return list.length ? <div className="row" style={{ gap: 8, flexWrap: "wrap", margin: "12px 0" }}>{list}</div> : null;
  };

  return (
    <Modal title={`${o.test_name} · ${p?.full_name || o.patient_name}`} onClose={onClose} wide="xl">
      {err && <Notice tone="error">{err}</Notice>}
      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <StagePill stage={st} />{o.priority === "urgent" && <Pill tone="coral">Urgent</Pill>}{o.critical && <Pill tone="coral">Critical result</Pill>}
        {o.payment_status && <Pill value={o.payment_status} />}{o.case_no && <span className="sub">Case {o.case_no}</span>}<span className="sub">Requested by {o.requested_by || "-"} · {fmtStamp(o.created_at)}</span>
      </div>
      {o.notes && <p style={{ margin: "8px 0 0" }}><b>Reason for the test: </b>{o.notes}</p>}
      {p && <dl className="facts"><dt>Patient</dt><dd><b>{p.full_name}</b> · {p.patient_no}</dd><dt>Sex · born</dt><dd>{label(p.gender) || "-"} · {p.date_of_birth || "-"}</dd><dt>Allergies</dt><dd>{p.allergies || "None recorded"}</dd></dl>}

      {openCrit.map((c) => (
        <Notice key={c.id} tone="error">
          <b>Critical result:</b> {c.finding}. {c.notified_at ? `Doctor ${c.doctor_name || ""} told ${c.notified_via ? `(${c.notified_via}${c.spoke_to ? `, ${c.spoke_to}` : ""})` : ""} at ${fmtStamp(c.notified_at)}.` : "The doctor has not been told yet."} Not yet acknowledged by the doctor.
          {" "}{!lab && <button className="btn primary sm" onClick={() => ackCritical(c)}>I have seen this</button>}
          {lab && <button className="btn ghost sm" onClick={() => setForm({ crit: c })}>Record that I told the doctor</button>}
        </Notice>))}
      {actions()}
      {!lab && st !== "released" && <Notice>The result will appear here once the laboratory has verified and released it. You are alerted at once if it is critical.</Notice>}

      {d.specimens.length > 0 && (
        <>
          <h4 className="section">Specimens</h4>
          <div className="scroll"><table className="table"><thead><tr><th>Specimen no.</th><th>Type</th><th>Collected</th><th>Received</th><th>Status</th></tr></thead>
            <tbody>{d.specimens.map((s) => (
              <tr key={s.id}><td><b>{s.specimen_no}</b></td><td>{s.specimen_type}{s.container ? ` · ${s.container}` : ""}</td><td className="sub">{s.collected_by}<br />{fmtStamp(s.collected_at)}</td>
                <td className="sub">{s.received_by ? <>{s.received_by}<br />{fmtStamp(s.received_at)}</> : "-"}</td>
                <td>{s.status === "rejected" ? <><Pill tone="coral">Rejected</Pill><div className="sub">{s.rejection_reason}</div></> : <Pill tone={s.status === "received" ? "green" : "blue"}>{label(s.status)}</Pill>}</td></tr>))}</tbody></table></div>
        </>)}

      {(d.results.length > 0 || o.method) && (
        <>
          <h4 className="section">Results {o.result_version > 0 && <span className="sub">· version {o.result_version} by {o.result_by}</span>}</h4>
          {o.method && <p className="sub" style={{ margin: "0 0 6px" }}>Method: {o.method}{o.processing_notes ? ` · ${o.processing_notes}` : ""}</p>}
          <LabResultView lines={d.results} />
          {d.results.some((l) => l.superseded) && (
            <details className="sub"><summary>Earlier versions (audit trail)</summary>
              {[...new Set(d.results.filter((l) => l.superseded).map((l) => l.version))].map((v) => (
                <div key={v} style={{ marginTop: 6 }}><b>Version {v}</b> · {d.results.find((l) => l.version === v).entered_by} · {fmtStamp(d.results.find((l) => l.version === v).entered_at)}
                  <div>{d.results.filter((l) => l.version === v).map((l) => `${l.parameter}: ${l.value} ${l.unit || ""}`).join(" · ")}</div>
                  {d.results.find((l) => l.version === v + 1)?.correction_reason && <div>Corrected because: {d.results.find((l) => l.version === v + 1).correction_reason}</div>}</div>))}
            </details>)}
        </>)}

      {d.verifications.length > 0 && (
        <p className="sub">{d.verifications.map((v) => `${label(v.action)} by ${v.verified_by}${v.self_verified ? " (same person who entered it)" : ""} · ${fmtStamp(v.verified_at)}${v.comment ? ` · ${v.comment}` : ""}`).join("  |  ")}</p>)}

      <h4 className="section">History</h4>
      <div className="scroll" style={{ maxHeight: 190 }}><table className="table"><tbody>
        {[...d.events].reverse().map((e) => <tr key={e.id}><td className="sub" style={{ whiteSpace: "nowrap" }}>{fmtStamp(e.created_at)}</td><td><b>{label(e.kind)}</b></td><td>{e.user_name}</td><td className="sub">{e.details}</td></tr>)}
      </tbody></table></div>

      {form === "collect" && (
        <QuickForm title="Collect specimen" submitLabel="Record specimen" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/orders/${id}/collect`, v).then(done)}
          intro={`Check who the patient is before taking the specimen: ${p?.full_name}, patient no. ${p?.patient_no}.`}
          fields={[["specimen_type", "Specimen type", "select", SPECIMENS, true], ["container", "Container or tube"], ["identity_confirmed", `I have confirmed the patient is ${p?.full_name} (${p?.patient_no})`, "check"], ["notes", "Notes", "textarea"]]} />)}
      {form === "reject" && <QuickForm title="Reject specimen" submitLabel="Reject specimen" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/orders/${id}/reject`, v).then(done)}
        intro="The doctor is told, and a new specimen will be collected." fields={[["reason", "Why is it not suitable? (haemolysed, wrong tube, too little, unlabelled...)", "textarea", null, true]]} />}
      {form === "process" && <QuickForm title="Record processing" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/orders/${id}/process`, v).then(done)}
        fields={[["method", "Method or equipment used"], ["notes", "Preparation and processing notes", "textarea"]]} />}
      {form === "verify" && <QuickForm title="Verify result" submitLabel="Verify" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/orders/${id}/verify`, v).then(done)}
        intro="Check that the values are accurate and complete before you verify." fields={[["comment", "Comment (optional)"]]} />}
      {form === "return" && <QuickForm title="Return for correction" submitLabel="Return" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/orders/${id}/return`, v).then(done)}
        fields={[["comment", "What needs to be corrected?", "textarea", null, true]]} />}
      {form === "fee" && <QuickForm title="Fee for this test" submitLabel={st === "verified" && o.fee == null ? "Save fee and release" : "Save fee"} onClose={() => setForm(null)} initial={{ fee: o.fee ?? "" }}
        onSubmit={async (v) => { await api.post(`/labwork/orders/${id}/fee`, { fee: Number(v.fee) }); if (st === "verified") await api.post(`/labwork/orders/${id}/release`); await done(); }}
        intro="The fee goes on the patient's bill. It can be 0." fields={[["fee", "Fee (UGX)", "number", null, true]]} />}
      {form === "critical" && <QuickForm title="Raise a critical finding" submitLabel="Alert the doctor" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/orders/${id}/critical`, { reason: v.reason }).then(done)}
        intro="The requesting doctor is alerted at once." fields={[["reason", "What is the critical finding?", "textarea", null, true]]} />}
      {form?.crit && <QuickForm title="Critical result: who did you tell?" onClose={() => setForm(null)} onSubmit={(v) => api.post(`/labwork/criticals/${form.crit.id}/notify`, v).then(done)}
        fields={[["via", "How", "select", ["phone", "in person", "message"], true], ["spoke_to", "Who did you speak to?", "text", null, true]]} />}
      {form === "result" && <ResultForm id={id} order={o} current={d.results.filter((l) => !l.superseded)} onClose={() => setForm(null)} onDone={done} />}
      {doc && <DocumentModal doc={doc} onClose={() => setDoc(null)} />}
    </Modal>
  );
}

// Entering (or correcting) the values of a test: one row per measured value, with unit and reference interval. Low and high are worked out from numbers and the
// reference interval; the technician sets critical by hand.
function ResultForm({ id, order, current, onClose, onDone }) {
  const correcting = order.result_version > 0;
  const [lines, setLines] = useState(current.length ? current.map((l) => ({ parameter: l.parameter, value: l.value, unit: l.unit || "", reference_range: l.reference_range || "", flag: l.flag || "" })) : [{ ...blankLine, parameter: order.test_name }]);
  const [findings, setFindings] = useState(current.find((l) => l.findings)?.findings || "");
  const [fee, setFee] = useState(order.fee ?? "");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const upd = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const submit = async (e) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      await api.post(`/labwork/orders/${id}/result`, { lines: lines.filter((l) => l.parameter.trim() && l.value.trim()).map((l) => ({ ...l, flag: l.flag || null, unit: l.unit || null, reference_range: l.reference_range || null })),
        findings: findings || null, fee: fee === "" ? null : Number(fee), correction_reason: correcting ? reason : null });
      await onDone();
    } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal title={correcting ? "Correct the result" : "Enter results"} onClose={onClose} wide="xl">
      <form onSubmit={submit}>
        {correcting && <Notice>The earlier version is kept in the audit trail. Say why you are correcting it.</Notice>}
        <div className="scroll"><table className="table"><thead><tr><th>Test / parameter</th><th>Result</th><th>Unit</th><th>Reference interval</th><th>Flag</th><th /></tr></thead>
          <tbody>{lines.map((l, i) => (
            <tr key={i}><td><input className="input" value={l.parameter} onChange={(e) => upd(i, "parameter", e.target.value)} /></td><td><input className="input" value={l.value} onChange={(e) => upd(i, "value", e.target.value)} style={{ width: 110 }} /></td>
              <td><input className="input" value={l.unit} onChange={(e) => upd(i, "unit", e.target.value)} style={{ width: 90 }} /></td><td><input className="input" placeholder="e.g. 3.9-5.6" value={l.reference_range} onChange={(e) => upd(i, "reference_range", e.target.value)} style={{ width: 130 }} /></td>
              <td><select className="input" value={l.flag} onChange={(e) => upd(i, "flag", e.target.value)}><option value="">Automatic</option><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="critical">Critical</option></select></td>
              <td>{lines.length > 1 && <button type="button" className="icon-btn danger" title="Remove" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 size={15} /></button>}</td></tr>))}</tbody></table></div>
        <button type="button" className="btn ghost sm" onClick={() => setLines([...lines, { ...blankLine }])}><Plus size={14} />Add another value</button>
        <div className="grid2" style={{ marginTop: 12 }}>
          <Input full label="Findings and observations"><textarea className="input" rows={3} value={findings} onChange={(e) => setFindings(e.target.value)} /></Input>
          {order.encounter_id && <Input label="Fee for this test (UGX)" type="number" min="0" step="any" value={fee} onChange={(e) => setFee(e.target.value)} hint="Needed before the result is released. It can be 0." />}
          {correcting && <Input full label="Why is the result being corrected?" required value={reason} onChange={(e) => setReason(e.target.value)} />}
        </div>
        {lines.some((l) => l.flag === "critical") && <Notice tone="error">A critical value alerts the requesting doctor the moment you save.</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save result"}</button></div>
      </form>
    </Modal>
  );
}
