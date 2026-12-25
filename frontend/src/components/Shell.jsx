import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import * as Icons from "lucide-react";
import api from "../api";
import { useAuth } from "../auth";
import { REGISTRY } from "../roles/registry";
import { mergeRoles } from "../roles/merge";
import DashboardStack from "./DashboardStack";
import expiredAdmin from "../roles/admin/expired";
import Inactive from "./Inactive";
import SubscriptionBanner from "./SubscriptionBanner";
import useAlerts from "./useAlerts";
import Avatar from "./Avatar";
import ClockIn from "./ClockIn";
import NotificationBell from "./NotificationBell";
import ThemePicker from "./ThemePicker";
import Profile from "../roles/shared/Profile";
import Notifications from "../roles/shared/Notifications";
import Chat from "../roles/shared/Chat";
import AiAssistant from "../roles/shared/AiAssistant";
import { Badge } from "./ClinicBrand";
import { fmtStamp, ugx } from "./ui";

const Logo = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0E7C86" /><path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#fff" /></svg>
);
const MONEY_ROLES = ["admin", "accountant", "pharmacist"];
const TONES = { OVERVIEW: "slate", "PATIENT CARE": "purple", "FRONT DESK": "indigo", LABORATORY: "purple", PHARMACY: "navy", BILLING: "navy", BOOKS: "navy", REPORTING: "navy", "FINANCE AND STOCK": "navy", GOVERNANCE: "slate", CLINIC: "indigo", COMMUNICATION: "slate" };
const titleCase = (t) => t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

