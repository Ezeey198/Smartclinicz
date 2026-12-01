import { MapPin } from "lucide-react";
import { useAuth } from "../auth";
import LocationCapture from "./LocationCapture";

// Shown to the clinic or pharmacy admin, instead of the system, until the exact location has been detected and approved.
export default function LocationGate() {
  const { user, refresh, logout } = useAuth();
  const pharmacy = user.clinic?.clinic_class === "P";
  const label = pharmacy ? "pharmacy" : "clinic";
  return (
    <div className="link-page">
      <div className="link-card" style={{ maxWidth: 560 }}>
        <div className="brand dark">ClinicPro</div>
        <h2><MapPin size={22} style={{ verticalAlign: "-3px" }} /> Set your {label}'s location</h2>
        <p>Welcome, {user.full_name}. Before you can use <b>{user.clinic?.name}</b>, press <b>Use my location</b> so the system knows exactly where the {label} is. The address, town, district and country are filled in from that position. You do not type them.</p>
        <p className="hint" style={{ marginTop: 0 }}>This also lets staff clock in from the {label} later.</p>
        <LocationCapture label={label} onSaved={refresh} />
        <p className="hint"><button type="button" className="btn ghost sm" onClick={logout}>Sign out</button></p>
      </div>
    </div>
  );
}
