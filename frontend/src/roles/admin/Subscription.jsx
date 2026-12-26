import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import PaymentWaiting from "../../components/PaymentWaiting";
import TopUpModal from "../../components/TopUpModal";
import { Empty, Input, Modal, Notice, PageHead, Pill, Spinner, fmtLeft, fmtStamp, label, ugx } from "../../components/ui";
import { CheckCircle2 } from "lucide-react";

// The time left, counting down by itself. It is its own piece so the payment form around it is not redrawn every second.
function Left({ until }) {
  const [loadErr, setLoadErr] = useState("");
  const [done, setDone] = useState(null);       // set when a payment has just switched the clinic back on (gate mode)
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const s = until ? Math.max(0, Math.floor((Date.parse(until) - Date.now()) / 1000)) : 0;
  return s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : fmtLeft(s);
}

export default function Subscription({ gate = false }) {
  const { user, refresh } = useAuth();
  const [d, setD] = useState(null);
  const [method, setMethod] = useState("mobile_money");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [top, setTop] = useState(false);
  const [opt, setOpt] = useState(null);
  const [network, setNetwork] = useState("");
  const [waiting, setWaiting] = useState(null);
  const [loadErr, setLoadErr] = useState("");
  const [done, setDone] = useState(null);       // set when a payment has just switched the clinic back on (gate mode)
  const load = () => { setLoadErr(""); return api.get("/subscription").then((r) => { setD(r.data); return r.data; }).catch((e) => setLoadErr(errMsg(e))); };
  useEffect(() => { api.get("/wallet/options").then((r) => { setOpt(r.data); setNetwork(r.data.networks[0]?.id || ""); }).catch(() => {}); load(); }, []);
  if (loadErr && !d) return <div className="panel pad narrow"><Notice tone="error">{loadErr}</Notice><button className="btn primary" onClick={load}>Try again</button></div>;
  if (!d) return <Spinner />;

  const gateNoun = user?.clinic?.clinic_class === "P" ? "pharmacy" : "clinic";
  const active = d.state === "active" && !!d.active_until && Date.parse(d.active_until) > Date.now();
  // A payment went through. On the renewal screen the person sees a clear "switched on" page first and opens the dashboard when ready;
  // elsewhere the account is simply refreshed.
  const finished = async (data) => {
    if (gate) { setDone(data || d); return; }
    await refresh();
    setMsg({ tone: "success", text: `Payment received. The clinic is active for another ${d.period_hours} hours.` });
  };
  const pay = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const { data } = await api.post("/subscription/pay", { method, network, phone });
      if (data.status === "pending") { setWaiting(data.request_id); return; }
      setD(data);
      finished(data);
    } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } finally { setBusy(false); }
  };

  if (done) return (
    <div className="panel pad narrow centered" role="status">
      <CheckCircle2 size={46} color="#16a34a" />
      <h2 style={{ margin: "12px 0 4px" }}>The {gateNoun} is active again</h2>
      <p className="sub">Payment received. Active until <b>{fmtStamp(done.active_until)}</b>. Staff can sign in now.</p>
      <button className="btn primary" onClick={() => refresh()}>Open the dashboard</button>
    </div>
  );
  return (
    <>
      <PageHead title="Subscription" sub={`${ugx(d.price)} keeps the clinic active for ${d.period_hours} hours. New clinics get ${d.trial_hours} free hours after approval.`} />
      <div className="strip">
        <div className="strip-item"><b>{active ? <Left until={d.active_until} /> : "Inactive"}</b><span>{active ? (d.trial ? "Free trial time left" : "Time left") : "Staff cannot sign in"}</span></div>
        <div className="strip-item"><b>{d.active_until ? fmtStamp(d.active_until) : "-"}</b><span>{active ? "Active until" : "Ended"}</span></div>
        <div className="strip-item"><b>{ugx(d.wallet_balance)}</b><span>Clinic wallet</span></div>
      </div>
      {active && d.warning && <div style={{ marginTop: 16 }}><Notice tone="error"><b>The subscription ends soon.</b> It ends on {fmtStamp(d.active_until)}. Renew now so staff are not locked out. A renewal adds {d.period_hours} hours after the current end.</Notice></div>}
      {msg && <div style={{ marginTop: 16 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <div className="panel pad narrow" style={{ marginTop: 18 }}>
        <h3 style={{ marginBottom: 12 }}>{active ? "Add another day" : `Renew for ${ugx(d.price)}`}</h3>
        <form onSubmit={pay}>
          <Input label="Pay with"><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="mobile_money">Mobile money</option>{opt?.card && <option value="card">Card (demo)</option>}
            <option value="wallet" disabled={d.wallet_balance < d.price}>Clinic wallet ({ugx(d.wallet_balance)})</option></select></Input>
          {method === "mobile_money" && (
            <>
              <Input label="Network"><select className="input" value={network} onChange={(e) => setNetwork(e.target.value)} required>
                {(opt?.networks || []).map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select></Input>
              <Input label="Mobile money number" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XXXXXXXX" required />
            </>
          )}
          <div className="row"><button className="btn primary" disabled={busy}>{busy ? "Paying…" : `Pay ${ugx(d.price)}`}</button>
            <button type="button" className="btn ghost" onClick={() => setTop(true)}>Top up wallet</button></div>
          <p className="hint">{opt?.live ? "A payment request is sent to your phone. The clinic is activated only after you approve it." : "Demo mode: payments are simulated and no real money moves."}</p>
        </form>
      </div>
      <h3 className="section">Payment history</h3>
      <div className="panel">
        {d.history.length === 0 ? <Empty text="No subscription payments yet." /> : (
          <div className="scroll"><table className="table"><thead><tr><th>Paid</th><th>Amount</th><th>Method</th><th>Covers</th><th>Paid by</th></tr></thead>
            <tbody>{d.history.map((p) => <tr key={p.id}><td className="sub">{fmtStamp(p.created_at)}</td><td><b>{ugx(p.amount)}</b></td>
              <td><Pill tone="blue">{label(p.method)}</Pill>{p.reference && <div className="sub">Ref {p.reference}</div>}</td>
              <td className="sub">{fmtStamp(p.period_start)} to {fmtStamp(p.period_end)}</td><td>{p.paid_by}</td></tr>)}</tbody></table></div>
        )}
      </div>
      {waiting && (
        <Modal title="Waiting for payment" sub="Approve the request on your phone. This window closes by itself." onClose={() => { setWaiting(null); load(); }}>
          <PaymentWaiting requestId={waiting}
            onSuccess={async () => { setWaiting(null); const fresh = await load(); finished(fresh); }}
            onFail={(r) => { setWaiting(null); setMsg({ tone: "error", text: r }); }} />
        </Modal>
      )}
      {top && <TopUpModal onClose={() => setTop(false)} onDone={() => { setTop(false); load(); }} />}
    </>
  );
}
