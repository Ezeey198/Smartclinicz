import { useState } from "react";
import { MapPin } from "lucide-react";
import api, { errMsg } from "../api";
import { Notice } from "./ui";

const ERRORS = {
  1: "Location access was blocked. Allow location for this website in your browser settings, then press Use my location again.",
  2: "Your device could not work out its position. Turn on GPS or Wi-Fi and try again.",
  3: "Finding your position took too long. Try again, ideally near a window or outdoors.",
};

// Step 1: "Use my location" reads the device's exact position. Step 2: the system works out the address, town, district and country from it
// and shows them (read-only) with a map. Step 3: the admin approves it. Nothing about the location is typed.
export default function LocationCapture({ onSaved, label = "clinic" }) {
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState(null);
  const [msg, setMsg] = useState(null);

  const detect = () => {
    setMsg(null); setFound(null);
    if (!navigator.geolocation) return setMsg({ tone: "error", text: "This browser cannot detect your location. Open ClinicPro on a phone or in a browser that supports location." });
    if (window.isSecureContext === false) return setMsg({ tone: "error", text: "Location only works on a secure (https) address. Open the website with https." });
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { data } = await api.post("/clinic/location/preview", { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy });
          setFound({ ...data, accuracy: pos.coords.accuracy });
        } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } finally { setBusy(false); }
      },
      (err) => { setBusy(false); setMsg({ tone: "error", text: ERRORS[err.code] || "Could not detect your location." }); },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 },
    );
  };

  const approve = async () => {
    setBusy(true); setMsg(null);
    try { const { data } = await api.post("/clinic/location", { latitude: found.latitude, longitude: found.longitude, accuracy: found.accuracy }); onSaved(data); } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); setBusy(false); }
  };

  return (
    <div className="loc-capture">
      {!found ? (
        <>
          <p className="hint" style={{ marginTop: 0 }}>Stand inside the {label} and press the button. Your browser will ask to share your location: choose <b>Allow</b>. For the most exact position, use a phone with GPS turned on.</p>
          <button type="button" className="btn primary block" onClick={detect} disabled={busy}><MapPin size={16} />{busy ? "Finding your position…" : "Use my location"}</button>
        </>
      ) : (
        <>
          <Notice tone="success">Position found, accurate to about {found.accuracy_m} m. Check the details below.</Notice>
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
