// Finds, on the photo of a clinic's stamp, the places where the clinic name, the date, the P.O. Box line and the motto are printed, so the system can wipe
// them and write the clinic's CURRENT details (and today's date) exactly there. The text is read in the browser (OCR); only the finished stamp is sent to the server.
//
// How it works: the lines of text are found from the ink itself (so a line the reader misses is still found), the reader then says which line is which
// (a date, a P.O. Box, ...), and the clinic's own details help to tell the name from the motto. Boxes are fractions (0 to 1) of the picture's width and height.
const OCR_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";

const MONTH = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec";
const DATE_RES = [
  /\d{1,2}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{2,4}/i,
  /\d{4}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{1,2}/i,
  new RegExp(`\\d{1,2}\\s*(?:st|nd|rd|th)?\\s*(?:${MONTH})[a-z]*\\.?,?\\s*\\d{2,4}`, "i"),
  new RegExp(`(?:${MONTH})[a-z]*\\.?\\s*\\d{1,2},?\\s*\\d{2,4}`, "i"),
];
const DATE_LABEL = /^(date|dated)$/i;
const BOX_RE = /p\s*[.,]?\s*o\s*[.,]?\s*box|\bbox\s*\d{2,}|\bp\.?\s*o\.?\b.*\d{3,}/i;
const tokens = (t) => String(t || "").toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 1);
const overlap = (text, target) => { const a = new Set(tokens(text)), b = tokens(target); return b.length ? b.filter((x) => a.has(x)).length / b.length : 0; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// ---- 1. the lines of text, found from the ink. ink: Uint8Array (1 = ink) of W x H pixels.
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
// A straight line v = a*t + b through points [t, v], ignoring stray points. Photos of stamps are rarely straight, so the frame is fitted, not assumed.
function fitLine(pts, tol) {
  const n = pts.length;
  if (n < 12) return null;
  const step = Math.max(1, Math.floor(n / 30)), slopes = [];
  for (let i = 0; i < n; i += step) for (let j = i + Math.floor(n / 3); j < n; j += step) { const dt = pts[j][0] - pts[i][0]; if (dt) slopes.push((pts[j][1] - pts[i][1]) / dt); }
  if (!slopes.length) return null;
  const a = median(slopes), b = median(pts.map(([t, v]) => v - a * t));
  return pts.filter(([t, v]) => Math.abs(v - (a * t + b)) <= tol).length >= n * 0.5 ? { a, b } : null;
}

// The four sides of the stamp's frame (when it has one), so they can be ignored while the text is looked for.
function frameOf(ink, W, H) {
  const zx = Math.round(W * 0.12), zy = Math.round(H * 0.12), L = [], R = [], T = [], B = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < zx; x++) if (ink[y * W + x]) { L.push([y, x]); break; }
    for (let x = W - 1; x >= W - zx; x--) if (ink[y * W + x]) { R.push([y, x]); break; }
  }
  for (let x = zx; x < W - zx; x++) {
    for (let y = 0; y < zy; y++) if (ink[y * W + x]) { T.push([x, y]); break; }
    for (let y = H - 1; y >= H - zy; y--) if (ink[y * W + x]) { B.push([x, y]); break; }
  }
  const tx = W * 0.012, ty = H * 0.012;
  return { l: fitLine(L, tx), r: fitLine(R, tx), t: fitLine(T, ty), b: fitLine(B, ty) };
}

export function textBands(ink, W, H) {
  const f = frameOf(ink, W, H), mx = W * 0.014, my = H * 0.02;
  const left = (y) => (f.l ? f.l.a * y + f.l.b + mx : W * 0.045), right = (y) => (f.r ? f.r.a * y + f.r.b - mx : W * 0.955);
  const top = (x) => (f.t ? f.t.a * x + f.t.b + my : 0), bottom = (x) => (f.b ? f.b.a * x + f.b.b - my : H);
  const inside = (x, y) => x > left(y) && x < right(y) && y > top(x) && y < bottom(x);
  const cnt = new Uint32Array(H), x0s = new Int32Array(H).fill(W), x1s = new Int32Array(H).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ink[y * W + x] && inside(x, y)) { cnt[y]++; if (x < x0s[y]) x0s[y] = x; if (x > x1s[y]) x1s[y] = x; }
  const on = (y) => cnt[y] >= Math.max(2, W * 0.004);
  const gap = Math.max(2, Math.round(H * 0.012));
  const bands = [];
  let y = 0;
  while (y < H) {
    if (!on(y)) { y++; continue; }
    let y0 = y, y1 = y, miss = 0;
    while (y < H && miss <= gap) { if (on(y)) { y1 = y; miss = 0; } else miss++; y++; }
    if (y1 - y0 + 1 >= H * 0.03) {
      let x0 = W, x1 = -1, iL = 0, iR = W;
      for (let yy = y0; yy <= y1; yy++) { if (cnt[yy]) { x0 = Math.min(x0, x0s[yy]); x1 = Math.max(x1, x1s[yy]); } iL = Math.max(iL, left(yy)); iR = Math.min(iR, right(yy)); }
      if (x1 > x0) {
        // runs of ink along the line, split where there is a wide gap (the date and the marks beside it are separate runs)
        const has = new Uint8Array(W);
        for (let yy = y0; yy <= y1; yy++) for (let x = x0; x <= x1; x++) if (ink[yy * W + x] && inside(x, yy)) has[x] = 1;
        const runs = []; let rs = -1, last = -1; const g = W * 0.08;
        for (let x = x0; x <= x1; x++) if (has[x]) { if (rs < 0) rs = x; else if (x - last > g) { runs.push([rs, last]); rs = x; } last = x; }
        if (rs >= 0) runs.push([rs, last]);
        bands.push({ y0, y1, x0, x1, runs, innerL: Math.round(iL), innerR: Math.round(iR) });
      }
    }
  }
  return { bands, innerL: Math.round(left(H / 2)), innerR: Math.round(right(H / 2)) };
}

