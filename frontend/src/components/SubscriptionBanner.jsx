import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { useAuth } from "../auth";
import { fmtLeft, fmtStamp, ugx } from "./ui";
import { isClinicAdmin } from "../access";

// "3 days 4 hours", "5 hours 12 min", "7 min 30 s"
const long = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d} day${d === 1 ? "" : "s"} ${h} hour${h === 1 ? "" : "s"}` : h > 0 ? `${h} hour${h === 1 ? "" : "s"} ${m} min` : fmtLeft(s);
};

// Shows the time left. From five days before the end it turns into a warning for the admin (with the Renew button) and tells staff to ask the admin.
// When the time reaches zero the account is checked again and the app switches to the renewal screen.
export default function SubscriptionBanner() {
  const { user, refresh } = useAuth();
  const sub = user.clinic.subscription;
  const end = sub.active_until ? Date.parse(sub.active_until) : 0;
  const [left, setLeft] = useState(Math.max(0, Math.floor((end - Date.now()) / 1000)));
  const admin = isClinicAdmin(user);

  useEffect(() => {
    const id = setInterval(() => {
      const s = Math.max(0, Math.floor((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { clearInterval(id); refresh(); }
    }, 1000);
    return () => clearInterval(id);
  }, [end]);

  const warn = left <= (sub.warn_seconds ?? 5 * 86400);
  return (
    <div className={`sub-banner ${warn ? "warn" : ""}`} role={warn ? "alert" : undefined}>
      {warn
        ? <span><AlertTriangle size={16} style={{ verticalAlign: -3, marginRight: 6 }} /><b>{sub.trial ? "Free trial ends" : "Subscription ends"} in {long(left)}</b> ({fmtStamp(sub.active_until)}). {admin ? "Renew before then so staff are not locked out." : "Tell your clinic admin to renew it."}</span>
        : <span><b>{sub.trial ? "Free trial" : "Subscription"}:</b> active for another <b>{long(left)}</b>.</span>}
      {admin && <Link to="/app/subscription">{warn ? `Renew now (${ugx(sub.price)})` : "Manage subscription"}</Link>}
    </div>
  );
}
