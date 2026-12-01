// The pharmacy counter: search, build the sale, choose the customer and prescription, take payment, print the receipt.
import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import DocumentModal from "../../components/DocumentModal";
import { DOCS } from "../../config/documents";
import { Empty, Input, Notice, PageHead, Pill, Spinner, ugx } from "../../components/ui";

const blank = { customer_id: "", name: "", phone: "", discount: "", method: "cash", ref: "", paid: "", rx: "" };

export default function Sell() {
  const { user } = useAuth();
  const isAdmin = (user.roles || [user.role]).includes("admin");
  const [items, setItems] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [rxs, setRxs] = useState([]);
  const [q, setQ] = useState("");
  const [cart, setCart] = useState([]);
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const load = () => {
    api.get("/pharmacy/stock").then((r) => setItems(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) }));
    api.get("/ph/customers").then((r) => setCustomers(r.data)).catch(() => {});
    api.get("/ph/rx", { params: { status: "verified" } }).then((r) => setRxs(r.data)).catch(() => {});
  };
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const matches = useMemo(() => (items || []).filter((p) => `${p.name} ${p.generic_name || ""} ${p.sku || ""} ${p.medicine_code || ""} ${p.strength || ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40), [items, q]);
  if (!items) return <Spinner />;

  const add = (p) => {
    if (p.stock <= 0) return setMsg({ tone: "error", text: `${p.name} has no usable stock (it may be out of stock, expired or held apart).` });
    setMsg(null);
    setCart((c) => {
      const i = c.findIndex((x) => x.product.id === p.id);
      if (i < 0) return [...c, { product: p, quantity: 1 }];
      const n = [...c]; n[i] = { ...n[i], quantity: Math.min(p.stock, Number(n[i].quantity) + 1) }; return n;
    });
  };
  const onEnter = (e) => {   // a barcode scanner types the code and presses Enter
    if (e.key !== "Enter") return;
    e.preventDefault();
    const t = q.trim().toLowerCase();
    const exact = items.find((p) => (p.sku && p.sku.toLowerCase() === t) || (p.medicine_code && p.medicine_code.toLowerCase() === t));
    const one = exact || (matches.length === 1 ? matches[0] : null);
    if (one) { add(one); setQ(""); }
  };
  const setQty = (i, v) => setCart(cart.map((l, j) => (j === i ? { ...l, quantity: v } : l)));
  const subtotal = cart.reduce((s, l) => s + (Number(l.quantity) || 0) * l.product.selling_price, 0);
  const limitPct = isAdmin ? 100 : Number(user.discount_pct || 0);
  const maxDisc = (subtotal * limitPct) / 100;
  const disc = Math.min(Number(f.discount) || 0, subtotal);
  const total = subtotal - disc;
  const change = f.method === "cash" ? Math.max(0, (f.paid === "" ? total : Number(f.paid)) - total) : 0;
  const needsRx = cart.some((l) => l.product.prescription_required || l.product.controlled);
  const rxOptions = rxs;
  const problem =
    cart.length === 0 ? "Add at least one medicine." :
    needsRx && !f.rx ? "A prescription-only or controlled medicine needs a verified prescription. Record it under Prescriptions, wait for the admin to verify it, then choose it here." :
    disc > maxDisc + 0.001 ? `You can give a discount of up to ${limitPct}% (${ugx(maxDisc)}) on this sale. Ask the pharmacy admin for more.` :
    f.method !== "cash" && f.method !== "credit" && !f.ref.trim() ? "Enter the transaction reference for this payment." :
    f.method === "credit" && !(f.customer_id || f.phone.trim()) ? "A credit sale needs a registered customer." :
    f.method === "cash" && f.paid !== "" && Number(f.paid) + 0.001 < total ? "The cash received is less than the total." : "";

  const complete = async () => {
    setBusy(true); setMsg(null);
    try {
      const { data } = await api.post("/pharmacy/sales", {
        customer_id: f.customer_id ? Number(f.customer_id) : null, customer_name: f.name || null, customer_phone: f.phone || null, prescription_id: needsRx && f.rx ? Number(f.rx) : null,
        discount: disc, payment_method: f.method, payment_ref: f.method === "cash" || f.method === "credit" ? null : f.ref, amount_paid: f.method === "cash" && f.paid !== "" ? Number(f.paid) : null,
        lines: cart.map((l) => ({ product_id: l.product.id, quantity: Number(l.quantity) })) });
      setReceipt(DOCS.sale_receipt(data));
      setCart([]); setF(blank);
      load();
    } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHead title="Sell" sub="Search for a medicine, product code or barcode, build the sale, take payment and print the receipt. Stock goes down automatically, oldest expiry first." />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="pos">
        <div className="panel">
          <div style={{ padding: 14 }}><input className="input" autoFocus placeholder="Search by name, generic name, medicine code or barcode" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onEnter} /></div>
          {items.length === 0 ? <Empty text="No products yet. The pharmacy admin adds products and stock." /> : (
            <div className="prod-list">{matches.map((p) => (
              <button key={p.id} disabled={p.stock <= 0} onClick={() => add(p)}>
                <span><b>{p.name}</b> {p.strength && <span className="sub">{p.strength} </span>}{p.prescription_required && <Pill tone="blue">Rx</Pill>} {p.controlled && <Pill tone="coral">Controlled</Pill>}<span className="sub"> {p.generic_name}</span></span>
                <b>{ugx(p.selling_price)}</b>
                <span className="sub">{p.stock > 0 ? `${p.stock} ${p.unit || ""} in stock` : "No usable stock"}{p.next_expiry ? ` · expires ${p.next_expiry}` : ""}{p.location ? ` · ${p.location}` : ""}</span>
                <span>{p.low && p.stock > 0 && <Pill tone="coral">Low</Pill>}</span>
              </button>))}</div>
          )}
        </div>

        <div className="panel pad">
          <h3 style={{ marginBottom: 8 }}>Current sale</h3>
          {cart.length === 0 ? <p className="sub">Nothing added yet. Click a medicine on the left.</p> : cart.map((l, i) => (
            <div className="cart-line" key={l.product.id}>
              <div><b>{l.product.name}</b> {(l.product.prescription_required || l.product.controlled) && <Pill tone="blue">Rx</Pill>}<div className="sub">{ugx(l.product.selling_price)} each</div></div>
              <input className="input" type="number" min="0" max={l.product.stock} step="any" value={l.quantity} onChange={(e) => setQty(i, e.target.value)} />
              <b>{ugx((Number(l.quantity) || 0) * l.product.selling_price)}</b>
              <button className="icon-btn danger" title="Remove" onClick={() => setCart(cart.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
            </div>))}
          <div className="grid2" style={{ marginTop: 14 }}>
            <Input full label="Registered customer (optional)"><select className="input" value={f.customer_id} onChange={set("customer_id")}><option value="">Walk-in / not registered</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}</select></Input>
            {!f.customer_id && <><Input label="Customer name (optional)" value={f.name} onChange={set("name")} /><Input label="Phone (saves them in the customer register)" value={f.phone} onChange={set("phone")} /></>}
            {needsRx && <Input full label="Verified prescription"><select className="input" value={f.rx} onChange={set("rx")}><option value="">Choose a verified prescription…</option>{rxOptions.map((r) => <option key={r.id} value={r.id}>{r.rx_no} · {r.customer_name} · by {r.prescriber}</option>)}</select></Input>}
            <Input label={`Discount (UGX)${isAdmin ? "" : ` · you may give up to ${limitPct}%`}`} type="number" min="0" step="any" value={f.discount} onChange={set("discount")} />
            <Input label="Paid by"><select className="input" value={f.method} onChange={set("method")}><option value="cash">Cash</option><option value="mobile_money">Mobile money</option><option value="card">Card</option>{isAdmin && <option value="credit">Credit (pay later)</option>}</select></Input>
            {f.method !== "cash" && f.method !== "credit" && <Input full label="Transaction reference" value={f.ref} onChange={set("ref")} hint="The mobile money or card transaction ID." />}
            {f.method === "cash" && <Input full label="Cash received (UGX)" type="number" min="0" step="any" value={f.paid} placeholder={String(total)} onChange={set("paid")} />}
          </div>
          <div className="cart-total"><div><span>Subtotal</span><span>{ugx(subtotal)}</span></div>{disc > 0 && <div><span>Discount</span><span>-{ugx(disc)}</span></div>}
            <div className="grand"><span>Total</span><span>{ugx(total)}</span></div>{f.method === "cash" && <div><span>Change to give</span><b>{ugx(change)}</b></div>}</div>
          <button className="btn primary block" disabled={busy || !!problem} onClick={complete}>{busy ? "Saving…" : f.method === "credit" ? `Record credit sale (${ugx(total)})` : `Complete sale (${ugx(total)})`}</button>
          {problem && cart.length > 0 && <p className="hint">{problem}</p>}
        </div>
      </div>
      {receipt && <DocumentModal doc={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}