// ---- 2. which line is which. words: [{ text, x0, y0, x1, y1, conf }] from the reader (may be wrong or incomplete). details: { name, tagline, box } of the clinic.
export function classify({ bands, innerL, innerR }, words, W, H, details = {}) {
  const good = words.filter((w) => w.text && (w.conf === undefined || w.conf >= 40) && !(w.text.length === 1 && !/[0-9A-Za-z]/.test(w.text)));
  const inBand = (b) => good.filter((w) => { const cy = (w.y0 + w.y1) / 2; return cy >= b.y0 - 2 && cy <= b.y1 + 2; }).sort((p, q) => p.x0 - q.x0);
  const info = bands.map((b) => { const ws = inBand(b); return { ...b, ws, text: ws.map((w) => w.text).join(" ") }; });
  const out = {};
  const used = new Set();

  // the date: a real date printed on the stamp, or the space after "DATE:"
  let di = info.findIndex((b) => DATE_RES.some((re) => re.test(b.text)));
  let dateBox = null;
  if (di >= 0) {
    const b = info[di], re = DATE_RES.find((r) => r.test(b.text)), m = re.exec(b.text);
    let pos = 0; const hit = [];
    for (const w of b.ws) { const s = pos, e = pos + w.text.length; if (e > m.index && s < m.index + m[0].length) hit.push(w); pos = e + 1; }
    if (hit.length) {
      let x0 = Math.min(...hit.map((w) => w.x0)), x1 = Math.max(...hit.map((w) => w.x1));
      const run = (b.runs || []).find((r) => r[0] <= (x0 + x1) / 2 && r[1] >= (x0 + x1) / 2);      // the whole run of ink the date words sit in
      if (run) { x0 = Math.min(x0, run[0]); x1 = Math.max(x1, run[1]); }
      dateBox = { x0, x1, y0: b.y0, y1: b.y1 };
    }
  } else {
    di = info.findIndex((b) => b.ws.some((w) => DATE_LABEL.test(w.text.replace(/[^A-Za-z]/g, ""))));
    if (di >= 0) { const b = info[di], i = b.ws.findIndex((w) => DATE_LABEL.test(w.text.replace(/[^A-Za-z]/g, ""))); dateBox = { x0: b.ws[i].x1 + W * 0.012, x1: Math.min(b.x1, innerR), y0: b.y0, y1: b.y1 }; if (dateBox.x1 - dateBox.x0 < W * 0.18) dateBox.x1 = Math.min(innerR, dateBox.x0 + W * 0.28); }
  }
  if (dateBox) { out.date = { ...dateBox, lines: 1 }; used.add(di); }

  // the P.O. Box line
  const bi = info.findIndex((b, i) => !used.has(i) && (BOX_RE.test(b.text) || (details.box && overlap(b.text, details.box) >= 0.5)));
  if (bi >= 0) { out.box = { x0: info[bi].innerL, x1: info[bi].innerR, y0: info[bi].y0, y1: info[bi].y1, lines: 1 }; used.add(bi); }

  // the name (title lines above the date) and the motto (the line or lines under everything else)
  const dy = di >= 0 ? info[di].y0 : H * 0.5, by = bi >= 0 ? info[bi].y1 : (di >= 0 ? info[di].y1 : H * 0.5);
  const rest = info.map((b, i) => ({ ...b, i })).filter((b) => !used.has(b.i));
  const asMotto = (b) => (details.tagline && overlap(b.text, details.tagline) >= 0.5) || (b.y0 >= by && !(details.name && overlap(b.text, details.name) >= 0.5));
  const nameBands = rest.filter((b) => !asMotto(b) && b.y1 <= dy + 2);
  const mottoBands = rest.filter((b) => asMotto(b) && b.y0 >= (di >= 0 ? info[di].y1 : 0) - 2 && !nameBands.includes(b));
  const merge = (list) => ({ x0: Math.max(...list.map((b) => b.innerL)), x1: Math.min(...list.map((b) => b.innerR)), y0: Math.min(...list.map((b) => b.y0)), y1: Math.max(...list.map((b) => b.y1)), lines: list.length });
  if (nameBands.length) out.name = merge(nameBands);
  if (mottoBands.length) out.motto = merge(mottoBands);
  // writing style: was the old text in capitals?
  const upper = (key) => { const t = info.filter((b) => out[key] && b.y0 >= out[key].y0 - 2 && b.y1 <= out[key].y1 + 2).map((b) => b.text).join("").replace(/[^A-Za-z]/g, ""); return t.length ? t === t.toUpperCase() : key !== "motto"; };
  for (const k of Object.keys(out)) {
    const b = out[k];
    const padY = Math.max(2, (b.y1 - b.y0) * 0.06);
    const x = clamp(b.x0 / W), y = clamp((b.y0 - padY) / H);
    out[k] = { x, y, w: Math.max(0.05, Math.min(1 - x, (b.x1 - b.x0) / W)), h: Math.max(0.04, Math.min(1 - y, (b.y1 - b.y0 + 2 * padY) / H)), lines: Math.min(4, b.lines), upper: k === "date" ? true : upper(k) };
  }
  return out;
}

