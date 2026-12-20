import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { Empty, Notice, PageHead, Pill, Spinner } from "../../components/ui";

const pad = (n) => String(n).padStart(2, "0");
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// A month of appointments. Press a day to see its appointments and check patients in or cancel them.
export default function Calendar() {
  const { user } = useAuth();
  const canWrite = user.modules?.appointments === "write";
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [rows, setRows] = useState(null);
  const [sel, setSel] = useState(key(new Date()));
  const [msg, setMsg] = useState(null);
  const load = () => api.get("/appointments").then((r) => setRows(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) }));
  useEffect(() => { load(); }, []);
  const byDay = useMemo(() => { const m = {}; (rows || []).forEach((a) => { const d = (a.scheduled_at || "").slice(0, 10); (m[d] = m[d] || []).push(a); }); Object.values(m).forEach((l) => l.sort((a, b) => (a.scheduled_at || "").localeCompare(b.scheduled_at || ""))); return m; }, [rows]);
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));        // weeks start on Monday
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const patch = async (a, status, ok) => { try { await api.patch(`/appointments/${a.id}`, { status }); setMsg({ tone: "success", text: ok }); load(); } catch (e) { setMsg({ tone: "error", text: errMsg(e) }); } };
  const chosen = byDay[sel] || [];
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <>
      <PageHead title="Appointment calendar" sub="See the month at a glance. Press a day to open it." />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="cal-nav">
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <h3>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h3>
        <button className="icon-btn" onClick={() => shift(1)} aria-label="Next month"><ChevronRight size={18} /></button>
        <button className="btn ghost sm" onClick={() => { const d = new Date(); d.setDate(1); setMonth(d); setSel(key(new Date())); }}>Today</button>
      </div>
      {!rows ? <Spinner /> : (
        <div className="cal">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="dow">{d}</div>)}
          {days.map((d) => { const k = key(d), list = byDay[k] || []; return (
            <button key={k} className={`day ${d.getMonth() !== month.getMonth() ? "out" : ""} ${k === key(new Date()) ? "today" : ""} ${k === sel ? "on" : ""}`} onClick={() => setSel(k)}>
              <b>{d.getDate()}</b>
              {list.slice(0, 3).map((a) => <span key={a.id} className={`chip ${a.status === "completed" || a.status === "checked_in" ? "done" : a.status === "cancelled" ? "cancel" : ""}`}>{(a.scheduled_at || "").slice(11, 16)} {a.patient_name}</span>)}
              {list.length > 3 && <span className="more">+{list.length - 3} more</span>}
            </button>); })}
        </div>)}
      <h3 className="section">{new Date(sel + "T00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</h3>
      <div className="panel">{chosen.length === 0 ? <Empty text="No appointments on this day." /> : (
        <table className="table"><thead><tr><th>Time</th><th>Patient</th><th>Doctor</th><th>Reason</th><th>Status</th><th /></tr></thead>
          <tbody>{chosen.map((a) => <tr key={a.id}><td><b>{(a.scheduled_at || "").slice(11, 16)}</b></td><td>{a.patient_name}</td><td>{a.doctor_name}</td><td>{a.reason}</td><td><Pill value={a.status} /></td>
            <td className="row-actions">{canWrite && a.status === "scheduled" && <><button className="btn sm primary" onClick={() => patch(a, "checked_in", "Patient checked in and added to the queue.")}>Check in</button><button className="btn sm ghost" onClick={() => patch(a, "cancelled", "Appointment cancelled.")}>Cancel</button></>}</td></tr>)}</tbody></table>)}</div>
    </>
  );
}
