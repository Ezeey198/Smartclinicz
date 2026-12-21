import { useRef, useState } from "react";
import { Cross, HeartPulse, Pill, Stethoscope, Syringe, Activity, ShieldPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { errMsg } from "../api";
import { Band, Input, Notice } from "../components/ui";

// /login is for clinic and pharmacy staff only. The superadmin page is the same form at /superadmin, which is not linked anywhere.
export default function Login({ superadmin = false }) {
  const { login } = useAuth();
  const nav = useNavigate();
  const mode = superadmin ? "super" : "clinic";
  const [f, setF] = useState({ clinic_code: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const u = await login({ clinic_code: mode === "clinic" ? f.clinic_code : null, email: f.email, password: f.password });
      nav(u.is_superadmin ? "/super" : "/app");
    } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };

  // Staff login: only the sign-in box, centred, floating over a moving background. The card leans a little towards the pointer.
  const stage = useRef(null);
  const lean = (e) => {
    const el = stage.current; if (!el) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * 7).toFixed(2)}deg`); el.style.setProperty("--ry", `${(x * 9).toFixed(2)}deg`);
    el.style.setProperty("--px", `${(x * 30).toFixed(1)}px`); el.style.setProperty("--py", `${(y * 30).toFixed(1)}px`);
  };
  const rest = () => { const el = stage.current; if (el) ["--rx", "--ry", "--px", "--py"].forEach((k) => el.style.removeProperty(k)); };
  const floaters = [[Cross, 8, 12, 0, 26], [HeartPulse, 82, 18, 3, 30], [Pill, 18, 70, 6, 24], [Stethoscope, 74, 74, 2, 32], [Syringe, 46, 8, 8, 22], [Activity, 90, 48, 5, 26], [ShieldPlus, 5, 44, 9, 28], [Cross, 60, 86, 4, 18], [Pill, 35, 90, 7, 20], [HeartPulse, 28, 30, 1, 20]];
  if (!superadmin) {
    return (
      <div className="login-stage" ref={stage} onPointerMove={lean} onPointerLeave={rest}>
        <i className="orb o1" /><i className="orb o2" /><i className="orb o3" />
        {floaters.map(([Icon, x, y, d, size], i) => <span key={i} className="floater" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-d}s`, animationDuration: `${14 + (i % 4) * 3}s` }}><Icon size={size} strokeWidth={1.6} /></span>)}
        <svg className="ecg" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60 H300 L330 60 L350 20 L380 100 L405 40 L425 60 H700 L730 60 L750 15 L780 105 L805 45 L825 60 H1200" /></svg>
        <form className="login-card" onSubmit={submit}>
          {err && <Notice tone="error">{err}</Notice>}
          <Input label="Clinic code" value={f.clinic_code} onChange={set("clinic_code")} placeholder="CL-7K3MQ2" required autoCapitalize="characters" />
          <Input label="Email" type="email" value={f.email} onChange={set("email")} required autoComplete="username" />
          <Input label="Password" type="password" value={f.password} onChange={set("password")} required autoComplete="current-password" />
          <button className="btn primary block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
      </div>
    );
  }

  return (
    <div className="auth">
      <section className="auth-art">
        <div className="brand">MediCare</div>
        <h1>{superadmin ? "System administration." : "Your clinic opens with its code."}</h1>
        <p>{superadmin ? "Register clinics and pharmacies, approve them and watch subscriptions." : "Every clinic gets its own code. Your clinic admin shares it when your account is created. Keep it handy, like a wristband."}</p>
        {!superadmin && <div className="band-demo"><Band code="CL-XXXXXX" size="xl" /><Band code="PH-XXXXXX" size="xl" /></div>}
      </section>
      <section className="auth-form">
        <form onSubmit={submit}>
          <h2>{superadmin ? "Superadmin sign in" : "Sign in"}</h2>
          {err && <Notice tone="error">{err}</Notice>}
          {mode === "clinic" && <Input label="Clinic code" value={f.clinic_code} onChange={set("clinic_code")} placeholder="CL-7K3MQ2" required autoCapitalize="characters" />}
          <Input label="Email" type="email" value={f.email} onChange={set("email")} required autoComplete="username" />
          <Input label="Password" type="password" value={f.password} onChange={set("password")} required autoComplete="current-password" />
          <button className="btn primary block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          {!superadmin && <p className="hint">New here? Open the activation link in your email to set your password first.</p>}
        </form>
      </section>
    </div>
  );
}
