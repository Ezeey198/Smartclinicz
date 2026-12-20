// Cashbook, bank reconciliation, budgets, financial statements and periodic reports.
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import api, { errMsg } from "../../api";
import FormModal from "../../components/FormModal";
import { Empty, Notice, PageHead, Pill, Spinner, fmtStamp, label, money } from "../../components/ui";
import { ExportBar, PrintHeader } from "../../components/exportTools";
import { bankEntryFields, budgetFields } from "../../config/opsSchemas";

const iso = (d) => d.toISOString().slice(0, 10);
const monthStart = () => { const d = new Date(); d.setDate(1); return iso(d); };

function Range({ range, setRange, go }) {
  return (
    <div className="range-bar no-print">
      <label>From<input className="input" type="date" value={range.start} max={range.end} onChange={(e) => setRange({ ...range, start: e.target.value })} /></label>
      <label>To<input className="input" type="date" value={range.end} min={range.start} onChange={(e) => setRange({ ...range, end: e.target.value })} /></label>
      <button className="btn primary" onClick={go}>Show</button>
    </div>
  );
}
const Strip = ({ cells }) => <div className="strip">{cells.map(([l, n, cls]) => <div key={l} className="strip-item"><b className={cls}>{typeof n === "number" ? money(n) : n}</b><span>{l}</span></div>)}</div>;

// ---------------------------------------------------------------- cashbook
export function Cashbook() {
  const [range, setRange] = useState({ start: monthStart(), end: iso(new Date()) });
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = (r = range) => { setErr(""); setD(null); api.get("/fin/cashbook", { params: r }).then((x) => setD(x.data)).catch((e) => setErr(errMsg(e))); };
  useEffect(() => { load(); }, []);
  const csv = () => ({ header: ["Date", "Reference", "Description", "Method", "Money in", "Money out", "Balance"],
    rows: [["", "", "Opening balance", "", "", "", d.opening], ...d.rows.map((r) => [r.created_at, r.reference, r.description, r.method, r.amount > 0 ? r.amount : "", r.amount < 0 ? -r.amount : "", r.balance_after]), ["", "", "Closing balance", "", d.money_in, d.money_out, d.closing]] });
  return (
    <>
      <PageHead title="Cashbook" sub="Every shilling in and out of the clinic wallet, with a running balance.">{d && <ExportBar name="cashbook" getCsv={csv} />}</PageHead>
      <Range range={range} setRange={setRange} go={() => load()} />
      {err && <Notice tone="error">{err}</Notice>}
      {!d ? !err && <Spinner /> : (
        <div className="stack-gap">
          <PrintHeader title="Cashbook" sub={`${d.start} to ${d.end}`} />
          <Strip cells={[["Opening balance", d.opening], ["Money in", d.money_in, "pos"], ["Money out", d.money_out, "neg"], ["Closing balance", d.closing], ["Wallet now", d.balance_now]]} />
          <div className="strip">{Object.entries(d.by_method).map(([m, v]) => <div key={m} className="strip-item"><b className={v < 0 ? "neg" : ""}>{money(v)}</b><span>{label(m)} (net)</span></div>)}</div>
          <div className="panel">{d.rows.length === 0 ? <Empty text="No cash movements in this period." /> : (
            <div className="scroll"><table className="table"><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Method</th><th>In</th><th>Out</th><th>Balance</th></tr></thead>
              <tbody>{d.rows.map((r) => <tr key={r.id}><td>{fmtStamp(r.created_at)}</td><td><Pill tone="gray">{label(r.kind)}</Pill></td><td>{r.description}<div className="sub">{r.reference}</div></td><td>{label(r.method)}</td>
                <td className="pos">{r.amount > 0 ? money(r.amount) : ""}</td><td className="neg">{r.amount < 0 ? money(-r.amount) : ""}</td><td>{money(r.balance_after)}</td></tr>)}</tbody></table></div>)}</div>
        </div>)}
    </>
  );
}

