import Dashboard from "./Dashboard";
import Sell from "./Sell";
import Sales from "./Sales";
import Products from "./Products";
import Expiry from "./Expiry";
import Suppliers from "./Suppliers";
import Purchases from "./Purchases";
import Categories from "./Categories";
import Records from "./Records";
import Customers from "../pharmacy_shared/Customers";
import Prescriptions from "../pharmacy_shared/Prescriptions";
import Returns from "../pharmacy_shared/Returns";
import StockCount from "../pharmacy_shared/StockCount";
import StockControl from "../pharmacy_shared/StockControl";
import Registers from "../pharmacy_shared/Registers";
import Finance from "../pharmacy_shared/Finance";
import Reports from "./Reports";
import Expenses from "./Expenses";
import Staff from "./Staff";
import Activity from "./Activity";
import Subscription from "./Subscription";
import Stamp from "./Stamp";
import Settings from "./Settings";
import QrPage from "../shared/QrPage";
import Wallet from "./Wallet";
import PublicPage from "./PublicPage";
import Account from "../shared/Account";

// The pharmacy admin: the whole pharmacy, its sellers, its stock and its money.
// The pharmacy admin can do everything a pharmacy seller can, so when one person holds both roles the admin's pages and dashboard are used and no lesser duplicates are added.
export default {
  covers: ["pharmacy_seller"],
  nav: [
    { to: "/app", label: "Dashboard", icon: "LayoutDashboard", end: true },
    { to: "/app/sell", label: "Sell", icon: "ShoppingCart", module: "sales" },
    { to: "/app/sales", label: "Sales", icon: "ReceiptText", module: "sales" },
    { to: "/app/products", label: "Products", icon: "Pill", module: "products" },
    { to: "/app/categories", label: "Categories", icon: "Tags", module: "products" },
    { to: "/app/expiry", label: "Expiry", icon: "CalendarClock", module: "products" },
    { to: "/app/stock-control", label: "Stock control", icon: "Boxes", module: "products" },
    { to: "/app/stock-count", label: "Stock count", icon: "ClipboardCheck", module: "stocktake" },
    { to: "/app/suppliers", label: "Suppliers", icon: "Truck", module: "suppliers" },
    { to: "/app/purchases", label: "Purchases", icon: "PackagePlus", module: "purchases" },
    { to: "/app/customers", label: "Customers", icon: "Users", module: "customers" },
    { to: "/app/prescriptions", label: "Prescriptions", icon: "FileText", module: "prescriptions" },
    { to: "/app/returns", label: "Returns & refunds", icon: "Undo2", module: "returns" },
    { to: "/app/reports", label: "Reports", icon: "TrendingUp", module: "sales" },
    { to: "/app/records", label: "Records", icon: "BookOpen", module: "sales" },
    { to: "/app/finance", label: "Finance", icon: "Landmark", module: "finance" },
    { to: "/app/registers", label: "Registers", icon: "ClipboardList", module: "registers" },
    { to: "/app/expenses", label: "Expenses", icon: "Banknote", module: "accounts" },
    { to: "/app/activity", label: "Alerts", icon: "Bell", badge: "alerts" },
    { to: "/app/staff", label: "Staff", icon: "UserCog" },
    { to: "/app/subscription", label: "Subscription", icon: "BadgeCheck" },
    { to: "/app/public", label: "Public page", icon: "Globe" },
    { to: "/app/stamp", label: "Pharmacy stamp", icon: "Stamp" },
    { to: "/app/qr", label: "QR code", icon: "QrCode" },
    { to: "/app/settings", label: "Pharmacy settings", icon: "Settings" },
    { to: "/app/wallet", label: "Wallet", icon: "Wallet" },
    { to: "/app/account", label: "My account", icon: "CircleUser" },
  ],
  routes: [
    { index: true, element: <Dashboard /> }, { path: "sell", element: <Sell /> }, { path: "sales", element: <Sales /> }, { path: "products", element: <Products /> },
    { path: "categories", element: <Categories /> }, { path: "expiry", element: <Expiry /> }, { path: "stock-control", element: <StockControl /> }, { path: "stock-count", element: <StockCount /> },
    { path: "customers", element: <Customers /> }, { path: "prescriptions", element: <Prescriptions /> }, { path: "returns", element: <Returns /> }, { path: "records", element: <Records /> }, { path: "finance", element: <Finance /> }, { path: "registers", element: <Registers /> }, { path: "suppliers", element: <Suppliers /> }, { path: "purchases", element: <Purchases /> }, { path: "reports", element: <Reports /> },
    { path: "expenses", element: <Expenses /> }, { path: "activity", element: <Activity /> }, { path: "staff", element: <Staff /> }, { path: "subscription", element: <Subscription /> },
    { path: "stamp", element: <Stamp /> }, { path: "qr", element: <QrPage /> }, { path: "public", element: <PublicPage /> }, { path: "settings", element: <Settings /> }, { path: "wallet", element: <Wallet /> }, { path: "account", element: <Account /> },
  ],
};
