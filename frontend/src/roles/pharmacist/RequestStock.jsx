import { useState } from "react";
import { useNavigate } from "react-router-dom";
import DataPage from "../../components/DataPage";
import TabbedPage from "../../components/TabbedPage";
import { Pill } from "../../components/ui";
import Purchases from "./Purchases";
import Stock from "./Stock";

const STATUS_TONE = { requested: "amber", bought: "blue", received: "green", rejected: "coral" };
const fields = [
  { name: "item_id", label: "Medicine or supply (from the stock list)", required: true, full: true,
    source: { url: "/stockroom", pick: (d) => d.items, label: (x) => `${x.name}${x.unit ? ` (${x.unit})` : ""} · in stock ${x.quantity ?? 0}` } },
  { name: "quantity", label: "How many are needed", type: "number", required: true },
  { name: "urgency", label: "Urgency", type: "select", options: ["normal", "urgent"] },
  { name: "reason", label: "Reason (for example: finished, nearly out, expiring)", full: true },
];
const columns = [{ key: "created_at", label: "Asked", type: "stamp" }, { key: "item_name", label: "Item", strong: true }, { key: "quantity", label: "Quantity", render: (r) => `${r.quantity} ${r.unit || ""}` },
  { key: "urgency", label: "Urgency", render: (r) => <Pill tone={r.urgency === "urgent" ? "coral" : "gray"}>{r.urgency}</Pill> }, { key: "reason", label: "Reason" },
  { key: "status", label: "Decision", render: (r) => <Pill tone={STATUS_TONE[r.status]}>{r.status === "bought" ? "approved and bought" : r.status}</Pill> },
  { key: "supplier_name", label: "Bought from", render: (r) => (r.supplier_name ? <>{r.supplier_name}<div className="sub">{r.purchase_ref} · UGX {Number(r.total_cost || 0).toLocaleString()}</div></> : r.decision_note || "") }];

// The pharmacist asks for stock. The clinic admin approves and buys it (Approvals page); the delivery is then received under "Deliveries".
function Requests({ goDeliveries }) {
  return (
    <DataPage module="stock_requests" title="Request stock" single="stock request" createLabel="Request stock" empty="You have not requested any stock yet."
      sub="Ask the clinic admin to buy medicines or supplies. The admin approves and buys them; when they arrive, receive them under Deliveries." columns={columns} fields={fields} defaults={{ urgency: "normal" }}
      statuses={["requested", "bought", "received", "rejected"]}
      tabs={[{ key: "open", label: "Waiting or on the way", filter: (r) => ["requested", "bought"].includes(r.status) }, { key: "done", label: "Received or declined", filter: (r) => ["received", "rejected"].includes(r.status) }, { key: "all", label: "All", filter: () => true }]}
      rowActions={(r) => r.status === "bought" ? [{ label: "Receive delivery", tone: "primary", onClick: goDeliveries }] : []} exportName="stock-requests" />
  );
}

export default function RequestStock() {
  const nav = useNavigate();
  return <TabbedPage tabs={[{ key: "requests", label: "Request stock", element: <Requests goDeliveries={() => nav("?tab=deliveries", { replace: true })} /> },
    { key: "deliveries", label: "Deliveries and suppliers", element: <Purchases />, module: "inventory" }, { key: "stock", label: "Stock levels", element: <Stock /> }]} />;
}