// ---------------------------------------------------------------- bank reconciliation
export function Reconciliation() {
  const [accounts, setAccounts] = useState(null);
  const [acc, setAcc] = useState("");
  const [entries, setEntries] = useState([]);
  const [statement, setStatement] = useState("");
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);
  useEffect(() => { api.get("/bank_accounts").then((r) => { const a = r.data.filter((x) => x.status === "active"); setAccounts(a); if (a[0]) setAcc(String(a[0].id)); }).catch((e) => setMsg({ tone: "error", text: errMsg(e) })); }, []);
  const load = () => api.get("/bank_entries").then((r) => setEntries(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) }));
  useEffect(() => { load(); }, []);
  const account = (accounts || []).find((a) => String(a.id) === acc);
  const mine = useMemo(() => entries.filter((e) => String(e.bank_account_id) === acc).sort((a, b) => (a.entry_date || "").localeCompare(b.entry_date || "")), [entries, acc]);
  const net = (list) => list.reduce((s, e) => s + (e.money_in || 0) - (e.money_out || 0), 0);
  const book = (account?.opening_balance || 0) + net(mine);
  const cleared = (account?.opening_balance || 0) + net(mine.filter((e) => e.reconciled));
  const diff = statement === "" ? null : Number(statement) - cleared;
  const toggle = async (e) => { try { await api.patch(`/bank_entries/${e.id}`, { reconciled: e.reconciled ? "no" : "yes" }); load(); } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } };
  if (!accounts) return <Spinner />;
  const csv = () => ({ header: ["Date", "Description", "Reference", "In", "Out", "Reconciled"], rows: mine.map((e) => [e.entry_date, e.description, e.reference, e.money_in, e.money_out, e.reconciled ? "yes" : "no"]) });
  return (
    <>
      <PageHead title="Bank reconciliation" sub="Tick each entry that appears on the bank statement. When the cleared balance equals the statement balance, the account is reconciled.">
        <ExportBar name="bank-reconciliation" getCsv={csv} small />
        {account && <button className="btn primary" onClick={() => setEdit({ bank_account_id: account.id })}><Plus size={16} />Add bank entry</button>}
      </PageHead>
      <PrintHeader title="Bank reconciliation" sub={account ? `${account.name} · ${account.bank || ""}` : ""} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {accounts.length === 0 ? <Notice>Add a bank account first (Bank accounts page).</Notice> : (
        <div className="stack-gap">
          <div className="range-bar no-print">
            <label>Bank account<select className="input" value={acc} onChange={(e) => setAcc(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label>Balance on the bank statement<input className="input" type="number" step="any" value={statement} onChange={(e) => setStatement(e.target.value)} placeholder="Enter it from the statement" /></label>
          </div>
          <Strip cells={[["Book balance (all entries)", book], ["Cleared balance (ticked)", cleared], ["Not yet on statement", net(mine.filter((e) => !e.reconciled))],
            ["Difference to statement", diff == null ? "—" : diff, diff == null ? "" : Math.abs(diff) < 0.5 ? "pos" : "neg"]]} />
          {diff != null && <Notice tone={Math.abs(diff) < 0.5 ? "success" : "error"}>{Math.abs(diff) < 0.5 ? "Reconciled: the cleared balance equals the bank statement." : `Not reconciled: the cleared balance is UGX ${money(Math.abs(diff))} ${diff > 0 ? "below" : "above"} the statement. Check for missing entries.`}</Notice>}
          <div className="panel">{mine.length === 0 ? <Empty text="No entries for this account yet." /> : (
            <div className="scroll"><table className="table"><thead><tr><th>Cleared</th><th>Date</th><th>Description</th><th>Reference</th><th>In</th><th>Out</th><th /></tr></thead>
              <tbody>{mine.map((e) => <tr key={e.id}><td><input type="checkbox" checked={!!e.reconciled} onChange={() => toggle(e)} aria-label="Appears on the bank statement" /></td><td>{e.entry_date}</td><td>{e.description}</td><td>{e.reference}</td>
                <td className="pos">{e.money_in ? money(e.money_in) : ""}</td><td className="neg">{e.money_out ? money(e.money_out) : ""}</td><td className="row-actions"><button className="btn sm ghost" onClick={() => setEdit(e)}>Edit</button></td></tr>)}</tbody></table></div>)}</div>
        </div>)}
      {edit && <FormModal module="bank_entries" single="bank entry" fields={bankEntryFields} row={edit} readOnly={false} lists={{ bank_account_id: accounts.map((a) => ({ value: a.id, label: a.name })) }} defaults={{ entry_date: iso(new Date()) }}
        onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
    </>
  );
}

// ---------------------------------------------------------------- budget against actual spending
export function Budgets() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(null);
  const load = () => { setD(null); api.get("/fin/budget-report", { params: { month } }).then((r) => setD(r.data)).catch((e) => setErr(errMsg(e))); };
  useEffect(load, [month]);
  const csv = () => ({ header: ["Category", "Budget", "Spent", "Remaining", "Used %"], rows: d.lines.map((l) => [l.category, l.budget, l.actual, l.remaining, l.used_pct]) });
  return (
    <>
      <PageHead title="Budget management" sub="Plan spending by category for each month and watch it against what was really spent.">
        {d && <ExportBar name="budget" getCsv={csv} small />}<button className="btn primary" onClick={() => setEdit({ period: month })}><Plus size={16} />Set a budget</button>
      </PageHead>
      <PrintHeader title="Budget management" sub={month} />
      <div className="range-bar no-print"><label>Month<input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label></div>
      {err && <Notice tone="error">{err}</Notice>}
      {!d ? !err && <Spinner /> : (
        <div className="stack-gap">
          <Strip cells={[["Total budget", d.total_budget], ["Total spent", d.total_actual], ["Left", d.total_budget - d.total_actual, d.total_budget - d.total_actual < 0 ? "neg" : "pos"]]} />
          <div className="panel">{d.lines.length === 0 ? <Empty text="No budget set for this month." /> : (
            <table className="table"><thead><tr><th>Category</th><th>Budget</th><th>Spent</th><th>Remaining</th><th style={{ width: "26%" }}>Used</th><th /></tr></thead>
              <tbody>{d.lines.map((l) => <tr key={l.id}><td><b>{l.category}</b></td><td>{money(l.budget)}</td><td>{money(l.actual)}</td><td className={l.remaining < 0 ? "neg" : ""}>{money(l.remaining)}</td>
                <td><div className={`meter ${l.over ? "over" : ""}`}><i style={{ width: `${Math.min(100, l.used_pct || 0)}%` }} /></div><small>{l.used_pct == null ? "" : `${l.used_pct}%`}{l.over ? " · over budget" : ""}</small></td>
                <td className="row-actions"><button className="btn sm ghost" onClick={() => setEdit({ id: l.id, period: month, category: l.category, amount: l.budget })}>Edit</button></td></tr>)}</tbody></table>)}</div>
          {d.unbudgeted.length > 0 && <><h3 className="section">Spending with no budget</h3><div className="panel"><table className="table"><tbody>{d.unbudgeted.map((u) => <tr key={u.category}><td><b>{u.category}</b></td><td>{money(u.actual)}</td></tr>)}</tbody></table></div></>}
        </div>)}
      {edit && <FormModal module="budgets" single="budget line" fields={budgetFields} row={edit} readOnly={false} lists={{}} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load(); }} />}
    </>
  );
}

