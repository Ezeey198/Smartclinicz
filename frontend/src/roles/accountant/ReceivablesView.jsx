import { Empty, Notice, PageHead, Pill, Spinner, money } from "../../components/ui";
import PayModal from "../../components/PayModal";
import { ExportBar, PrintHeader } from "../../components/exportTools";

export default function ReceivablesView({ d, err, pay, setPay, view, setView, reload }) {
  if (err) return <Notice tone="error">{err}</Notice>;
  if (!d) return <Spinner />;
  const csv = () => view === "patients"
    ? { header: ["Patient", "Phone", "Invoices", "Oldest (days)", "Balance"], rows: d.patients.map((p) => [p.patient_name, p.phone, p.invoices, p.oldest_days, p.balance]) }
    : { header: ["Invoice", "Patient", "For", "Age (days)", "Amount", "Paid", "Balance"], rows: d.invoices.map((i) => [i.invoice_no, i.patient_name, i.description, i.age_days, i.amount, i.paid, i.balance]) };
  return (
    <>
      <PageHead title="Accounts receivable" sub="Outstanding patient balances and how long they have been owed."><ExportBar name="accounts-receivable" getCsv={csv} /></PageHead>
      <PrintHeader title="Accounts receivable" />
      <div className="strip"><div className="strip-item"><b>{money(d.total)}</b><span>Total owed</span></div>
        {Object.entries(d.buckets).map(([k, v]) => <div key={k} className="strip-item"><b className={k === "90+" && v > 0 ? "neg" : ""}>{money(v)}</b><span>{k} days</span></div>)}</div>
      <div className="tabs-line no-print"><button className={view === "patients" ? "on" : ""} onClick={() => setView("patients")}>By patient<span>{d.patients.length}</span></button><button className={view === "invoices" ? "on" : ""} onClick={() => setView("invoices")}>By invoice<span>{d.invoices.length}</span></button></div>
      <div className="panel">{d.invoices.length === 0 ? <Empty text="Nobody owes the clinic anything." /> : view === "patients" ? (
        <div className="scroll"><table className="table"><thead><tr><th>Patient</th><th>Phone</th><th>Invoices</th><th>Oldest</th><th>Balance</th></tr></thead>
          <tbody>{d.patients.map((p) => <tr key={p.patient_id}><td><b>{p.patient_name}</b></td><td>{p.phone}</td><td>{p.invoices}</td><td>{p.oldest_days} days</td><td><b>{money(p.balance)}</b></td></tr>)}</tbody></table></div>
      ) : (
        <div className="scroll"><table className="table"><thead><tr><th>Invoice</th><th>Patient</th><th>For</th><th>Age</th><th>Amount</th><th>Paid</th><th>Balance</th><th /></tr></thead>
          <tbody>{d.invoices.map((i) => <tr key={i.id}><td><b>{i.invoice_no}</b></td><td>{i.patient_name}</td><td>{i.description}</td><td><Pill tone={i.age_days > 60 ? "coral" : i.age_days > 30 ? "amber" : "gray"}>{i.age_days} d</Pill></td>
            <td>{money(i.amount)}</td><td>{money(i.paid)}</td><td><b>{money(i.balance)}</b></td><td className="row-actions"><button className="btn sm primary" onClick={() => setPay(i)}>Receive payment</button></td></tr>)}</tbody></table></div>)}</div>
      {pay && <PayModal invoice={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); reload(); }} />}
    </>
  );
}
