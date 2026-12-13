// Putting a person's roles together. Someone who holds several roles must be able to do everything each of those roles can do, so:
//  - a page that two roles share (the same component) appears once;
//  - a page that two roles put at the same address but that is really a different page (the doctor's lab requests and the lab technician's queue are both "lab")
//    keeps its own address for each role (the first role's page at the plain address, the other at "<address>-<role>") and both are shown in the
//    sidebar with the role in brackets, so no role loses a page;
//  - a role that "covers" another (a pharmacy admin covers a pharmacy seller) does not add its own, lesser version of a page the covering role already has;
//  - the dashboards of all the roles are kept, one under the other, each headed by its role.
// `cfgs` is [{ role, label, covers?, nav, routes }] in order, the main role first. Pure functions: no React in here, so it can be tested on its own.
const ids = new WeakMap();
let counter = 0;
const typeId = (t) => {
  if (t === null || (typeof t !== "function" && typeof t !== "object")) return String(t);
  if (!ids.has(t)) ids.set(t, ++counter);
  return ids.get(t);
};
const propsKey = (p) => { try { return JSON.stringify(p || {}, (k, v) => (typeof v === "function" ? "fn" : v)); } catch { return ""; } };
// Two route elements are "the same page" when they are the same component with the same settings.
export const signature = (el) => (el ? `${typeId(el.type)}|${propsKey(el.props)}` : "");
const slug = (r) => String(r).replace(/_/g, "-");
const keyOf = (r) => (r.index ? "#index" : r.path);
const pathOf = (to, base) => (to === base ? "" : to.startsWith(base + "/") ? to.slice(base.length + 1) : null);

export function mergeRoles(cfgs, base = "/app") {
  const present = new Set(cfgs.map((c) => c.role));
  const covered = (c, key) => cfgs.some((d) => d !== c && (d.covers || []).includes(c.role) && present.has(d.role) && d.routes.some((r) => keyOf(r) === key));

  // pass 1: for every address, how many genuinely different pages are wanted (a covered role's lesser page does not count)
  const wanted = new Map();
  for (const c of cfgs) for (const r of c.routes) {
    const k = keyOf(r);
    if (k !== "#index" && covered(c, k)) continue;
    if (!wanted.has(k)) wanted.set(k, new Set());
    wanted.get(k).add(signature(r.element));
  }
  const clash = (k) => (wanted.get(k)?.size || 0) > 1;

  const routes = [], dashboards = [], nav = [];
  const taken = new Map();        // address -> the page living there
  const placed = new Map();       // "address|page" -> the address that page really got
  const whereBy = new Map();      // role -> (its original address -> where its page really is)
  const seenDash = new Set();
  const coveredBy = (c) => cfgs.find((d) => d !== c && (d.covers || []).includes(c.role));
  for (const c of cfgs) {
    const where = new Map();
    whereBy.set(c.role, where);
    for (const r of c.routes) {
      const k = keyOf(r), sig = signature(r.element);
      if (k === "#index") {
        if (!coveredBy(c) && !seenDash.has(sig)) { seenDash.add(sig); dashboards.push({ sig, role: c.role, label: c.label, element: r.element }); }
        continue;
      }
      if (covered(c, k)) continue;                              // the covering role's page is used instead (looked up below)
      let path = placed.get(`${k}|${sig}`);
      if (!path) {
        path = !taken.has(k) ? k : `${k}-${slug(c.role)}`;
        taken.set(path, sig); placed.set(`${k}|${sig}`, path);
        routes.push({ ...r, path });
      }
      where.set(k, path);
    }
  }
  for (const c of cfgs) for (const r of c.routes) {            // a covered role's pages live where the covering role's pages are
    const k = keyOf(r);
    if (k !== "#index" && covered(c, k)) {
      const d = cfgs.find((x) => x !== c && (x.covers || []).includes(c.role) && x.routes.some((y) => keyOf(y) === k));
      whereBy.get(c.role).set(k, whereBy.get(d.role).get(k) ?? k);
    }
  }
  const seenTo = new Set();
  for (const c of cfgs) {
    const where = whereBy.get(c.role);
    for (const i of c.nav) {
      const p = pathOf(i.to, base);
      const target = p !== null && where.has(p) ? where.get(p) : p;
      const to = target === null ? i.to : target === "" ? base : `${base}/${target}`;
      const named = p && clash(p) ? { ...i, to, label: `${i.label} (${c.label})` } : { ...i, to };
      if (!seenTo.has(to)) { seenTo.add(to); nav.push(named); }
    }
  }
  const linksOf = (role) => { const m = {}; for (const [k, path] of whereBy.get(role) || []) if (path !== k) m[`${base}/${k}`] = `${base}/${path}`; return m; };
  dashboards.forEach((d) => { d.links = linksOf(d.role); });
  return { routes, nav, dashboards };
}