// ---------------------------------------------------------------- financial statements
export function Statements() {
  const [range, setRange] = useState({ start: monthStart(), end: iso(new Date()) });
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = (r = range) => { setErr(""); setD(null); api.get("/fin/statements", { params: r }).then((x) => setD(x.data)).catch((e) => setErr(errMsg(e))); };
  useEffect(() => { load(); }, []);
  const rows = d && [
    ["INCOME", null], ["Billed to patients (invoices raised)", d.income.billed], ["Collected from patients", d.income.collected, "pos"],
    ...Object.entries(d.income.by_method).map(([m, v]) => [`   of which ${label(m)}`, v]),
    ["EXPENDITURE", null], ...Object.entries(d.income.expenses_by_category).map(([c, v]) => [`   ${c}`, -v]), ["Salaries paid", -d.income.salaries], ["Supplier payments", -d.income.supplier_payments], ["Refunds paid", -d.income.refunds],
    ["NET SURPLUS / (DEFICIT)", d.income.net, d.income.net < 0 ? "neg" : "pos"],
    ["FINANCIAL POSITION (today)", null], ["Clinic wallet (cash)", d.position.wallet_cash], ["Bank accounts", d.position.bank], ["Owed by patients (receivable)", d.position.receivables], ["Owed to suppliers (payable)", -d.position.payables],
    ["NET POSITION", d.position.net_position, d.position.net_position < 0 ? "neg" : "pos"]];
  return (
    <>
      <PageHead title="Financial statements" sub="Income and expenditure for a period (cash basis), and the clinic's financial position today.">{d && <ExportBar name="financial-statements" getCsv={() => ({ header: ["Item", "UGX"], rows: rows.map(([l, v]) => [l, v ?? ""]) })} />}</PageHead>
      <Range range={range} setRange={setRange} go={() => load()} />
      {err && <Notice tone="error">{err}</Notice>}
      {!d ? !err && <Spinner /> : (
        <>
          <PrintHeader title="Financial statements" sub={`${d.start} to ${d.end}`} />
          <div className="panel"><table className="table"><tbody>{rows.map(([l, v, cls], i) => v === null
            ? <tr key={i}><td colSpan={2}><b>{l}</b></td></tr> : <tr key={i}><td style={{ whiteSpace: "pre" }}>{l}</td><td className={cls} style={{ textAlign: "right" }}>{v < 0 ? `(${money(-v)})` : money(v)}</td></tr>)}</tbody></table></div>
          {d.bank_accounts.length > 0 && <><h3 className="section">Bank balances</h3><div className="panel"><table className="table"><tbody>{d.bank_accounts.map((b) => <tr key={b.id}><td>{b.name}</td><td style={{ textAlign: "right" }}>{money(b.balance)}</td></tr>)}</tbody></table></div></>}
        </>)}
    </>
  );
}

