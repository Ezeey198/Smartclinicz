import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api";
import DistrictMap from "./DistrictMap";
import Tiles from "./Tiles";

// Where the visitor is: the browser's position, or null when they decline, it is unavailable or it takes too long.
const position = () => new Promise((done) => {
  if (!navigator.geolocation) return done(null);
  const t = setTimeout(() => done(null), 9000);
  navigator.geolocation.getCurrentPosition((p) => { clearTimeout(t); done({ lat: p.coords.latitude, lng: p.coords.longitude }); }, () => { clearTimeout(t); done(null); }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 });
});

// The landing page. The left two fifths are a map of the visitor's district with their exact position and every clinic and pharmacy in it. The right
// three fifths are photos (two on top) and videos (two below) from those clinics and pharmacies only. Nothing is shown until the map tiles, the photos and
// the videos have all loaded, and then everything appears at the same moment.
export default function Home() {
  const [data, setData] = useState(null);          // { place, you, photos, videos } once the district is known
  const [shown, setShown] = useState(false);
  const [run, setRun] = useState(0);
  const ready = useRef({ map: false, tiles: false });
  useEffect(() => { document.documentElement.classList.add("tiles-home"); return () => document.documentElement.classList.remove("tiles-home"); }, []);

  useEffect(() => {
    let live = true;
    ready.current = { map: false, tiles: false };
    setShown(false); setData(null);
    (async () => {
      const you = await position();
      let place = null;
      try { place = (await api.get("/public/district", { params: you ? { lat: +you.lat.toFixed(3), lng: +you.lng.toFixed(3) } : {} })).data; } catch { /* the server could not be reached: an empty map */ }
      place = place || { district: null, city: null, country: null, detected: false, boundary: null, clinics: [] };
      const params = { district: place.district, country: place.country || undefined };
      const get = (k) => (place.district ? api.get(`/public/${k}`, { params }).then((r) => r.data).catch(() => []) : Promise.resolve([]));
      const [photos, videos] = await Promise.all([get("photos"), get("videos")]);
      if (live) setData({ place, you, photos, videos });
    })();
    return () => { live = false; };
  }, [run]);

  const reveal = useCallback(() => setShown(true), []);
  const part = (k) => () => { ready.current[k] = true; if (ready.current.map && ready.current.tiles) reveal(); };
  // Never wait forever: if something will not load, show the page anyway after a few seconds.
  useEffect(() => { if (!data) return undefined; const t = setTimeout(reveal, 10000); return () => clearTimeout(t); }, [data, reveal]);

  return (
    <div className={`landing ${shown ? "" : "landing-wait"}`}>
      {data && (
        <>
          <section className="landing-map"><DistrictMap place={data.place} you={data.you} onReady={part("map")} onLocate={() => setRun((n) => n + 1)} /></section>
          <section className="landing-media">
            <Tiles photos={data.photos} videos={data.videos} district={data.place.district} country={data.place.country} onReady={part("tiles")} />
            {data.place.district && data.photos.length + data.videos.length === 0 && <p className="landing-note">No clinic or pharmacy in {data.place.district} has shared photos or videos yet. <Link to="/clinics">Browse all clinics and pharmacies</Link></p>}
          </section>
        </>
      )}
      {!shown && <div className="landing-loader" role="status" aria-live="polite"><span className="spin" /><b>{data ? "Loading your district…" : "Finding your district…"}</b></div>}
    </div>
  );
}
