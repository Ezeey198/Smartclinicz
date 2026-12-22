import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../api";
import DistrictMap from "./DistrictMap";
import Tiles from "./Tiles";

// Where the visitor is: the browser's position, or null when they decline, it is unavailable or it takes too long.
const position = () => new Promise((done) => {
  if (!navigator.geolocation) return done(null);
  const t = setTimeout(() => done(null), 9000);
  navigator.geolocation.getCurrentPosition((p) => { clearTimeout(t); done({ lat: p.coords.latitude, lng: p.coords.longitude }); }, () => { clearTimeout(t); done(null); }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 });
});

// The landing page. It is a map of the visitor's district with their exact position and every clinic and pharmacy in it, and:
//  - when none of those clinics or pharmacies has shared a photo (or none was found), the map fills the whole page;
//  - when some have, the map takes the left two fifths and the right three fifths are four boxes of their photos.
// Nothing is shown until the map tiles and the photos have loaded, and then everything appears at the same moment.
export default function Home() {
  const [data, setData] = useState(null);          // { place, you } once the district is known
  const [photos, setPhotos] = useState([]);
  const [shown, setShown] = useState(false);
  const [run, setRun] = useState(0);
  const ready = useRef({ map: false, tiles: false });
  useEffect(() => { document.documentElement.classList.add("tiles-home"); return () => document.documentElement.classList.remove("tiles-home"); }, []);

  useEffect(() => {
    let live = true;
    ready.current = { map: false, tiles: false };
    setShown(false); setData(null); setPhotos([]);
    (async () => {
      const you = await position();
      let place = null;
      try { place = (await api.get("/public/district", { params: you ? { lat: +you.lat.toFixed(3), lng: +you.lng.toFixed(3) } : {} })).data; } catch { /* the server could not be reached: an empty map */ }
      place = place || { district: null, city: null, country: null, detected: false, boundary: null, clinics: [] };
      const first = place.district ? await api.get("/public/photos", { params: { district: place.district, country: place.country || undefined } }).then((r) => r.data).catch(() => []) : [];
      ready.current.tiles = first.length === 0;      // no photos: there is nothing to wait for besides the map
      if (live) { setPhotos(first); setData({ place, you }); }
    })();
    return () => { live = false; };
  }, [run]);

  // Checks again every minute so new uploads appear (and deleted ones go) while the page stays open.
  useEffect(() => {
    const district = data?.place.district;
    if (!district) return undefined;
    const same = (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id);
    const load = () => api.get("/public/photos", { params: { district, country: data.place.country || undefined } }).then((r) => setPhotos((old) => (same(old, r.data) ? old : r.data))).catch(() => {});
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [data]);

  const reveal = useCallback(() => setShown(true), []);
  const part = (k) => () => { ready.current[k] = true; if (ready.current.map && ready.current.tiles) reveal(); };
  // Never wait forever: if something will not load, show the page anyway after a few seconds.
  useEffect(() => { if (!data) return undefined; const t = setTimeout(reveal, 10000); return () => clearTimeout(t); }, [data, reveal]);

  const withPhotos = photos.length > 0;
  return (
    <div className={`landing ${shown ? "" : "landing-wait"} ${withPhotos ? "" : "map-only"}`}>
      {data && (
        <>
          <section className="landing-map"><DistrictMap place={data.place} you={data.you} onReady={part("map")} onLocate={() => setRun((n) => n + 1)} /></section>
          {withPhotos && <section className="landing-media"><Tiles photos={photos} onReady={part("tiles")} /></section>}
        </>
      )}
      {!shown && <div className="landing-loader" role="status" aria-live="polite"><span className="spin" /><b>{data ? "Loading your district…" : "loading…"}</b></div>}
    </div>
  );
}
