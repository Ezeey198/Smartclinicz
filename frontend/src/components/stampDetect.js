// Finds, on the photo of a clinic's stamp, the place where the date goes and the place where the name goes, so the system can write today's date and the
// stamping person's name exactly there. The text on the photo is read in the browser (OCR); nothing is sent anywhere except the finished stamp.
//
// Boxes are always fractions (0 to 1) of the stamp picture's width and height, so they stay in place at any size.
const OCR_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";

const MONTH = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec";
const DATE_RES = [
  new RegExp(`\\d{1,2}\\s*[/\\-.]\\s*\\d{1,2}\\s*[/\\-.]\\s*\\d{2,4}`, "i"),
  new RegExp(`\\d{4}\\s*[/\\-.]\\s*\\d{1,2}\\s*[/\\-.]\\s*\\d{1,2}`, "i"),
  new RegExp(`\\d{1,2}\\s*(?:st|nd|rd|th)?\\s*(?:${MONTH})[a-z]*\\.?,?\\s*\\d{2,4}`, "i"),
  new RegExp(`(?:${MONTH})[a-z]*\\.?\\s*\\d{1,2},?\\s*\\d{2,4}`, "i"),
];
const DATE_LABEL = /^(date|dated|dte|data)$/i;
const NAME_LABEL = /^(name|names|signed|signature|sign|officer|cashier)$/i;                 // enough on their own
const NAME_LABEL_BY = /^(issued|stamped|received|approved|prepared|checked|verified|authorized|authorised)$/i;   // only with "by" after them: a bare "RECEIVED" is just a heading
const strip = (t) => String(t || "").replace(/[^A-Za-z]/g, "");

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const union = (ws) => ({ x0: Math.min(...ws.map((w) => w.x0)), y0: Math.min(...ws.map((w) => w.y0)), x1: Math.max(...ws.map((w) => w.x1)), y1: Math.max(...ws.map((w) => w.y1)) });

// The empty space that follows a label such as "DATE:" or "Name:" on the same line, up to the end of the line (or a sensible width when the line ends at the label).
function afterLabel(line, i, W, H) {
  const ws = line.words, lab = ws[i], rest = ws.slice(i + 1);
  const lh = Math.max(lab.y1 - lab.y0, H * 0.05);
  const labW = lab.x1 - lab.x0;
  const x0 = lab.x1 + W * 0.012;
  let x1 = rest.length ? Math.max(...rest.map((w) => w.x1)) : lab.x1 + Math.max(labW * 3, W * 0.28);
  x1 = Math.max(x1, x0 + W * 0.18);                                   // wide enough for a whole date or a short name
  x1 = Math.min(x1, W * 0.985);
  const cy = (lab.y0 + lab.y1) / 2;
  return { x0, x1, y0: cy - lh * 0.62, y1: cy + lh * 0.62 };
}

const toBox = (b, W, H) => {
  const x = clamp(b.x0 / W), y = clamp(b.y0 / H);
  return { x, y, w: Math.max(0.05, Math.min(1 - x, (b.x1 - b.x0) / W)), h: Math.max(0.045, Math.min(1 - y, (b.y1 - b.y0) / H)) };
};
const overlaps = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// lines: [{ words: [{ text, x0, y0, x1, y1 }] }] in pixels of a W x H picture. Returns { date?, name? } as boxes in fractions.
export function detectFields(lines, W, H) {
  let date = null, name = null, dateIsText = false;
  for (const line of lines) {
    const ws = line.words.filter((w) => w.text);
    if (!ws.length) continue;
    const text = ws.map((w) => w.text).join(" ");
    // 1. a real date already printed on the stamp: that is the place to write today's date
    for (const re of DATE_RES) {
      const m = re.exec(text);
      if (!m) continue;
      let pos = 0; const hit = [];
      for (const w of ws) { const s = pos, e = pos + w.text.length; if (e > m.index && s < m.index + m[0].length) hit.push(w); pos = e + 1; }
      if (hit.length) { date = toBox(union(hit), W, H); dateIsText = true; }
      break;
    }
    // 2. a label: "DATE:" leaves the space after it for the date, "NAME:" or "Signed by" for the name
    ws.forEach((w, i) => {
      const t = strip(w.text);
      if (!date && !dateIsText && DATE_LABEL.test(t)) date = toBox(afterLabel({ words: ws }, i, W, H), W, H);
      else if (!name && (NAME_LABEL.test(t) || NAME_LABEL_BY.test(t))) {
        const next = strip(ws[i + 1]?.text);
        const by = /^by$/i.test(next);
        if (NAME_LABEL_BY.test(t) && !by) return;
        name = toBox(afterLabel({ words: ws }, by ? i + 1 : i, W, H), W, H);   // "Received by:", "Signed by:", "Name:"
      }
    });
  }
  if (overlaps(date, name)) name = null;
  return { ...(date ? { date } : {}), ...(name ? { name } : {}) };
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

// The stamp on a white background, enlarged a little: text is read far better that way than on a transparent picture.
export function flatten(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(3, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      // make the ink dark and crisp for the reader, whatever colour the stamp is
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const lum = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]; const v = lum < 190 ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v; }
      g.putImageData(d, 0, 0);
      resolve(c);
    };
    img.onerror = () => reject(new Error("The stamp picture could not be read."));
    img.src = dataUrl;
  });
}

// Reads the picture and returns { fields: { date?, name?, aspect }, note }. Never throws: when the text cannot be read the person places the boxes by hand.
export async function findStampFields(dataUrl) {
  let canvas;
  try { canvas = await flatten(dataUrl); } catch (e) { return { fields: null, note: e.message }; }
  const W = canvas.width, H = canvas.height, aspect = H / W;
  try {
    const T = await loadOcr();
    const worker = await T.createWorker("eng");
    let data;
    try {
      await worker.setParameters({ tessedit_pageseg_mode: "11" });        // sparse text: find words wherever they are on the stamp
      data = (await worker.recognize(canvas)).data;
    } finally { await worker.terminate(); }
    const lines = (data.lines || []).map((l) => ({ words: (l.words || []).map((w) => ({ text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 })) }));
    const found = detectFields(lines, W, H);
    return { fields: { ...found, aspect }, note: Object.keys(found).length ? "" : "No date or name place was found on this stamp." };
  } catch (e) {
    return { fields: { aspect }, note: e.message || "The text on the stamp could not be read." };
  }
}

// Wipes the old date and name off the picture (inside their boxes) so only today's date and the real name show there.
export function clearBoxes(dataUrl, fields) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      for (const k of ["date", "name"]) {
        const b = fields?.[k];
        if (b) g.clearRect(Math.floor((b.x - 0.006) * c.width), Math.floor((b.y - 0.006) * c.height), Math.ceil((b.w + 0.012) * c.width), Math.ceil((b.h + 0.012) * c.height));
      }
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("The stamp picture could not be read."));
    img.src = dataUrl;
  });
}
