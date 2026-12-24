import { useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";

// Several related pages under one sidebar item. The open tab is kept in the address (?tab=...), so a link or a reload opens the same tab, and only the open
// tab is loaded. A tab whose module the person cannot open is left out. tabs: [{ key, label, element, module? }]
export default function TabbedPage({ tabs, start }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const shown = tabs.filter((t) => !t.module || user.modules?.[t.module]);
  if (shown.length === 0) return null;
  const on = shown.find((t) => t.key === (params.get("tab") || start)) || shown[0];
  return (
    <>
      {shown.length > 1 && (
        <div className="page-tabs no-print" role="tablist">
          {shown.map((t) => <button key={t.key} type="button" role="tab" aria-selected={t.key === on.key} className={t.key === on.key ? "on" : ""} onClick={() => setParams({ tab: t.key }, { replace: true })}>{t.label}</button>)}
        </div>)}
      <div key={on.key}>{on.element}</div>
    </>
  );
}
