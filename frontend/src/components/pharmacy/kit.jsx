// Small pieces shared by the pharmacy pages.
import { useState } from "react";
import { Notice } from "../ui";

// Tabs with an optional count badge: [["key", "Label", count], ...]
export const TabBar = ({ tabs, value, onChange }) => (
  <div className="tabs-line no-print">{tabs.map(([k, l, n]) => <button key={k} className={k === value ? "on" : ""} onClick={() => onChange(k)}>{l}{n > 0 && <span>{n}</span>}</button>)}</div>
);

// One place for the success / error line at the top of a page.
export function useMsg() {
  const [msg, setMsg] = useState(null);
  const ok = (text) => setMsg({ tone: "success", text });
  const bad = (text) => setMsg({ tone: "error", text });
  const view = msg && <Notice tone={msg.tone}>{msg.text}</Notice>;
  return { msg, ok, bad, clear: () => setMsg(null), view };
}

export const today = () => new Date().toISOString().slice(0, 10);
export const isAdminUser = (user) => (user.roles || [user.role]).includes("admin");
