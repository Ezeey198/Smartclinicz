import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Printer } from "lucide-react";
import api, { errMsg } from "../../api";
import { Empty, Input, Notice, PageHead, Pill, Spinner, fmtStamp, label } from "../../components/ui";

const TONE = { created: "green", updated: "blue", deleted: "coral", paid: "green", payment: "green", topup: "blue", received: "green", deactivated: "amber", activated: "green", approved: "green", rejected: "coral", released: "green", closed: "green",
  clocked_in: "green", clocked_out: "gray", dispensed: "blue", disposed: "coral", count: "amber", adjust: "amber" };
const AREA_NAME = { journey: "Patient journey", stock: "Stock movements", attendance: "Attendance", labwork: "Laboratory", clinical: "Clinical record", cases: "Cases", visits: "Consultations", inventory: "Stock", accounts: "Accounts", hr: "Leave", payroll: "Salaries", settings: "Settings", pharmacy: "Pharmacy", lab: "Laboratory requests" };
const areaName = (a) => AREA_NAME[a] || label(a);
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const dayOf = (iso) => new Date(iso.endsWith("Z") ? iso : iso + "Z").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function Details({ d }) {
  if (!d) return null;
  return (
    <dl className="facts compact">
      {Object.entries(d).map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <dt>{label(k)}</dt>
          <dd>{v && typeof v === "object" && "to" in v ? <>{String(v.from ?? "empty")} <span className="sub">changed to</span> <b>{String(v.to ?? "empty")}</b></> : String(v ?? "-")}</dd>
        </div>))}
    </dl>
  );
}

// The audit trail: everything every member of staff does, gathered into one timeline (changes in every area, each step of every patient journey, stock movements, clock-ins).
// The admin watches over the clinic from here instead of doing the staff's work; entries can be filtered, searched, exported and printed, never edited or deleted.
export default function AuditTrail() {
  const [range, setRange] = useState({ start: daysAgo(6), end: today() });
  const [f, setF] = useState({ user_id: "", role: "", area: "", q: "" });
  const [staff, setStaff] = useState([]);
  const [rows, setRows] = useState(null);
  const [next, setNext] = useState(null);
  const [areas, setAreas] = useState([]);
  const [seen, setSeen] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const first = useRef(true);
  useEffect(() => { api.get("/clinic/staff").then((r) => setStaff(r.data)).catch(() => {}); }, []);
  const params = (extra = {}) => ({ start: range.start, end: range.end, user_id: f.user_id || undefined, role: f.role || undefined, area: f.area || undefined, q: f.q.trim() || undefined, ...extra });

  const load = async (more = false) => {
    setBusy(true); setErr("");
    try {
      const { data } = await api.get("/activity/trail", { params: params({ before: more ? next : undefined, limit: 100 }) });
      setRows((old) => (more ? [...(old || []), ...data.items] : data.items)); setNext(data.next); setAreas(data.areas); setSeen(data.last_seen);
      if (first.current) { first.current = false; await api.post("/activity/seen"); window.dispatchEvent(new Event("alerts-seen")); }     // opening the page clears the alert count
    } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  useEffect(() => { const t = setTimeout(() => load(false), f.q ? 350 : 0); return () => clearTimeout(t); }, [range.start, range.end, f.user_id, f.role, f.area, f.q]);

  const roles = useMemo(() => [...new Set(staff.flatMap((u) => u.roles || [u.role]))].sort(), [staff]);
  const groups = useMemo(() => { const g = []; (rows || []).forEach((e) => { const d = dayOf(e.at); if (!g.length || g[g.length - 1].day !== d) g.push({ day: d, items: [] }); g[g.length - 1].items.push(e); }); return g; }, [rows]);
  const preset = (n) => setRange({ start: daysAgo(n - 1), end: today() });

  const exportCsv = async () => {
    try {
      const { data } = await api.get("/activity/trail", { params: params({ limit: 500 }) });
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const csv = ["When,Person,Role,Area,Action,What happened", ...data.items.map((e) => [fmtStamp(e.at), e.user_name, label(e.role), areaName(e.area), label(e.action), e.summary].map(esc).join(","))].join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `audit-trail-${range.start}-to-${range.end}.csv`; document.body.appendChild(a); a.click(); a.remove();
    } catch (x) { setErr(errMsg(x)); }
  };

  return (
    <>
      <PageHead title="Audit trail" sub="Everything every member of staff does in the clinic, in one place: who did it, in which role, when, and the details. Nothing here can be edited or deleted.">
        <button className="btn ghost no-print" onClick={exportCsv}><Download size={16} />Export (CSV)</button><button className="btn ghost no-print" onClick={() => window.print()}><Printer size={16} />Print</button></PageHead>
      {err && <Notice tone="error">{err}</Notice>}
      <div className="panel pad no-print" style={{ marginBottom: 14 }}>
        <div className="row" style={{ alignItems: "end", flexWrap: "wrap" }}>
          <Input label="From" type="date" value={range.start} max={range.end} onChange={(e) => setRange({ ...range, start: e.target.value })} />
          <Input label="To" type="date" value={range.end} min={range.start} max={today()} onChange={(e) => setRange({ ...range, end: e.target.value })} />
          <button className="btn ghost sm" onClick={() => preset(1)}>Today</button><button className="btn ghost sm" onClick={() => preset(7)}>Last 7 days</button><button className="btn ghost sm" onClick={() => preset(30)}>Last 30 days</button>
        </div>
        <div className="row" style={{ alignItems: "end", flexWrap: "wrap", marginTop: 10 }}>
          <Input label="Staff member"><select className="input" value={f.user_id} onChange={(e) => setF({ ...f, user_id: e.target.value })}><option value="">Everyone</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></Input>
          <Input label="Role"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="">All roles</option>{roles.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select></Input>
          <Input label="Area"><select className="input" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}><option value="">All areas</option>{areas.map((a) => <option key={a} value={a}>{areaName(a)}</option>)}</select></Input>
          <Input label="Search" placeholder="Person, patient, medicine, case number…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        </div>
      </div>

      {!rows ? <Spinner /> : groups.length === 0 ? <div className="panel"><Empty text="Nothing was recorded for these filters." /></div> : (
        <>
          <p className="sub" style={{ margin: "0 0 8px" }}>{rows.length} entr{rows.length === 1 ? "y" : "ies"} shown{next ? ", more below" : ""}</p>
          {groups.map((g) => (
            <div key={g.day} style={{ marginBottom: 14 }}>
              <h4 className="section" style={{ margin: "0 0 6px" }}>{g.day}</h4>
              <div className="panel">{g.items.map((a) => (
                <details key={a.id} className={`mail ${a.source === "activity" && a.seq > seen ? "fresh" : ""}`}>
                  <summary>
                    <span className="sub" style={{ minWidth: 48 }}>{new Date(a.at.endsWith("Z") ? a.at : a.at + "Z").toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    <b>{a.user_name || "System"}</b><span className="sub">{label(a.role)}</span>
                    <span style={{ flex: 1 }}>{a.summary}</span>
                    <Pill tone="gray">{areaName(a.area)}</Pill><Pill tone={TONE[a.action] || "gray"}>{label(a.action)}</Pill>
                  </summary>
                  <Details d={a.details} />
                </details>))}</div>
            </div>))}
          {next && <div style={{ textAlign: "center" }} className="no-print"><button className="btn ghost" disabled={busy} onClick={() => load(true)}>{busy ? "Loading…" : "Load older entries"}</button></div>}
        </>)}
    </>
  );
}