// ---------------------------------------------------------------- daily, weekly, monthly and annual reports
export function Reports() {
  const [period, setPeriod] = useState("daily");
  const [date, setDate] = useState(iso(new Date()));
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = () => { setErr(""); setD(null); api.get("/fin/report", { params: { period, date } }).then((r) => setD(r.data)).catch((e) => setErr(errMsg(e))); };
  useEffect(load, [period, date]);
  const f = d?.figures;
  const max = d ? Math.max(1, ...d.rows.map((r) => Math.max(r.collected, r.expenses))) : 1;
  const csv = () => ({ header: [label(period) + " report", `${d.start} to ${d.end}`], rows: [["Billed", f.billed], ["Collected", f.collected], ["Expenses", f.expenses], ["Salaries", f.salaries], ["Supplier payments", f.supplier_payments], ["Refunds", f.refunds], ["Net", f.net], [],
    ["Period", "Billed", "Collected", "Expenses (all)", "Net"], ...d.rows.map((r) => [r.label, r.billed, r.collected, r.expenses, r.net])] });
  return (
    <>
      <PageHead title="Financial reports" sub="Income and spending, day by day, week by week, month by month or for the whole year.">{d && <ExportBar name={`${period}-financial-report`} getCsv={csv} />}</PageHead>
      <div className="tabs-line no-print">{["daily", "weekly", "monthly", "annual"].map((p) => <button key={p} className={period === p ? "on" : ""} onClick={() => setPeriod(p)}>{label(p)}</button>)}</div>
      <div className="range-bar no-print"><label>Any date in the {period === "annual" ? "year" : period === "daily" ? "day" : period === "weekly" ? "week" : "month"}<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label></div>
      {err && <Notice tone="error">{err}</Notice>}
      {!d ? !err && <Spinner /> : (
        <div className="stack-gap">
          <PrintHeader title={`${label(period)} financial report`} sub={`${d.start} to ${d.end}`} />
          <Strip cells={[["Billed", f.billed], ["Collected", f.collected, "pos"], ["Expenses", f.expenses], ["Salaries", f.salaries], ["Supplier payments", f.supplier_payments], ["Refunds", f.refunds], ["Net", f.net, f.net < 0 ? "neg" : "pos"]]} />
          {Object.keys(f.by_method).length > 0 && <div className="strip">{Object.entries(f.by_method).map(([m, v]) => <div key={m} className="strip-item"><b>{money(v)}</b><span>Collected by {label(m)}</span></div>)}</div>}
          <div className="panel"><table className="table"><thead><tr><th>{period === "annual" ? "Month" : "Day"}</th><th>Billed</th><th>Collected</th><th>Spent</th><th>Net</th><th style={{ width: "28%" }}>Collected vs spent</th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.label}><td><b>{r.label}</b></td><td>{money(r.billed)}</td><td>{money(r.collected)}</td><td>{money(r.expenses)}</td><td className={r.net < 0 ? "neg" : ""}>{money(r.net)}</td>
              <td><div className="bars"><i className="in" style={{ width: `${(r.collected / max) * 100}%` }} /><i className="out" style={{ width: `${(r.expenses / max) * 100}%` }} /></div></td></tr>)}</tbody></table></div>
          {Object.keys(f.expenses_by_category).length > 0 && <><h3 className="section">Expenses by category</h3><div className="panel"><table className="table"><tbody>{Object.entries(f.expenses_by_category).map(([c, v]) => <tr key={c}><td>{c}</td><td style={{ textAlign: "right" }}>{money(v)}</td></tr>)}</tbody></table></div></>}
        </div>)}
    </>
  );
}
