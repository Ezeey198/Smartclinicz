import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { Band, Input, Notice, PageHead, Spinner } from "../../components/ui";
import { Badge } from "../../components/ClinicBrand";
import LocationCapture from "../../components/LocationCapture";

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
  useEffect(() => { api.get("/clinic/profile").then((r) => setF(r.data)); }, []);
  if (!f) return <Spinner />;
  const ph = f.clinic_class === "P";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try {
      const { latitude, longitude, address, city, district, country, badge, ...typed } = f;         // the location is never saved from this form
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
