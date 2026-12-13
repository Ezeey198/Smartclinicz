
import axios from "axios";
import { store } from "./storage";

export const TOKEN_KEY = "clinicpro_token";

// Actual deployed FastAPI backend
const BACKEND_URL =
  "https://smartclinicz-back-p4j3wt7io-ezeey-core.vercel.app";

let origin = (import.meta.env.VITE_API_URL || "")
  .trim()
  .replace(/\/+$/, "");

if (origin && !/^https?:\/\//.test(origin)) {
  origin = "https://" + origin;
}

const onThisComputer =
  typeof window !== "undefined" &&
  /^(localhost$|127\.|192\.168\.|10\.)/.test(
    window.location.hostname
  );

if (!origin && !onThisComputer) {
  origin = BACKEND_URL;
}

export const API_BASE = origin ? `${origin}/api` : "/api";

const api = axios.create({
  baseURL: API_BASE,
});

api.interceptors.request.use((c) => {
  const t = store.get(TOKEN_KEY);
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});

// Only the signed-in workspace is sent to sign-in.
const signInPage = () =>
  window.location.pathname.startsWith("/super")
    ? "/superadmin"
    : "/login";

const inWorkspace = () =>
  /^\/(app|super)(\/|$)/.test(window.location.pathname);

api.interceptors.response.use(
  (r) => r,
  (e) => {
    const url = e.config?.url || "";

    if (
      e.response?.status === 401 &&
      store.get(TOKEN_KEY) &&
      !url.includes("/auth/login")
    ) {
      store.del(TOKEN_KEY);
      if (inWorkspace()) window.location.href = signInPage();
    }

    if (
      e.response?.status === 403 &&
      String(e.response?.data?.detail || "").includes(
        "deactivated by the system administrator"
      ) &&
      store.get(TOKEN_KEY)
    ) {
      store.del(TOKEN_KEY);
      if (inWorkspace()) window.location.assign(signInPage());
    }

    if (
      e.response?.status === 402 &&
      store.get(TOKEN_KEY) &&
      inWorkspace()
    ) {
      window.location.assign("/app");
    }

    return Promise.reject(e);
  }
);

export const errMsg = (e) => {
  if (e.response?.status === 413) {
    return "That file is too large for the server. Use a smaller file, or add a YouTube or Vimeo link for videos.";
  }

  const d = e.response?.data?.detail;

  if (
    e.response?.status === 404 &&
    (!d || d === "Not Found")
  ) {
    return "The server does not have this feature yet. The backend must be redeployed with the latest files. Open /api/health on your server to see what failed to start.";
  }

  if (!d) return e.message || "Something went wrong. Try again.";

  if (typeof d === "string") return d;

  if (Array.isArray(d)) {
    return d
      .map(
        (x) =>
          `${String(x.loc?.slice(-1)[0] || "").replace(/_/g, " ")}: ${x.msg}`
      )
      .join(". ");
  }

  return "Something went wrong. Try again.";
};

export default api;
