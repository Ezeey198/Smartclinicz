// The pharmacy counter: search, choose retail or wholesale prices, build the sale, take payment, print the receipt.
import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { isClinicAdmin } from "../../access";
import DocumentModal from "../../components/DocumentModal";
import { DOCS } from "../../config/documents";
import { Empty, Input, Notice, PageHead, Pill, Spinner, ugx } from "../../components/ui";

const blank = { discount: "", method: "cash", ref: "", paid: "" };

export default function Sell() {
  const { user } = useAuth();
  const isAdmin = isClinicAdmin(user);
  const [items, setItems] = useState(null);
  const [q, setQ] = useState("");
  const [cart, setCart] = useState([]);
  const [priceType, setPriceType] = useState("retail");
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const load = () => api.get("/pharmacy/stock").then((r) => setItems(r.data)).catch((e) => setMsg({ tone: "error", text: errMsg(e) }));
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const priceOf = (p) => (priceType === "wholesale" ? p.wholesale_price : p.selling_price) || 0;
  const hasPrice = (p) => (priceType === "wholesale" ? !!p.wholesale_price : true);
  const matches = useMemo(() => (items || []).filter((p) => `${p.name} ${p.sku || ""} ${p.medicine_code || ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40), [items, q]);
  if (!items) return <Spinner />;

  const add = (p) => {
    if (p.stock <= 0) return setMsg({ tone: "error", text: `${p.name} has no usable stock (it may be out of stock, expired or held apart).` });
    if (!hasPrice(p)) return setMsg({ tone: "error", text: `${p.name} has no wholesale price yet. Ask the pharmacy admin to set it, or sell it at the retail price.` });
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
  const changePriceType = (t) => {
    const missing = cart.filter((l) => t === "wholesale" && !l.product.wholesale_price).map((l) => l.product.name);
    if (missing.length) return setMsg({ tone: "error", text: `${missing.join(", ")} ${missing.length > 1 ? "have" : "has"} no wholesale price. Remove ${missing.length > 1 ? "them" : "it"} from the sale first.` });
    setMsg(null); setPriceType(t);
  };
  const setQty = (i, v) => setCart(cart.map((l, j) => (j === i ? { ...l, quantity: v } : l)));
  const subtotal = cart.reduce((s, l) => s + (Number(l.quantity) || 0) * priceOf(l.product), 0);
  const limitPct = isAdmin ? 100 : Number(user.discount_pct || 0);
  const maxDisc = (subtotal * limitPct) / 100;
  const disc = Math.min(Number(f.discount) || 0, subtotal);
  const total = subtotal - disc;
  const change = f.method === "cash" ? Math.max(0, (f.paid === "" ? total : Number(f.paid)) - total) : 0;
  const problem =
    cart.length === 0 ? "Add at least one product." :
    disc > maxDisc + 0.001 ? `You can give a discount of up to ${limitPct}% (${ugx(maxDisc)}) on this sale. Ask the pharmacy admin for more.` :
    f.method !== "cash" && !f.ref.trim() ? "Enter the transaction reference for this payment." :
    f.method === "cash" && f.paid !== "" && Number(f.paid) + 0.001 < total ? "The cash received is less than the total." : "";

  const complete = async () => {
    setBusy(true); setMsg(null);
    try {
      const { data } = await api.post("/pharmacy/sales", {
        price_type: priceType, discount: disc, payment_method: f.method, payment_ref: f.method === "cash" ? null : f.ref, amount_paid: f.method === "cash" && f.paid !== "" ? Number(f.paid) : null,
        lines: cart.map((l) => ({ product_id: l.product.id, quantity: Number(l.quantity) })) });
      setReceipt(DOCS.sale_receipt(data));
      setCart([]); setF(blank);
      load();
    } catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHead title="Sell" sub="Choose the price list, search for a product or scan its barcode, build the sale, take payment and print the receipt. Stock goes down automatically, oldest expiry first." />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="pos">
        <div className="panel">
          <div style={{ padding: 14 }}><input className="input" autoFocus placeholder="Search by name, product code or barcode" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onEnter} /></div>
          {items.length === 0 ? <Empty text="No products yet. The pharmacy admin adds products and stock." /> : (
            <div className="prod-list">{matches.map((p) => (
              <button key={p.id} disabled={p.stock <= 0 || !hasPrice(p)} onClick={() => add(p)}>
                <span><b>{p.name}</b> <span className="sub">{p.category}</span></span>
                <b>{hasPrice(p) ? ugx(priceOf(p)) : "No wholesale price"}</b>
                <span className="sub">{p.stock > 0 ? `${p.stock} in stock` : "No usable stock"}{p.next_expiry ? ` · expires ${p.next_expiry}` : ""}{p.location ? ` · ${p.location}` : ""}</span>
                <span>{p.low && p.stock > 0 && <Pill tone="coral">Low</Pill>}</span>
              </button>))}</div>
          )}
        </div>

        <div className="panel pad">
          <h3 style={{ marginBottom: 8 }}>Current sale</h3>
          <Input label="Selling"><select className="input" value={priceType} onChange={(e) => changePriceType(e.target.value)}><option value="retail">Retail</option><option value="wholesale">Wholesale</option></select></Input>
          {cart.length === 0 ? <p className="sub">Nothing added yet. Click a product on the left.</p> : cart.map((l, i) => (
            <div className="cart-line" key={l.product.id}>
              <div><b>{l.product.name}</b><div className="sub">{ugx(priceOf(l.product))} each</div></div>
              <input className="input" type="number" min="0" max={l.product.stock} step="any" value={l.quantity} onChange={(e) => setQty(i, e.target.value)} />
              <b>{ugx((Number(l.quantity) || 0) * priceOf(l.product))}</b>
              <button className="icon-btn danger" title="Remove" onClick={() => setCart(cart.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
            </div>))}
          <div className="grid2" style={{ marginTop: 14 }}>
            <Input label={`Discount (UGX)${isAdmin ? "" : ` · you may give up to ${limitPct}%`}`} type="number" min="0" step="any" value={f.discount} onChange={set("discount")} />
            <Input label="Paid by"><select className="input" value={f.method} onChange={set("method")}><option value="cash">Cash</option><option value="mobile_money">Mobile money</option><option value="card">Card</option></select></Input>
            {f.method !== "cash" && <Input full label="Transaction reference" value={f.ref} onChange={set("ref")} hint="The mobile money or card transaction ID." />}
            {f.method === "cash" && <Input full label="Cash received (UGX)" type="number" min="0" step="any" value={f.paid} placeholder={String(total)} onChange={set("paid")} />}
          </div>
          <div className="cart-total"><div><span>Subtotal ({priceType})</span><span>{ugx(subtotal)}</span></div>{disc > 0 && <div><span>Discount</span><span>-{ugx(disc)}</span></div>}
            <div className="grand"><span>Total</span><span>{ugx(total)}</span></div>{f.method === "cash" && <div><span>Change to give</span><b>{ugx(change)}</b></div>}</div>
          <button className="btn primary block" disabled={busy || !!problem} onClick={complete}>{busy ? "Saving…" : `Complete sale (${ugx(total)})`}</button>
          {problem && cart.length > 0 && <p className="hint">{problem}</p>}
        </div>
      </div>
      {receipt && <DocumentModal doc={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}
