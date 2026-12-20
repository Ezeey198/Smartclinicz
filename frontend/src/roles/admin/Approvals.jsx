import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { Empty, Notice, PageHead, Pill, Spinner, money } from "../../components/ui";

// The clinic admin authorizes what the accountant prepares: refunds and payroll sheets. Nothing is paid out until it is approved here.
export default function Approvals() {
  const [refunds, setRefunds] = useState(null);
  const [sheets, setSheets] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => { api.get("/refunds").then((r) => setRefunds(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) })); api.get("/payroll_sheets").then((r) => setSheets(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) })); };
  useEffect(load, []);
  const act = (url, body, ok) => api.post(url, body).then(() => { setMsg({ tone: "success", text: ok }); load(); }).catch((e) => setMsg({ tone: "error", text: errMsg(e) }));
  if (!refunds || !sheets) return <Spinner />;
  const rf = refunds.filter((r) => r.status === "requested"), sh = sheets.filter((s) => s.status === "draft");
  return (
    <>
      <PageHead title="Approvals" sub="Refunds and payroll sheets wait here for your decision. The accountant can only pay them after you approve." />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <h3 className="section">Refunds to approve</h3>
      <div className="panel">{rf.length === 0 ? <Empty text="No refunds are waiting." /> : (
        <table className="table"><thead><tr><th>Invoice</th><th>Patient</th><th>Amount</th><th>Reason</th><th>Asked by</th><th /></tr></thead>
          <tbody>{rf.map((r) => <tr key={r.id}><td><b>{r.invoice_no}</b></td><td>{r.patient_name}</td><td>{money(r.amount)}</td><td>{r.reason}</td><td>{r.recorded_by}</td>
            <td className="row-actions"><button className="btn sm primary" onClick={() => act(`/refunds/${r.id}/decide`, { status: "approved" }, "Refund approved.")}>Approve</button><button className="btn sm ghost" onClick={() => act(`/refunds/${r.id}/decide`, { status: "rejected" }, "Refund rejected.")}>Reject</button></td></tr>)}</tbody></table>)}</div>
      <h3 className="section">Payroll to authorize</h3>
      <div className="panel">{sh.length === 0 ? <Empty text="No payroll sheets are waiting." /> : (
        <table className="table"><thead><tr><th>Month</th><th>Staff member</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Net pay</th><th>Prepared by</th><th /></tr></thead>
          <tbody>{sh.map((s) => <tr key={s.id}><td><b>{s.month}</b></td><td>{s.staff_name}</td><td>{money(s.basic)}</td><td>{money(s.allowances)}</td><td>{money(s.deductions)}</td><td><b>{money(s.net)}</b></td><td>{s.recorded_by}</td>
            <td className="row-actions"><button className="btn sm primary" onClick={() => act(`/payroll_sheets/${s.id}/authorize`, {}, "Payroll authorized.")}>Authorize</button></td></tr>)}</tbody></table>)}</div>
      <h3 className="section">Authorized, not yet paid</h3>
      <div className="panel">{sheets.filter((s) => s.status === "authorized").length === 0 ? <Empty text="Nothing is waiting for payment." /> : (
        <table className="table"><tbody>{sheets.filter((s) => s.status === "authorized").map((s) => <tr key={s.id}><td><b>{s.month}</b></td><td>{s.staff_name}</td><td>{money(s.net)}</td><td><Pill tone="blue">authorized by {s.authorized_by}</Pill></td>
          <td className="row-actions"><button className="btn sm ghost" onClick={() => act(`/payroll_sheets/${s.id}/return`, {}, "Returned to the accountant.")}>Return</button></td></tr>)}</tbody></table>)}</div>
    </>
  );
}
