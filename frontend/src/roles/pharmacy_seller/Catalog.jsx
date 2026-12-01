import { useEffect, useState } from "react";
import api from "../../api";
import DataPage from "../../components/DataPage";
import { StockCardModal } from "../../components/pharmacy/StockModals";
import { productColumns } from "../../config/schemas";

export default function Catalog() {
  const [card, setCard] = useState(null);
  return (
    <>
      <DataPage module="products" endpoint="/pharmacy/stock" title="Products" single="product" readOnly empty="No products yet." sub="Search medicines by name or code, see prices and check what is in stock. Prices are set by the pharmacy admin."
        columns={productColumns} rowActions={(r) => [{ label: "Stock card", onClick: () => setCard(r) }]} />
      {card && <StockCardModal product={card} onClose={() => setCard(null)} />}
    </>
  );
}
