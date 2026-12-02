import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth";
import { SITE_NAME } from "../../config/site";

const SECRET_CLICKS = 10, MAX_GAP_MS = 800;       // ten clicks in a row, each within 0.8 seconds of the one before

// The public website. The top bar: the name on the left, then About and Clinics, and Sign in on the right.
export default function PublicLayout() {
  const { user } = useAuth();
  const nav = useNavigate();
  const go = useRef(nav);
  go.current = nav;
  // The hidden way to the superadmin sign-in: exactly TEN clicks or taps in a row, anywhere on the public pages (the landing page included).
  // Nothing may come between them: each click must follow the one before within MAX_GAP_MS, and the count starts again from nothing if there is a
  // longer pause, a key is pressed, the page is scrolled, or another page is opened. Fewer than ten, or ten with a break in them, do nothing.
  const taps = useRef({ n: 0, last: 0 });
  const { pathname } = useLocation();
  useEffect(() => { taps.current = { n: 0, last: 0 }; }, [pathname]);
  useEffect(() => {
    const reset = () => { taps.current.n = 0; taps.current.last = 0; };
    const tap = (e) => {
      if (e.button > 0) return;                       // left mouse button or a finger only
      const now = Date.now();
      const c = taps.current;
      c.n = c.n > 0 && now - c.last <= MAX_GAP_MS ? c.n + 1 : 1;     // a pause of any length beyond the limit starts the count again
      c.last = now;
      if (c.n === SECRET_CLICKS) { reset(); setTimeout(() => go.current("/superadmin"), 60); }   // after any link under the finger has done its own navigation
    };
    document.addEventListener("pointerup", tap, true);          // pointer events fire for mouse and touch alike, even on empty areas of the page
    document.addEventListener("keydown", reset, true);
    document.addEventListener("wheel", reset, true);
    return () => { document.removeEventListener("pointerup", tap, true); document.removeEventListener("keydown", reset, true); document.removeEventListener("wheel", reset, true); };
  }, []);
  return (
    <div className="pub">
      <header className="pub-head">
        <Link to="/" className="pub-brand">{SITE_NAME}</Link>
        <nav className="pub-nav"><NavLink to="/about">About</NavLink><NavLink to="/clinics">Clinics</NavLink></nav>
        <div className="pub-right">
          {user ? <Link className="btn primary" to={user.is_superadmin ? "/super" : "/app"}>Open my workspace</Link> : <Link className="btn primary" to="/login">Sign in</Link>}
        </div>
      </header>
      <main className="pub-main"><Outlet /></main>
      <footer className="pub-foot">{SITE_NAME} · clinics and pharmacies, online</footer>
    </div>
  );
}
