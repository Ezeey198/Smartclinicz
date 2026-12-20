// The accountant's pages: payments and receipts, suppliers and bills, banks, payroll sheets, refunds.
import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import DataPage from "../../components/DataPage";
import PayModal from "../../components/PayModal";
import { DOCS } from "../../config/documents";
import { Input, Modal, Notice, Pill, money } from "../../components/ui";
import { receiptColumns, supplierColumns, supplierFields } from "../../config/schemas";
import ReceivablesView from "./ReceivablesView";
import { bankColumns, bankFields, refundColumns, refundFields, sheetColumns, sheetFields, supplierBillColumns, supplierBillFields } from "../../config/opsSchemas";

const payColumns = [...receiptColumns.slice(0, 6), { key: "reference", label: "Reference" }, { key: "received_by", label: "Received by" },
  { key: "verified", label: "Verified", render: (r) => (r.verified ? <Pill value="completed">Yes</Pill> : <Pill value="pending">Not yet</Pill>), csv: (r) => (r.verified ? "yes" : "no") }];

// Payments: every payment received, checked by the accountant against the money actually received.
export const Payments = () => (
  <DataPage endpoint="/fin/payments" module="accounts" title="Payments" single="payment" readOnly empty="No payments yet." docBuilder={DOCS.receipt}
    sub="Verify each payment against the cash, mobile money or bank record. Payments are taken from invoices, the patient bills page or the pharmacy." columns={payColumns}
    tabs={[{ key: "un", label: "To verify", filter: (r) => !r.verified }, { key: "ok", label: "Verified", filter: (r) => r.verified }, { key: "all", label: "All", filter: () => true }]}
    rowActions={(r, { reload, notify }) => !r.verified ? [{ label: "Verify", tone: "primary", onClick: () => api.post(`/fin/payments/${r.id}/verify`).then(() => { notify({ tone: "success", text: "Payment verified." }); reload(); }).catch((e) => notify({ tone: "error", text: errMsg(e) })) }] : []}
    exportName="payments" />
);

// Receipts: the official receipt for each payment, printed and stamped.
export const Receipts = () => (
  <DataPage endpoint="/fin/payments" module="accounts" title="Receipts" single="receipt" readOnly empty="No receipts yet." docBuilder={DOCS.receipt}
    sub="Press the stamp icon to print the official receipt for a payment." columns={receiptColumns} exportName="receipts" />
);

export const Suppliers = () => (
  <DataPage module="suppliers" title="Suppliers" single="supplier" createLabel="Add supplier" empty="No suppliers yet." sub="The people and companies the clinic buys from." columns={supplierColumns} fields={supplierFields} />
);

// ---- supplier bills (accounts payable): record, then pay from the wallet or record a payment made outside it
function PayBill({ bill, onClose, onDone }) {
  const left = (bill.amount || 0) - (bill.paid || 0);
  const [amount, setAmount] = useState(left);
  const [method, setMethod] = useState("wallet");
  const [err, setErr] = useState("");
  const submit = async (e) => { e.preventDefault(); setErr(""); try { await api.post(`/supplier_bills/${bill.id}/pay`, { amount: Number(amount), method }); onDone(); } catch (x) { setErr(errMsg(x)); } };
  return (
    <Modal title={`Pay supplier · ${bill.supplier_name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <dl className="facts"><dt>Invoice</dt><dd>{bill.bill_no || `#${bill.id}`}</dd><dt>For</dt><dd>{bill.description}</dd><dt>Balance</dt><dd><b>{money(left)}</b></dd></dl>
        <div className="grid2" style={{ marginTop: 14 }}>
          <Input label="Amount to pay" type="number" step="any" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          <Input label="Paid from"><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="wallet">Clinic wallet</option><option value="bank">Bank (already paid)</option><option value="cash">Cash (already paid)</option></select></Input>
        </div>
        {err && <Notice tone="error">{err}</Notice>}
        <div className="modal-foot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary">Record payment</button></div>
      </form>
    </Modal>
  );
}

export function Payables() {
  const [pay, setPay] = useState(null);
  const [k, setK] = useState(0);
  const [s, setS] = useState(null);
  useEffect(() => { api.get("/fin/payables").then((r) => setS(r.data)).catch(() => {}); }, [k]);
  return (
    <>
      {s && <div className="strip"><div className="strip-item"><b>{money(s.total)}</b><span>Owed to suppliers</span></div><div className="strip-item"><b className={s.overdue > 0 ? "neg" : ""}>{money(s.overdue)}</b><span>Overdue</span></div>
        {s.suppliers.slice(0, 4).map((x) => <div key={x.supplier_id} className="strip-item"><b>{money(x.balance)}</b><span>{x.supplier_name}</span></div>)}</div>}
      <DataPage key={k} module="supplier_bills" title="Accounts payable" single="supplier bill" createLabel="Record supplier bill" empty="No supplier bills yet."
        sub="Bills from suppliers. Pay them in full or in part; payments from the wallet appear in the cashbook." columns={supplierBillColumns} fields={supplierBillFields} statuses={["unpaid", "partial", "paid"]}
        tabs={[{ key: "open", label: "To pay", filter: (r) => r.status !== "paid" }, { key: "paid", label: "Paid", filter: (r) => r.status === "paid" }, { key: "all", label: "All", filter: () => true }]}
        rowActions={(r) => r.status !== "paid" ? [{ label: "Pay", tone: "primary", onClick: () => setPay(r) }] : []} exportName="accounts-payable" />
      {pay && <PayBill bill={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); setK(k + 1); }} />}
    </>
  );
}

