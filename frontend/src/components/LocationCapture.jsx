import { useState } from "react";
import { MapPin } from "lucide-react";
import api, { errMsg } from "../api";
import { Notice } from "./ui";
import LocationHelp from "./LocationHelp";
import { bestPosition, GEO_ERRORS } from "./geoReading";

// Step 1: "Use my location" reads the device's exact position. Step 2: the system works out the address, town, district and country from it
// and shows them (read-only) with a map. Step 3: the admin approves it. Nothing about the location is typed.
export default function LocationCapture({ onSaved, label = "clinic" }) {
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState(null);
  const [msg, setMsg] = useState(null);

  const [progress, setProgress] = useState(null);
  const [help, setHelp] = useState(false);
  const detect = async () => {
    setMsg(null); setFound(null); setProgress(null); setBusy(true);
    try {
      // the saved point is what every clock-in is measured against, so wait for the most exact reading the phone can give (up to 40 s)
      const pos = await bestPosition({ target: 6, timeout: 40000, onProgress: setProgress });
      const { data } = await api.post("/clinic/location/preview", { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy });
      setFound({ ...data, accuracy: pos.coords.accuracy });
    } catch (x) {
      if (x && typeof x.code === "number" && !x.response) { setMsg({ tone: "error", text: GEO_ERRORS[x.code] || GEO_ERRORS[2] }); setHelp(true); }
      else setMsg({ tone: "error", text: errMsg(x) + " Stand at the exact spot staff should clock in from (for example the main entrance), outside or by a window, and try again." });
    } finally { setBusy(false); setProgress(null); }
  };

  const approve = async () => {
    setBusy(true); setMsg(null);
    try { const { data } = await api.post("/clinic/location", { latitude: found.latitude, longitude: found.longitude, accuracy: found.accuracy }); onSaved(data); } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); setBusy(false); }
  };

  return (
    <div className="loc-capture">
      {!found ? (
        <>
          <p className="hint" style={{ marginTop: 0 }}>Stand at the exact spot where staff should clock in (for example the main entrance of the {label}) and press the button. Your browser will ask to share your location: choose <b>Allow</b>. Use a phone with GPS on (high accuracy): the position must be exact to within 15 m, and the closer to 5 m the better, because clock-in is measured from this point.</p>
          <button type="button" className="btn primary block" onClick={detect} disabled={busy}><MapPin size={16} />{busy ? `Finding your exact position…${progress ? ` ±${progress} m` : ""}` : "Use my location"}</button>
          {help && <div style={{ marginTop: 12 }}><LocationHelp place={label} open /></div>}
        </>
      ) : (
        <>
          <Notice tone={found.accuracy_m <= 10 ? "success" : "info"}>Position found, exact to about {found.accuracy_m} m. {found.accuracy_m <= 10 ? "That is exact enough for a 10 m clock-in radius." : "Usable, but a reading within 10 m is better: if you can, press Detect again outside or by a window."} Check the details below.</Notice>
          <dl className="facts">
            <dt>Street address</dt><dd>{found.address || "—"}</dd><dt>Town or city</dt><dd>{found.city || "—"}</dd><dt>District or region</dt><dd>{found.district || "—"}</dd><dt>Country</dt><dd>{found.country || "—"}</dd>
            <dt>Coordinates</dt><dd>{found.latitude}, {found.longitude}</dd>
          </dl>
          {!found.found && <Notice tone="error">The address details could not be looked up right now. You can still approve the position; the address will be filled in when you press “Refresh address” in settings.</Notice>}
          <iframe className="map" title="Detected location" loading="lazy" src={`https://www.google.com/maps?q=${found.latitude},${found.longitude}&output=embed`} />
          <div className="row" style={{ gap: 10, marginTop: 12 }}>
            <button type="button" className="btn primary" onClick={approve} disabled={busy}>{busy ? "Saving…" : `Yes, this is my ${label}'s location`}</button>
            <button type="button" className="btn ghost" onClick={detect} disabled={busy}>Detect again</button>
          </div>
        </>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
