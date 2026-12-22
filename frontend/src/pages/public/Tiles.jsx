import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api";
import { mediaUrl } from "./media";

const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const EVERY = 5000, MAX_TILES = 4;       // up to four boxes, every one showing a photo

// The boxes share one pool of the photos the clinics and pharmacies in the visitor's district uploaded. Each box, whenever it moves on, takes from the pool:
// never a photo already on screen, preferably from a clinic no other box is showing, and, among those, whatever was shown longest ago, so every photo
// gets its turn in a random order.
export function makeBus(pool) {
  const last = new Map(shuffle(pool).map((x, i) => [x.id, i]));          // a random starting order
  const shown = new Map(), bad = new Set();
  let tick = pool.length;
  const choose = (tile, current) => {
    const live = pool.filter((x) => !bad.has(x.id));
    if (!live.length) return null;
    const onScreen = new Set([...shown.values()].map((x) => x.id));
    const elsewhere = new Set([...shown.entries()].filter(([t]) => t !== tile).map(([, x]) => x.code));
    const score = (x) => (onScreen.has(x.id) ? 1e7 : 0) + (elsewhere.has(x.code) ? 1e6 : 0) + (current && x.code === current.code ? 5e5 : 0) + (last.get(x.id) ?? 0) + Math.random();
    return live.reduce((b, x) => (score(x) < score(b) ? x : b), live[0]);
  };
  // Is this photo still a good next choice for this box (not on screen, not from a clinic another box shows, not broken)?
  const fits = (tile, item) => !bad.has(item.id) && ![...shown.entries()].some(([t, x]) => x.id === item.id || (t !== tile && x.code === item.code));
  const show = (tile, item) => { shown.set(tile, item); last.set(item.id, ++tick); };
  return { choose, fits, show, release: (tile) => shown.delete(tile), markBad: (id) => bad.add(id), size: pool.length };
}

function Layer({ item, cls, onBad, onLoaded }) {
  return <div className={`tile-slide ${cls}`}><img src={mediaUrl(item.id)} alt={item.caption || `Photo from ${item.clinic}`} onLoad={onLoaded} onError={() => { onBad(item); onLoaded && onLoaded(); }} /></div>;
}

// One box of the grid. It slides, on its own timing, to the next photo the shared pool gives it, and opens that clinic's page when pressed.
function SlidingTile({ id, bus, start, startAfter, rotate, onLoaded }) {
  const [s, setS] = useState({ cur: start, prev: null });
  const up = useRef(null);                                              // what this box will show next, chosen early so the photo can be loaded first
  const next = () => setS((x) => {
    const it = up.current && bus.fits(id, up.current) ? up.current : bus.choose(id, x.cur);       // the one picked early, unless things changed meanwhile
    if (!it || it.id === x.cur.id) return x;
    bus.show(id, it);
    return { cur: it, prev: x.cur };
  });
  const dead = (item) => { bus.markBad(item.id); if (item.id === s.cur.id) next(); else up.current = null; };         // a photo that will not load (for example just deleted) is dropped
  useEffect(() => {
    if (!rotate) return undefined;                                      // as many photos as boxes: nothing more to rotate in
    up.current = bus.choose(id, s.cur);
    if (up.current) { const im = new Image(); const it = up.current; im.onerror = () => dead(it); im.src = mediaUrl(it.id); }
    const every = EVERY + startAfter * 0.4;
    const t = setTimeout(next, s.prev === null ? startAfter + every : every);
    return () => clearTimeout(t);
  }, [s.cur.id, rotate]);
  useEffect(() => { if (s.prev === null) return undefined; const t = setTimeout(() => setS((x) => ({ ...x, prev: null })), 900); return () => clearTimeout(t); }, [s.prev]);
  useEffect(() => () => bus.release(id), []);
  const { cur, prev } = s;
  return (
    <div className="tile">
      {prev && <Layer key={`p${prev.id}`} item={prev} cls="out" onBad={dead} />}
      <Layer key={`c${cur.id}`} item={cur} cls={prev ? "in" : ""} onBad={dead} onLoaded={prev ? undefined : onLoaded} />
      <div className="tile-shade" />
      <Link className="tile-link" to={`/clinics/${cur.code}`} aria-label={`Open ${cur.clinic}`}><span className="tile-name">{cur.clinic}</span></Link>
    </div>
  );
}

// The right-hand part of the landing page: four boxes, all showing photos that clinics and pharmacies in the visitor's district uploaded. With fewer than
// four photos there are fewer boxes, so no photo is ever repeated side by side. `onReady` is called once the first photos have loaded.
export default function Tiles({ photos, onReady }) {
  const count = Math.min(MAX_TILES, photos.length);
  const setup = useMemo(() => {
    const bus = makeBus(photos);
    const first = [];
    for (let t = 0; t < count; t++) { const it = bus.choose(t, null); first.push(it); bus.show(t, it); }
    return { bus, first, key: Math.random().toString(36).slice(2) };     // a new key restarts the boxes whenever the uploaded set changes
  }, [photos]);
  const waiting = useRef(null);
  if (waiting.current === null) waiting.current = new Set(setup.first.map((_, t) => t));
  const told = useRef(false);
  const loaded = (t) => () => { waiting.current.delete(t); if (waiting.current.size === 0 && !told.current) { told.current = true; onReady && onReady(); } };
  useEffect(() => { if (waiting.current.size === 0 && !told.current) { told.current = true; onReady && onReady(); } }, []);
  return (
    <div className={`tiles n${count}`} aria-label="Photos from clinics and pharmacies in your district">
      {setup.first.map((it, t) => <SlidingTile key={`${t}-${setup.key}`} id={t} bus={setup.bus} start={it} startAfter={t * 1500} rotate={photos.length > count} onLoaded={loaded(t)} />)}
    </div>
  );
}
