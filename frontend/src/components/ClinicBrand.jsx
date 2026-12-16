// The clinic's (or pharmacy's) own badge and name. It takes the place of the ClinicPro name and icon at the top left of every account.
// With no badge uploaded yet, a tile with the first letters of the name stands in for it.
const initials = (name = "") => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "C";

export function Badge({ clinic, size = 40 }) {
  return clinic.badge
    ? <img className="badge-img" src={clinic.badge} alt="" style={{ width: size, height: size }} />
    : <span className="badge-tile" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42 }}>{initials(clinic.name)}</span>;
}

export default function ClinicBrand({ clinic, size = 40, dark = false }) {
  return <div className={`brand clinic-brand ${dark ? "dark" : ""}`}><Badge clinic={clinic} size={size} /><span className="brand-name">{clinic.name}</span></div>;
}
