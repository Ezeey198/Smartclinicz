// The name shown at the left of the public top bar. Change it here and it changes everywhere on the public website.
export const SITE_NAME = "MediCare";

// The map tiles of the landing page map. {z}, {x} and {y} are filled in. The default is OpenStreetMap's free tile server; for a busy site set
// VITE_MAP_TILES to your own tile provider.
export const MAP_TILES = (import.meta.env.VITE_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png").trim();
