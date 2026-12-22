import { MapPin } from "lucide-react";

// What to do about location access. Every person allows it on their own phone, once per browser: the website cannot switch it on for them.
export default function LocationHelp({ place = "clinic", radius = 10, open = false }) {
  const Step = ({ title, children }) => <details className="loc-help-item" open={open}><summary>{title}</summary><div>{children}</div></details>;
  return (
    <div className="loc-help">
      <p className="hint" style={{ margin: "0 0 8px" }}><MapPin size={14} style={{ verticalAlign: -2 }} /> Clock-in checks the phone's position against the exact point saved for this {place}. It works only when <b>location access is allowed</b> for this website and the phone's <b>GPS is on with precise (high accuracy) location</b>. Each staff member allows it once on their own phone.</p>
      <Step title="Android (Chrome)"><ol><li>Pull down the top of the screen and turn <b>Location</b> on. In Location settings choose <b>High accuracy</b> (or turn on <b>Google Location Accuracy</b>).</li><li>In Chrome tap the padlock (or the settings icon) next to the website address, then <b>Permissions</b> (or <b>Site settings</b>) → <b>Location</b> → <b>Allow</b>. Turn <b>Use precise location</b> on.</li><li>Reload the page and press <b>Clock in</b> again.</li></ol></Step>
      <Step title="iPhone (Safari)"><ol><li><b>Settings → Privacy &amp; Security → Location Services</b>: turn it on.</li><li>Scroll to <b>Safari Websites</b> and choose <b>While Using the App</b>, and switch <b>Precise Location</b> on.</li><li>In Safari tap <b>aA</b> beside the address → <b>Website Settings → Location → Allow</b>, then reload.</li></ol></Step>
      <Step title="Computer (Chrome, Edge, Firefox)"><ol><li>Click the padlock beside the website address → <b>Site settings</b> (or <b>Permissions</b>) → <b>Location</b> → <b>Allow</b>.</li><li>Reload the page. Computers without GPS find their position from Wi-Fi and can be off by hundreds of metres, so clock in from a phone.</li></ol></Step>
      <Step title="Still refused?"><ul><li>You must be within <b>{radius} m</b> of the exact saved point (for example the main entrance), and your phone's reading must be accurate to about {Math.max(15, radius)} m.</li><li>Stand outside or by a window for a few seconds so the GPS can settle. Indoors and in basements the reading is usually too vague.</li><li>Turn off any VPN or &ldquo;fake location&rdquo; app and make sure the phone's date and time are automatic.</li><li>If the {place} admin has not saved the exact location yet, clock-in cannot work: ask the admin to do it in {place === "pharmacy" ? "Pharmacy" : "Clinic"} settings.</li></ul></Step>
    </div>
  );
}
