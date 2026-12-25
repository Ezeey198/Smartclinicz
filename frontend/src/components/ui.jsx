import { useEffect, useRef } from "react";
import VoiceMic from "./VoiceMic";
import { X, Inbox } from "lucide-react";

const TONES = { scheduled: "amber", requested: "amber", pending: "amber", unpaid: "amber", partial: "blue", checked_in: "blue",
  in_progress: "blue", completed: "green", dispensed: "green", paid: "green", active: "green", cancelled: "coral",
  suspended: "coral", inactive: "gray", reported: "green", with_doctor: "blue", at_lab: "amber", back_to_doctor: "blue", at_pharmacy: "amber", awaiting_payment: "amber", approved: "green", rejected: "coral" };
export const toneFor = (v) => TONES[v] || "gray";
export const label = (v) => (v ? String(v).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "");
export const fmtDate = (s) => (s ? new Date(s + "Z").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
export const fmtDateTime = (s) => (s ? new Date(s + "Z").toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
export const money = (n) => (n == null ? "" : Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }));

export const Pill = ({ value, tone, children }) => <span className={`pill ${tone || toneFor(value)}`}>{children || label(value)}</span>;

// The clinic code, styled like a hospital wristband. Pharmacies (codes starting PH) get their own colour.
export const Band = ({ code, size }) => {
  const ph = String(code || "").toUpperCase().startsWith("PH");
  return <span className={`band ${ph ? "p" : "b"} ${size || ""}`}><b>{ph ? "Rx" : "+"}</b><span>{code}</span></span>;
};

export function Modal({ title, sub, onClose, children, wide }) {
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide === "xl" ? "xl" : wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button className="icon-btn close" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

// The banner at the top of every page: the page's name, what it is for, and its main actions on the right.
export const PageHead = ({ title, sub, eyebrow, children }) => (
  <div className="hero page-head"><div className="hero-text">{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="actions">{children}</div></div>
);
export const Notice = ({ tone = "info", children }) => <div className={`notice ${tone}`}>{children}</div>;
export const Empty = ({ text, children }) => (
  <div className="empty"><Inbox size={28} /><p>{text}</p>{children}</div>
);
export const Spinner = () => <div className="splash"><div className="spin" /></div>;

// A labelled field. Every field made with it has a Speak button (voice transcription), except passwords, emails, dates and choices.
export function Input({ label: l, full, hint, children, voice = true, ...p }) {
  const box = useRef(null);
  return (
    <label className={`fld ${full ? "full" : ""}`} ref={box}>
      <span>{l}{p.required && <i className="req" aria-hidden="true"> *</i>}</span>
      <span className="vrow">
        {children || <input className="input" {...p} />}
        {voice && <VoiceMic getControl={() => box.current?.querySelector("textarea, input, select")} />}
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

export const ugx = (n) => `UGX ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
export const fmtLeft = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : m > 0 ? `${m}m ${String(sec).padStart(2, "0")}s` : `${sec}s`;
};
export const fmtStamp = (s) => (s ? new Date(s.endsWith("Z") ? s : s + "Z").toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
