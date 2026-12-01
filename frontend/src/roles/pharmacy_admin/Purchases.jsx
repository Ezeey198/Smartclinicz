import { useState } from "react";
import { TabBar } from "../../components/pharmacy/kit";
import Orders from "./Orders";
import Receipts from "./Receipts";

// Purchasing: purchase orders to suppliers, then the goods received notes when the delivery arrives.
export default function Purchases() {
  const [tab, setTab] = useState("orders");
  return (
    <>
      <TabBar value={tab} onChange={setTab} tabs={[["orders", "Purchase orders"], ["grn", "Goods received"]]} />
      {tab === "orders" ? <Orders /> : <Receipts />}
    </>
  );
}
