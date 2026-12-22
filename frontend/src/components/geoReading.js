// A phone's first GPS reading is often rough (tens of metres) and sharpens over a few seconds. So instead of taking the first one, this listens for up to
// `timeout` ms and keeps the BEST reading, stopping early as soon as one is exact enough (`target` metres). It is used for clock-in and for saving the
// clinic's exact point, where the whole system relies on a 10 m radius.
export function bestPosition({ target = 8, timeout = 30000, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject({ code: 0 });
    if (window.isSecureContext === false) return reject({ code: -1 });
    let best = null, done = false, id, timer;
    const finish = (pos, err) => { if (done) return; done = true; navigator.geolocation.clearWatch(id); clearTimeout(timer); pos ? resolve(pos) : reject(err); };
    id = navigator.geolocation.watchPosition(
      (p) => {
        if (!best || p.coords.accuracy < best.coords.accuracy) best = p;
        onProgress?.(Math.round(best.coords.accuracy));
        if (best.coords.accuracy <= target) finish(best);
      },
      (err) => { if (err.code === 1 || !best) finish(null, err); },       // blocked, or nothing found at all
      { enableHighAccuracy: true, maximumAge: 0, timeout },
    );
    timer = setTimeout(() => (best ? finish(best) : finish(null, { code: 3 })), timeout);
  });
}

export const GEO_ERRORS = {
  [-1]: "Location only works on a secure (https) address. Open the website with https.",
  0: "This device or browser cannot find its position. Use a phone, or a browser that supports location.",
  1: "Location access is blocked for this website. Allow it (see how below), then try again.",
  2: "Your device could not work out its position. Turn on GPS (high accuracy) and try again.",
  3: "Finding your position took too long. Go outside or next to a window, make sure GPS is on, and try again.",
};
