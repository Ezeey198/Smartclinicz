import Dashboard from "./Dashboard";
import Sell from "./Sell";
import MySales from "./MySales";
import Catalog from "./Catalog";
import Wallet from "./Wallet";
import Account from "../shared/Account";
import Customers from "../pharmacy_shared/Customers";
import Prescriptions from "../pharmacy_shared/Prescriptions";
import Returns from "../pharmacy_shared/Returns";
import StockCount from "../pharmacy_shared/StockCount";
import Registers from "../pharmacy_shared/Registers";
import Finance from "../pharmacy_shared/Finance";

// The pharmacy seller: serves customers, sells, takes payment and accounts for the day. Prices, suppliers, stock approvals and refunds stay with the admin.
export default {
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/sell", label: "Sell", icon: "ShoppingCart", module: "sales" },
    { to: "/app/sales", label: "My sales", icon: "ReceiptText", module: "sales" },
    { to: "/app/products", label: "Products", icon: "Pill", module: "products" },
    { to: "/app/customers", label: "Customers", icon: "Users", module: "customers" },
    { to: "/app/prescriptions", label: "Prescriptions", icon: "FileText", module: "prescriptions" },
    { to: "/app/returns", label: "Return requests", icon: "Undo2", module: "returns" },
    { to: "/app/stock-count", label: "Stock count", icon: "ClipboardCheck", module: "stocktake" },
    { to: "/app/registers", label: "Report & registers", icon: "ClipboardList", module: "registers" },
    { to: "/app/finance", label: "My day", icon: "Landmark", module: "finance" },
    { to: "/app/wallet", label: "My wallet", icon: "Wallet" },
    { to: "/app/account", label: "My account", icon: "CircleUser" },
  ],
  routes: [{ index: true, element: <Dashboard /> }, { path: "sell", element: <Sell /> }, { path: "sales", element: <MySales /> }, { path: "products", element: <Catalog /> },
    { path: "customers", element: <Customers /> }, { path: "prescriptions", element: <Prescriptions /> }, { path: "returns", element: <Returns /> }, { path: "stock-count", element: <StockCount /> },
    { path: "registers", element: <Registers /> }, { path: "finance", element: <Finance /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> }],
};
