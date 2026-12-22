import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { Band, Input, Notice, PageHead, Spinner } from "../../components/ui";
import { Badge } from "../../components/ClinicBrand";
import LocationCapture from "../../components/LocationCapture";
import LocationHelp from "../../components/LocationHelp";
import { bestPosition, GEO_ERRORS } from "../../components/geoReading";

// Shrinks the chosen picture to at most 256 pixels (keeping its shape and any transparency) so the badge stays small.
const toBadge = (file) => new Promise((resolve, reject) => {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return reject(new Error("Choose a PNG, JPG or WebP picture."));
  const r = new FileReader();
  r.onerror = () => reject(new Error("That file could not be read."));
  r.onload = () => {
    const img = new Image();
    img.onerror = () => reject(new Error("That picture could not be opened."));
    img.onload = () => {
      const k = Math.min(1, 256 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      let out = c.toDataURL("image/png");
      if (out.length > 250000) out = c.toDataURL("image/jpeg", 0.85);
      resolve(out);
    };
    img.src = r.result;
  };
  r.readAsDataURL(file);
});

const FIELDS = [["name", "Clinic name", true], ["registration_number", "Registration number"], ["license_number", "Health licence number"], ["email", "Clinic email"], ["phone", "Clinic phone"], ["website", "Website"], ["po_box", "P.O. Box (written on the clinic stamp)"]];

export default function ClinicSettings() {
  const { refresh } = useAuth();
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [changing, setChanging] = useState(false);
  const [radius, setRadius] = useState(null);
  const [test, setTest] = useState(null);       // result of the 'test my position' check
  const [testing, setTesting] = useState(false);
  useEffect(() => { api.get("/clinic/profile").then((r) => setF(r.data)); }, []);
  if (!f) return <Spinner />;
  const ph = f.clinic_class === "P";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try {
      const { latitude, longitude, address, city, district, country, badge, location_accuracy_m, location_set_at, location_set_by, clock_radius_m, location_set, ...typed } = f;         // the location is never saved from this form
      setF({ ...f, ...(await api.patch("/clinic/profile", typed)).data }); setMsg({ tone: "success", text: "Details saved." });
    } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); }
  };
  const pickBadge = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    try { const { data } = await api.put("/clinic/badge", { image: await toBadge(file) }); setF({ ...f, badge: data.badge }); setMsg({ tone: "success", text: "Badge saved. It now shows at the top left of every account." }); refresh(); } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); }
  };
  const removeBadge = async () => { try { await api.delete("/clinic/badge"); setF({ ...f, badge: null }); setMsg({ tone: "success", text: "Badge removed." }); refresh(); } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } };
  const saved = (data) => { setF({ ...f, ...data }); setChanging(false); setMsg({ tone: "success", text: data.address_found === false ? "Location saved. The address could not be looked up yet; press Refresh address in a moment." : "Location saved. The address details were filled in from it." }); refresh(); };
  const saveRadius = async () => {
    try { const { data } = await api.patch("/clinic/clock-radius", { radius_m: Number(radius ?? f.clock_radius_m) }); setF({ ...f, ...data }); setRadius(null); setTest(null); setMsg({ tone: "success", text: `Clock-in radius is now ${data.clock_radius_m} m.` }); }
    catch (x) { setMsg({ tone: "error", text: errMsg(x) }); }
  };
  const testPosition = async () => {
    setTest(null); setMsg(null); setTesting(true);
    try {
      const pos = await bestPosition({ target: 6, timeout: 25000, onProgress: (a) => setTest({ progress: a }) });
      const { data } = await api.post("/attendance/check", { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy });
      setTest(data);
    } catch (x) { setTest(null); setMsg({ tone: "error", text: x && typeof x.code === "number" && !x.response ? GEO_ERRORS[x.code] || GEO_ERRORS[2] : errMsg(x) }); }
    finally { setTesting(false); }
  };
  const goodness = f.location_accuracy_m == null ? null : f.location_accuracy_m <= 10 ? ["success", "Exact"] : f.location_accuracy_m <= 15 ? ["info", "Acceptable"] : ["error", "Weak"];
  const refreshAddress = async () => { try { setF({ ...f, ...(await api.post("/clinic/location/refresh-address")).data }); setMsg({ tone: "success", text: "Address refreshed from the saved location." }); } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } };
  return (
    <>
      <PageHead title={ph ? "Pharmacy settings" : "Clinic settings"} sub={ph ? "Your pharmacy's profile." : "Your clinic's profile."} />
      <div className="panel pad">
        <div className="detail-top"><Band code={f.code} cls={f.clinic_class} size="lg" />
          <span className="sub">{ph ? "Pharmacy" : "Clinic"}. The code is set by the system administrator.</span></div>
        <div className="badge-edit">
          <Badge clinic={f} size={72} />
          <div>
            <h3 style={{ margin: "0 0 4px" }}>{ph ? "Pharmacy badge" : "Clinic badge"}</h3>
            <p className="hint" style={{ margin: "0 0 8px" }}>Your logo. It replaces the ClinicPro name and icon at the top left of every account, with your {ph ? "pharmacy" : "clinic"}'s name beside it, and it appears on printed documents. A square picture works best.</p>
            <div className="row" style={{ gap: 8 }}>
              <label className="btn primary sm" style={{ cursor: "pointer" }}>{f.badge ? "Change badge" : "Upload badge"}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickBadge} /></label>
              {f.badge && <button type="button" className="btn ghost sm" onClick={removeBadge}>Remove</button>}
            </div>
          </div>
        </div>
        <form onSubmit={save}>
          <div className="grid2">{FIELDS.map(([k, l, full]) => <Input key={k} full={full} label={ph && k === "name" ? "Pharmacy name" : l} value={f[k] || ""} onChange={set(k)} />)}
            <Input full label={ph ? "About the pharmacy" : "About the clinic"}><textarea className="input" rows={3} value={f.description || ""} onChange={set("description")} /></Input></div>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="modal-foot"><button className="btn primary">Save details</button></div>
        </form>

        <h3 className="section">Location and clock-in</h3>
        <p className="hint" style={{ marginTop: 0 }}>The address, town, district and country come from the exact position you approved with <b>Use my location</b>. They cannot be typed. That same point is what staff clock in against.</p>
        <dl className="facts">
          <dt>Street address</dt><dd>{f.address || "—"}</dd><dt>Town or city</dt><dd>{f.city || "—"}</dd><dt>District or region</dt><dd>{f.district || "—"}</dd><dt>Country</dt><dd>{f.country || "—"}</dd>
          <dt>Exact point</dt><dd>{f.location_set ? <>{f.latitude}, {f.longitude} · <a href={`https://www.google.com/maps?q=${f.latitude},${f.longitude}`} target="_blank" rel="noreferrer">open in Maps</a></> : "Not set. Staff cannot clock in until you save it."}</dd>
          {f.location_set && <><dt>How exact it was</dt><dd>{f.location_accuracy_m != null ? <>±{f.location_accuracy_m} m {goodness && <span className={`pill ${goodness[0]}`}>{goodness[1]}</span>}</> : "Saved before accuracy was recorded: press Update from my location to re-save it exactly."}</dd>
            <dt>Saved</dt><dd>{f.location_set_at ? `${new Date(f.location_set_at + "Z").toLocaleString()}${f.location_set_by ? ` by ${f.location_set_by}` : ""}` : "—"}</dd></>}
          <dt>Clock-in radius</dt><dd><b>{f.clock_radius_m} m</b> around the exact point</dd>
        </dl>
        {f.location_set && <iframe className="map" title="Location" loading="lazy" src={`https://www.google.com/maps?q=${f.latitude},${f.longitude}&output=embed`} />}
        {changing ? (
          <>
            <LocationCapture label={ph ? "pharmacy" : "clinic"} onSaved={saved} />
            <button type="button" className="btn ghost sm" onClick={() => setChanging(false)}>Cancel</button>
          </>
        ) : (
          <div className="row" style={{ gap: 10 }}>
            <button type="button" className="btn ghost" onClick={() => setChanging(true)}><MapPin size={15} />{f.location_set ? "Update from my location" : "Save the exact location"}</button>
            {f.location_set && !f.address && <button type="button" className="btn ghost" onClick={refreshAddress}>Refresh address</button>}
          </div>
        )}

        <h4 style={{ margin: "22px 0 6px" }}>Clock-in rules</h4>
        <ul className="hint" style={{ marginTop: 0, paddingLeft: 18 }}>
          <li>Staff can clock in only when their phone is within <b>{f.clock_radius_m} m</b> of the exact point above. Ten metres is the default, enough for the door and the building, not the street.</li>
          <li>The phone's own reading must also be exact to about <b>{Math.max(15, f.clock_radius_m)} m</b>. A vague reading is refused, because it could not prove where the person is. The phone listens for up to 30 seconds and keeps its best reading.</li>
          <li>Each clock-in records the distance and the accuracy. The Attendance page shows them. Anything you change here is written to the audit trail.</li>
          <li>Save the point from the spot staff should clock in from (for example the main entrance), outdoors, with GPS on. If you move the entrance, save the point again.</li>
        </ul>
        <div className="row" style={{ gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <Input label="Clock-in radius (metres, 5 to 100)" type="number" min="5" max="100" step="1" value={radius ?? f.clock_radius_m} onChange={(e) => setRadius(e.target.value)} />
          <button type="button" className="btn primary" onClick={saveRadius} disabled={radius == null || Number(radius) === f.clock_radius_m}>Save radius</button>
          {f.location_set && <button type="button" className="btn ghost" onClick={testPosition} disabled={testing}>{testing ? `Measuring… ${test?.progress ? `±${test.progress} m` : ""}` : "Test my position"}</button>}
        </div>
        {test && test.distance_m !== undefined && (
          <Notice tone={test.would_be_accepted ? "success" : "error"}>
            You are <b>{test.distance_m} m</b> from the exact point (phone accuracy ±{test.accuracy_m} m, radius {test.radius_m} m). {test.would_be_accepted ? "A clock-in from here would be accepted." : !test.exact_enough ? "A clock-in would be refused: the reading is too vague. Try outdoors." : "A clock-in would be refused: you are outside the radius."}
          </Notice>)}

        <h4 style={{ margin: "22px 0 6px" }}>Location access on phones</h4>
        <LocationHelp place={ph ? "pharmacy" : "clinic"} radius={f.clock_radius_m} />
      </div>
    </>
  );
}