// One shell for every signed-in user. What it shows comes from that role's own folder in /roles.
export default function Shell() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [wallet, setWallet] = useState(null);
  const sub = user.clinic?.subscription;
  const expired = sub?.state === "expired";
  const roles = user.roles || [user.role];                 // a person can hold several roles: their sidebars are combined
  const isAdmin = roles.includes("admin");
  const { count, toasts, dismiss } = useAlerts(isAdmin && !expired);

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {                                        // this account's colour theme (other accounts are not affected)
    document.documentElement.dataset.theme = user.theme || "blue";
    return () => { delete document.documentElement.dataset.theme; };
  }, [user.theme]);
  useEffect(() => {
    if (!user.clinic || !roles.some((r) => MONEY_ROLES.includes(r)) || (expired && !isAdmin)) return;
    api.get("/wallet/summary").then((r) => setWallet(r.data.balance)).catch(() => {});
  }, [loc.pathname, user.role, expired]);

  if (expired && !user.is_superadmin && !isAdmin) return <Inactive />;
  const keyOf = (r) => (user.clinic?.clinic_class === "P" && r === "admin" ? "pharmacy_admin" : r);
  const labelOf = (r) => user.role_labels?.[r] || r.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
  // Every role the person holds, main role first; each brings its own pages and sidebar.
  const entries = expired ? [{ role: "admin", label: "Admin", ...expiredAdmin }] : user.is_superadmin ? [{ role: "superadmin", label: "Superadmin", ...REGISTRY.superadmin }]
    : roles.map((r) => (REGISTRY[keyOf(r)] ? { role: r, label: labelOf(r), ...REGISTRY[keyOf(r)] } : null)).filter(Boolean);
  const base = user.is_superadmin ? "/super" : "/app";
  if (entries.length === 0) return (
    <div className="link-page"><div className="link-card">
      <div className="brand dark">ClinicPro</div>
      <h2>This website is out of date</h2>
      <p>The server knows your role ("{user.role}") but this copy of the website does not. The website needs to be redeployed from the latest files.</p>
      <button className="btn primary" onClick={() => { logout(); nav("/"); }}>Sign out</button>
    </div></div>
  );
  // The sidebar and pages are every role's put together, so a person with several roles can do everything each of them can (see roles/merge.js),
  // plus Chat for everyone in a clinic.
  const merged = mergeRoles(entries, base);
  const items = [...merged.nav, ...(user.is_superadmin ? [] : [{ to: "/app/chat", label: "Chats", icon: "MessagesSquare", group: "COMMUNICATION" }])]
    .filter((i, n, all) => i.label !== "My account" && all.findIndex((x) => x.to === i.to) === n)
    .filter((i) => !i.module || user.modules?.[i.module]);
  // The sidebar is split into named sections, in the order they first appear. A role with no sections (superadmin, pharmacy accounts) gets one plain list.
  const grouped = items.some((i) => i.group);
  const sections = [];
  items.forEach((i) => { const g = grouped ? i.group || "MORE" : ""; let sec = sections.find((x) => x.name === g); if (!sec) { sec = { name: g, items: [] }; sections.push(sec); } sec.items.push(i); });
  const here = items.filter((i) => loc.pathname === i.to || (i.to !== "/app" && i.to !== "/super" && loc.pathname.startsWith(i.to + "/"))).sort((a, b) => b.to.length - a.to.length)[0] || items.find((i) => i.end && loc.pathname === i.to);
  const isHome = loc.pathname === base || loc.pathname === base + "/";
  const pageTitle = isHome ? `${user.role_label || "Dashboard"} dashboard` : here?.label.replace(/ \(.*\)$/, "") || (loc.pathname.endsWith("/profile") ? "My profile" : loc.pathname.endsWith("/notifications") ? "Notifications" : loc.pathname.endsWith("/ai") ? "Assistant" : "");
  const crumbs = [user.clinic?.name || "System administration", ...(isHome ? [] : [here?.group && titleCase(here.group), here?.label.replace(/ \(.*\)$/, "") || pageTitle]).filter(Boolean)];
  const tone = TONES[here?.group] || "slate";
  const index = merged.dashboards.length === 0 ? [] : [{ index: true, element: <DashboardStack parts={merged.dashboards} /> }];
  const common = [{ path: "profile", element: <Profile /> }, { path: "notifications", element: <Notifications /> }, ...(user.is_superadmin ? [] : [{ path: "chat", element: <Chat /> }, { path: "ai", element: <AiAssistant /> }])];
  const taken = new Set(merged.routes.map((r) => r.path));
  const routes = [...index, ...merged.routes, ...common.filter((r) => !taken.has(r.path))];

  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`side ${open ? "open" : ""}`}>
        <div className="side-brand">
          {user.clinic ? <Badge clinic={user.clinic} size={42} /> : <Logo />}
          <div><b>{user.clinic ? user.clinic.name : "ClinicPro"}</b><small>{user.is_superadmin ? "System administration" : user.role_label}</small></div>
        </div>
        <nav>
          {sections.map((sec) => (
            <div className="nav-group" key={sec.name || "all"}>
              {sec.name && <div className="nav-title">{sec.name}</div>}
              {sec.items.map((i) => {
                const Icon = Icons[i.icon] || Icons.Circle;
                return (
                  <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => "nav" + (isActive ? " on" : "")}>
                    <Icon size={18} />{i.label}{i.badge === "alerts" && count > 0 && <span className="badge">{count}</span>}
                  </NavLink>
                );
              })}
            </div>))}
        </nav>
        <div className="side-foot">
          {wallet != null && <NavLink to="/app/wallet" className="wallet-chip"><Icons.Wallet size={15} />Wallet <b>{ugx(wallet)}</b></NavLink>}
          <div className="status"><i />{user.clinic ? <>ClinicPro · <span>{user.clinic.code}</span></> : "ClinicPro system"}</div>
        </div>
      </aside>
      <div className="col">
      <header className="hdr">
        <div className="hdr-left">
          <button className="icon-btn hdr-menu" onClick={() => setOpen(!open)} aria-label="Menu"><Icons.Menu size={20} /></button>
          <div className="hdr-title"><h2>{pageTitle}</h2><nav className="crumbs" aria-label="Breadcrumb">{crumbs.map((c, n) => <span key={n}>{n > 0 && <i>/</i>}{c}</span>)}</nav></div>
        </div>
        <div className="hdr-right">
          {!user.is_superadmin && !expired && <ClockIn />}
          <ThemePicker />
          <NotificationBell base={base} />
          <button className="who" onClick={() => nav(`${base}/profile`)} title="My profile" aria-label="Open my profile">
            <Avatar user={user} size={38} /><span><b>{user.full_name}</b><small>{user.role_label}</small></span>
          </button>
          <button type="button" className="logout-btn" title="Sign out" aria-label="Sign out" onClick={() => { logout(); nav("/"); }}>Sign out</button>
        </div>
      </header>
      <main className="main" data-tone={tone}>
        {expired && <div className="sub-banner warn"><span><b>Clinic inactive:</b> the subscription has ended. Staff cannot sign in until you renew.</span></div>}
        {isAdmin && !expired && user.clinic && sub?.state === "active" && <SubscriptionBanner />}
        <Routes>
          {routes.map((r) => (r.index ? <Route key="index" index element={r.element} /> : <Route key={r.path} path={r.path} element={r.element} />))}
          <Route path="*" element={<Navigate to={taken.has("activity") ? `${base}/activity` : base} replace />} />
        </Routes>
      </main>
      </div>
      <div className="toasts" aria-live="polite">
        {toasts.map((a) => (
          <div key={a.id} className="toast" onClick={() => { dismiss(a.id); nav("/app/activity"); }}>
            <b>{a.user_name}</b> <span className="sub">{a.role.replace(/_/g, " ")} · {fmtStamp(a.created_at)}</span>
            <div>{a.summary}</div>
          </div>))}
      </div>
    </div>
  );
}
