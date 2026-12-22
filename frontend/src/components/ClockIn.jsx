import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import api, { errMsg } from "../api";
import { Modal } from "./ui";
import LocationHelp from "./LocationHelp";
import { bestPosition, GEO_ERRORS } from "./geoReading";

// Attendance. Clocking in listens to the phone's GPS for a few seconds and keeps the most exact reading. The server accepts it only when the phone is within the
// clinic's clock-in radius (10 metres unless the admin sets another) of the exact saved point, and the reading itself is exact enough to prove it.
export default function ClockIn({ full = false }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [help, setHelp] = useState(false);
  const load = () => api.get("/attendance/status").then((r) => setSt(r.data)).catch(() => {});
  useEffect(() => {
    load();
    navigator.permissions?.query({ name: "geolocation" }).then((p) => { if (p.state === "denied") setMsg({ tone: "error", text: GEO_ERRORS[1], help: true }); }).catch(() => {});
  }, []);
  if (!st) return null;

  const clockIn = async () => {
    setMsg(null); setBusy(true);
    try {
      const pos = await bestPosition({ target: Math.min(8, st.needed_accuracy_m), timeout: 30000, onProgress: (a) => setMsg({ tone: "info", text: `Finding your exact position… ±${a} m` }) });
      await api.post("/attendance/clock-in", { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy, timestamp: pos.timestamp });
      setMsg({ tone: "success", text: `You are clocked in (position exact to ±${Math.round(pos.coords.accuracy)} m).` }); load();
    } catch (e) {
      if (e && typeof e.code === "number" && !e.response) setMsg({ tone: "error", text: GEO_ERRORS[e.code] || GEO_ERRORS[2], help: true });
      else setMsg({ tone: "error", text: errMsg(e), help: /location|position|GPS/i.test(errMsg(e)) });
    } finally { setBusy(false); }
  };
  const clockOut = async () => { setBusy(true); try { await api.post("/attendance/clock-out"); setMsg(null); load(); } catch (e) { setMsg({ tone: "error", text: errMsg(e) }); } finally { setBusy(false); } };
  const since = st.since ? new Date(st.since + "Z").toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

  return (
    <div className={`clock ${full ? "full" : ""}`}>
      {st.clocked_in
        ? <button className="btn ghost sm" onClick={clockOut} disabled={busy}><Clock3 size={15} />In since {since} · Clock out</button>
        : <button className="btn primary sm" onClick={clockIn} disabled={busy || !st.location_set} title={st.location_set ? `You must be within ${st.radius_m} m of the exact saved point` : "The admin has not saved the exact location yet"}><Clock3 size={15} />{busy ? "Checking position…" : "Clock in"}</button>}
      {msg && <small className={`clock-msg ${msg.tone}`}>{msg.text}{msg.help && <> <button type="button" className="link" onClick={() => setHelp(true)}>How to allow location</button></>}</small>}
      {!st.location_set && !st.clocked_in && <small className="clock-msg error">The admin has not saved the exact location yet, so clock-in is off.</small>}
      {help && <Modal title="Location access" onClose={() => setHelp(false)}><LocationHelp radius={st.radius_m} open /></Modal>}
    </div>
  );
}