// ---- the browser side: read the text on the picture
function loadOcr() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = OCR_URL; s.async = true;
    s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error("The text reader did not start.")));
    s.onerror = () => reject(new Error("The text reader could not be loaded. Check the internet connection."));
    document.head.appendChild(s);
  });
}

// The stamp on a white background, enlarged, ink black: text is read far better that way than on a transparent picture.
export function flatten(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(3, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d", { willReadFrequently: true });
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data, ink = new Uint8Array(c.width * c.height);
      for (let i = 0, j = 0; i < p.length; i += 4, j++) { const lum = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]; const dark = lum < 190; ink[j] = dark ? 1 : 0; p[i] = p[i + 1] = p[i + 2] = dark ? 0 : 255; p[i + 3] = 255; }
      g.putImageData(d, 0, 0);
      resolve({ canvas: c, ink });
    };
    img.onerror = () => reject(new Error("The stamp picture could not be read."));
    img.src = dataUrl;
  });
}

// The colour each place was printed in (the date is often red, the rest blue), so the new text matches.
export function sampleColors(dataUrl, fields) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const hex = (r, gr, b) => "#" + [r, gr, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
      const out = { ...fields };
      for (const k of ["date", "name", "box", "motto"]) {
        const b = fields[k]; if (!b) continue;
        const x = Math.floor(b.x * c.width), y = Math.floor(b.y * c.height), w = Math.max(1, Math.floor(b.w * c.width)), h = Math.max(1, Math.floor(b.h * c.height));
        const p = g.getImageData(x, y, w, h).data;
        let r = 0, gg = 0, bb = 0, a = 0;
        for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { r += p[i]; gg += p[i + 1]; bb += p[i + 2]; a++; }          // solid ink only: the edges are blended with the paper
        if (a > 0) out[k] = { ...b, color: hex(r / a, gg / a, bb / a) };
      }
      resolve(out);
    };
    img.onerror = () => resolve(fields);
    img.src = dataUrl;
  });
}

// Reads the picture. Returns { fields: { aspect, date?, name?, box?, motto? }, note }. Never throws: when the picture cannot be read the person places the boxes by hand.
export async function findStampFields(dataUrl, details = {}) {
  let flat;
  try { flat = await flatten(dataUrl); } catch (e) { return { fields: null, note: e.message }; }
  const { canvas, ink } = flat, W = canvas.width, H = canvas.height, aspect = H / W;
  const layout = textBands(ink, W, H);
  let words = [], note = "";
  try {
    const T = await loadOcr();
    const worker = await T.createWorker("eng");
    try {
      await worker.setParameters({ tessedit_pageseg_mode: "11" });        // sparse text: find words wherever they are on the stamp
      const { data } = await worker.recognize(canvas);
      words = (data.words || []).map((w) => ({ text: w.text, conf: w.confidence, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }));
    } finally { await worker.terminate(); }
  } catch (e) { note = e.message || "The text on the stamp could not be read."; }
  const found = classify(layout, words, W, H, details);
  let fields = { aspect, ...found };
  fields = await sampleColors(dataUrl, fields);
  return { fields, note: note || (Object.keys(found).length ? "" : "No text places were found on this stamp.") };
}

// Wipes the old text off the picture (inside the boxes) so only the system's current details show there.
export function clearBoxes(dataUrl, fields) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      for (const k of ["date", "name", "box", "motto"]) {
        const b = fields?.[k];
        if (b) g.clearRect(Math.floor((b.x - 0.004) * c.width), Math.floor((b.y - 0.004) * c.height), Math.ceil((b.w + 0.008) * c.width), Math.ceil((b.h + 0.008) * c.height));
      }
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("The stamp picture could not be read."));
    img.src = dataUrl;
  });
}
