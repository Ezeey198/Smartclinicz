import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { MAP_TILES } from "../../config/site";
import { badgeUrl, mediaUrl } from "./media";

// The picture in a pin: the clinic's badge, else the first photo on its page. A place with neither (or whose picture will not load) keeps the plain sign.
function PinIcon({ x }) {
  const [bad, setBad] = useState(false);
  const src = x.has_badge ? badgeUrl(x.code) : x.photo_id ? mediaUrl(x.photo_id) : null;
  if (!src || bad) return <span className="dm-sign">{x.type === "pharmacy" ? "Rx" : "+"}</span>;
  return <img src={src} alt="" draggable={false} onError={() => setBad(true)} />;
}

// A small slippy map with no outside library: OpenStreetMap tiles, the outline of the visitor's district, the visitor's exact position and every
// clinic and pharmacy in that district. Drag to move, use + and - (or the wheel) to zoom.
const T = 256, MIN_Z = 3, MAX_Z = 18;
const world = (lat, lng, z) => { const s = T * 2 ** z, sin = Math.min(0.9999, Math.max(-0.9999, Math.sin((lat * Math.PI) / 180))); return { x: ((lng + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s }; };
const unworld = (x, y, z) => { const s = T * 2 ** z, n = Math.PI - (2 * Math.PI * y) / s; return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng: (x / s) * 360 - 180 }; };

// The view (centre and zoom) that shows all the points with some room around them.
function fit(points, w, h) {
  if (!points.length) return { lat: 0, lng: 20, z: 3 };
  const lats = points.map((p) => p[0]), lngs = points.map((p) => p[1]);
  const [a, b, c, d] = [Math.max(...lats), Math.min(...lngs), Math.min(...lats), Math.max(...lngs)];
  const lat = (a + c) / 2, lng = (b + d) / 2, pad = 56;
  if (a === c && b === d) return { lat, lng, z: 15 };
  for (let z = 16; z >= MIN_Z; z--) { const p = world(a, b, z), q = world(c, d, z); if (q.x - p.x <= w - pad * 2 && q.y - p.y <= h - pad * 2) return { lat, lng, z }; }
  return { lat, lng, z: MIN_Z };
}

export default function DistrictMap({ place, you, onReady, onLocate }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState(null);
  const [open, setOpen] = useState(null);
  const drag = useRef(null);
  const first = useRef(null);                 // the tiles of the first view: the map is "ready" when they have all loaded
  const told = useRef(false);
  const ready = () => { if (!told.current) { told.current = true; onReady && onReady(); } };
  const clinics = place.clinics || [];
  const rings = place.boundary || [];

  useEffect(() => {
    const el = box.current;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const points = useMemo(() => [...(you ? [[you.lat, you.lng]] : []), ...clinics.map((c) => [c.latitude, c.longitude]), ...rings.flat()], [place, you]);
  useEffect(() => { if (size.w > 0 && !view) setView(fit(points, size.w, size.h)); }, [size.w, size.h]);
  useEffect(() => { if (size.w > 0) setView(fit(points, size.w, size.h)); }, [points]);       // a new district or position: show it all again

  const zoom = (dz) => setView((v) => ({ ...v, z: Math.min(MAX_Z, Math.max(MIN_Z, v.z + dz)) }));
  useEffect(() => {     // the wheel needs a listener that is allowed to stop the page scrolling
    const el = box.current;
    const wheel = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const down = (e) => { const c = world(view.lat, view.lng, view.z); drag.current = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setView((v) => ({ ...v, ...unworld(d.cx - dx, d.cy - dy, v.z) }));
  };
  const up = () => { drag.current = null; };

  const body = () => {
    if (!view) return null;
    const { z } = view, c = world(view.lat, view.lng, z), ox = c.x - size.w / 2, oy = c.y - size.h / 2, n = 2 ** z;
    const at = (lat, lng) => { const p = world(lat, lng, z); return { left: p.x - ox, top: p.y - oy }; };
    const tiles = [];
    for (let ty = Math.max(0, Math.floor(oy / T)); ty <= Math.min(n - 1, Math.floor((oy + size.h) / T)); ty++)
      for (let tx = Math.floor(ox / T); tx <= Math.floor((ox + size.w) / T); tx++) tiles.push({ key: `${z}/${tx}/${ty}`, x: ((tx % n) + n) % n, y: ty, left: tx * T - ox, top: ty * T - oy });
    if (!first.current) { first.current = new Set(tiles.map((t) => t.key)); if (!tiles.length) setTimeout(ready, 0); }
    const done = (key) => { if (first.current && first.current.delete(key) && first.current.size === 0) ready(); };
    const path = rings.map((r) => "M" + r.map(([la, ln]) => { const p = world(la, ln, z); return `${(p.x - ox).toFixed(1)} ${(p.y - oy).toFixed(1)}`; }).join("L") + "Z").join(" ");
    const picked = clinics.find((x) => x.code === open);
    return (
      <>
        {tiles.map((t) => <img key={t.key} className="dm-tile" alt="" draggable={false} style={{ left: t.left, top: t.top }} onLoad={() => done(t.key)} onError={() => done(t.key)}
          src={MAP_TILES.replace("{z}", z).replace("{x}", t.x).replace("{y}", t.y)} />)}
        {rings.length > 0 && <svg className="dm-area" width={size.w} height={size.h}><path d={path} /></svg>}
        {clinics.map((x) => (
          <button key={x.code} type="button" className={`dm-pin ${x.type} ${open === x.code ? "on" : ""}`} style={at(x.latitude, x.longitude)} title={x.name} onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen(open === x.code ? null : x.code)}>
            <i className="dm-ico"><PinIcon x={x} /></i><span className="dm-name">{x.name}</span></button>))}
        {you && <div className="dm-you" style={at(you.lat, you.lng)} title="You are here"><span /><b>You are here</b></div>}
        {picked && (
          <div className="dm-pop" style={at(picked.latitude, picked.longitude)} onPointerDown={(e) => e.stopPropagation()}>
            <b>{picked.name}</b><span>{picked.type === "pharmacy" ? "Pharmacy" : "Clinic"}{picked.address ? ` · ${picked.address}` : ""}</span><Link to={`/clinics/${picked.code}`}>Open page</Link>
          </div>)}
      </>
    );
  };

  return (
    <div className="dm" ref={box} onPointerDown={view ? down : undefined} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label={`Map of ${place.district || "your district"}`}>
      {body()}
      <div className="dm-top">
        <b>{place.district || "No district yet"}</b>
        <span>{place.district ? `${clinics.length} clinic${clinics.length === 1 ? "" : "s"} and pharmacies on the map${place.country ? ` · ${place.country}` : ""}` : "No clinic or pharmacy has set its location yet"}</span>
        {!place.detected && onLocate && <button type="button" className="dm-locate" onPointerDown={(e) => e.stopPropagation()} onClick={onLocate}><LocateFixed size={14} />Use my location to see my district</button>}
      </div>
      <div className="dm-zoom" onPointerDown={(e) => e.stopPropagation()}><button type="button" aria-label="Zoom in" onClick={() => zoom(1)}><Plus size={16} /></button><button type="button" aria-label="Zoom out" onClick={() => zoom(-1)}><Minus size={16} /></button></div>
      <div className="dm-legend"><i className="you" />You<i className="clinic" />Clinic<i className="pharmacy" />Pharmacy</div>
      <a className="dm-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
    </div>
  );
}