export const BankAccounts = () => (
  <DataPage module="bank_accounts" title="Bank accounts" single="bank account" createLabel="Add bank account" empty="No bank accounts yet." sub="The clinic's bank and mobile money accounts." columns={bankColumns} fields={bankFields} defaults={{ currency: "UGX", status: "active" }} />
);

// ---- payroll: the accountant prepares, the clinic admin authorizes, the accountant pays
export function PayrollSheets() {
  const [k, setK] = useState(0);
  return (
    <DataPage key={k} module="payroll_sheets" title="Payroll" single="payroll sheet" createLabel="Prepare payroll" empty="No payroll prepared yet." docBuilder={null}
      sub="Prepare each person's salary. The clinic admin must authorize a sheet before you can pay it from the wallet." columns={sheetColumns} fields={sheetFields} statuses={["draft", "authorized", "paid"]}
      tabs={[{ key: "now", label: "To do", filter: (r) => r.status !== "paid" }, { key: "paid", label: "Paid", filter: (r) => r.status === "paid" }, { key: "all", label: "All", filter: () => true }]}
      noEdit={false} exportName="payroll"
      rowActions={(r, { notify }) => r.status === "authorized" ? [{ label: "Pay salary", tone: "primary", onClick: () => window.confirm(`Pay UGX ${money(r.net)} to ${r.staff_name} from the clinic wallet?`) && api.post(`/payroll_sheets/${r.id}/process`).then(() => { notify({ tone: "success", text: "Salary paid." }); setK(k + 1); }).catch((e) => notify({ tone: "error", text: errMsg(e) })) }] : []} />
  );
}

export function Refunds() {
  const [k, setK] = useState(0);
  return (
    <DataPage key={k} module="refunds" title="Refunds" single="refund" createLabel="Request refund" empty="No refunds yet."
      sub="Ask for a refund on a paid invoice. The clinic admin approves it; then you pay it back and the invoice and wallet are corrected." columns={refundColumns} fields={refundFields} statuses={["requested", "approved", "rejected", "paid"]} defaults={{ method: "cash" }}
      tabs={[{ key: "now", label: "Open", filter: (r) => ["requested", "approved"].includes(r.status) }, { key: "all", label: "All", filter: () => true }]} exportName="refunds"
      rowActions={(r, { notify }) => r.status === "approved" ? [{ label: "Pay out", tone: "primary", onClick: () => window.confirm(`Pay back UGX ${money(r.amount)}?`) && api.post(`/refunds/${r.id}/process`).then(() => { notify({ tone: "success", text: "Refund paid." }); setK(k + 1); }).catch((e) => notify({ tone: "error", text: errMsg(e) })) }] : []} />
  );
}

// ---- accounts receivable: who owes the clinic
export function Receivables() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [pay, setPay] = useState(null);
  const [view, setView] = useState("patients");
  const load = () => api.get("/fin/receivables").then((r) => setD(r.data)).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); }, []);
  return <ReceivablesView d={d} err={err} pay={pay} setPay={setPay} view={view} setView={setView} reload={load} />;
}
