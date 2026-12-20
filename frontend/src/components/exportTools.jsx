// Printable and downloadable reports: every table and report page can be saved as a spreadsheet file (CSV, opens in Excel) or printed.
import { Download, Printer } from "lucide-react";
import { useAuth } from "../auth";

export function downloadCsv(name, header, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const text = [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
  a.download = name.endsWith(".csv") ? name : `${name}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// Download + Print buttons. `getCsv` returns { header, rows } and is only called when the person presses Download.
export function ExportBar({ name, getCsv, small }) {
  return (
    <span className="no-print export-bar">
      {getCsv && <button type="button" className={`btn ghost ${small ? "sm" : ""}`} onClick={() => { const { header, rows } = getCsv(); downloadCsv(`${name}-${new Date().toISOString().slice(0, 10)}`, header, rows); }}><Download size={15} />Download</button>}
      <button type="button" className={`btn ghost ${small ? "sm" : ""}`} onClick={() => window.print()}><Printer size={15} />Print</button>
    </span>
  );
}

// Shown only on paper: the clinic, the report and when it was printed. Staff names are not printed on anything a patient receives, but a staff report names who printed it.
export function PrintHeader({ title, sub }) {
  const { user } = useAuth();
  return (
    <div className="print-only print-head">
      <h2>{user.clinic?.name}</h2>
      <h3>{title}</h3>
      {sub && <p>{sub}</p>}
      <p>Printed {new Date().toLocaleString()} by {user.full_name}</p>
    </div>
  );
}
