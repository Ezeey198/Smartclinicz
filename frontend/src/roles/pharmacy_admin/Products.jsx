import { useEffect, useState } from "react";
import api from "../../api";
import DataPage from "../../components/DataPage";
import { AddBatchModal, BatchesModal, StockCardModal } from "../../components/pharmacy/StockModals";
import { productColumns, productFieldsFor } from "../../config/schemas";

export default function Products() {
  const [add, setAdd] = useState(null);
  const [view, setView] = useState(null);
  const [card, setCard] = useState(null);
  const [cats, setCats] = useState([]);
  const [k, setK] = useState(0);
  useEffect(() => { api.get("/ph/categories").then((r) => setCats(r.data.map((c) => c.name))).catch(() => {}); }, []);
  return (
    <>
      <DataPage key={k} module="products" endpoint="/pharmacy/stock" title="Products" single="product" createLabel="Add product" empty="No products yet. Add the first product, then add its stock. Every product gets its own medicine code automatically."
        sub="Every registered medicine with its code, price and stock. Stock is kept in batches with expiry dates, and the oldest batch is sold first. A medicine must be registered here before it can be stocked."
        columns={productColumns} fields={productFieldsFor(cats)}
        rowActions={(r) => [{ label: "Add stock", tone: "primary", onClick: () => setAdd(r) }, { label: "Batches", onClick: () => setView(r) }, { label: "Stock card", onClick: () => setCard(r) }]} />
      {add && <AddBatchModal product={add} onClose={() => setAdd(null)} onDone={() => { setAdd(null); setK(k + 1); }} />}
      {view && <BatchesModal product={view} onClose={() => setView(null)} onChanged={() => setK(k + 1)} />}
      {card && <StockCardModal product={card} onClose={() => setCard(null)} />}
    </>
  );
}
