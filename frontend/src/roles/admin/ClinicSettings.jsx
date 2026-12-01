import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { Band, Input, Notice, PageHead, Spinner } from "../../components/ui";
import LocationCapture from "../../components/LocationCapture";

const FIELDS = [["name", "Clinic name", true], ["registration_number", "Registration number"], ["license_number", "Health licence number"], ["email", "Clinic email"], ["phone", "Clinic phone"], ["website", "Website"]];

export default function ClinicSettings() {
  const { refresh } = useAuth();
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [changing, setChanging] = useState(false);
  useEffect(() => { api.get("/clinic/profile").then((r) => setF(r.data)); }, []);
  if (!f) return <Spinner />;
  const ph = f.clinic_class === "P";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try {
      const { latitude, longitude, address, city, district, country, ...typed } = f;         // the location is never saved from this form
      setF({ ...f, ...(await api.patch("/clinic/profile", typed)).data }); setMsg({ tone: "success", text: "Details saved." });
    } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); }
  };
  const saved = (data) => { setF({ ...f, ...data }); setChanging(false); setMsg({ tone: "success", text: data.address_found === false ? "Location saved. The address could not be looked up yet; press Refresh address in a moment." : "Location saved. The address details were filled in from it." }); refresh(); };
  const refreshAddress = async () => { try { setF({ ...f, ...(await api.post("/clinic/location/refresh-address")).data }); setMsg({ tone: "success", text: "Address refreshed from the saved location." }); } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } };
  return (
    <>
      <PageHead title={ph ? "Pharmacy settings" : "Clinic settings"} sub={ph ? "Your pharmacy's profile." : "Your clinic's profile."} />
      <div className="panel pad">
        <div className="detail-top"><Band code={f.code} cls={f.clinic_class} size="lg" />
          <span className="sub">{ph ? "Pharmacy" : "Clinic"}. The code is set by the system administrator.</span></div>
        <form onSubmit={save}>
          <div className="grid2">{FIELDS.map(([k, l, full]) => <Input key={k} full={full} label={ph && k === "name" ? "Pharmacy name" : l} value={f[k] || ""} onChange={set(k)} />)}
            <Input full label={ph ? "About the pharmacy" : "About the clinic"}><textarea className="input" rows={3} value={f.description || ""} onChange={set("description")} /></Input></div>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="modal-foot"><button className="btn primary">Save details</button></div>
        </form>

        <h3 className="section">Location</h3>
        <p className="hint" style={{ marginTop: 0 }}>The address, town, district and country come from the exact position you approved with <b>Use my location</b>. They cannot be typed.</p>
        <dl className="facts">
          <dt>Street address</dt><dd>{f.address || "—"}</dd><dt>Town or city</dt><dd>{f.city || "—"}</dd><dt>District or region</dt><dd>{f.district || "—"}</dd><dt>Country</dt><dd>{f.country || "—"}</dd>
          <dt>Coordinates</dt><dd>{f.location_set ? `${f.latitude}, ${f.longitude}` : "Not set"}</dd>
        </dl>
        {f.location_set && <iframe className="map" title="Location" loading="lazy" src={`https://www.google.com/maps?q=${f.latitude},${f.longitude}&output=embed`} />}
        {changing ? (
          <>
            <LocationCapture label={ph ? "pharmacy" : "clinic"} onSaved={saved} />
            <button type="button" className="btn ghost sm" onClick={() => setChanging(false)}>Cancel</button>
          </>
        ) : (
          <div className="row" style={{ gap: 10 }}>
            <button type="button" className="btn ghost" onClick={() => setChanging(true)}><MapPin size={15} />Update from my location</button>
            {f.location_set && !f.address && <button type="button" className="btn ghost" onClick={refreshAddress}>Refresh address</button>}
          </div>
        )}
      </div>
    </>
  );
}
