// One stamp as it appears on a document. When the stamp picture has places for them, the clinic's name, today's date, its P.O. Box line and its motto are
// written exactly there, on the picture itself, from the clinic's current details. A stamp without such places keeps the old look: the date under the picture.
export const fmtStampDate = (v) => {
  const d = v ? new Date(typeof v === "string" && !/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v + "Z" : v) : new Date();
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
};

const W = 1000;
export const PLACES = ["name", "date", "box", "motto"];
export const PLACE_LABEL = { name: "Clinic name", date: "Date", box: "P.O. Box", motto: "Motto" };
const STYLE = {   // the look of each line: a serif title, a bold narrow date, plain sans lines
  name: { family: "'Times New Roman', Times, serif", weight: 700, space: 0.015 },
  date: { family: "'Arial Narrow', Arial, Helvetica, sans-serif", weight: 800, space: 0.03 },
  box: { family: "Arial, Helvetica, sans-serif", weight: 500, space: 0.05 },
  motto: { family: "Arial, Helvetica, sans-serif", weight: 500, space: 0.04 },
};

// Splits a text into n lines of similar length, breaking only between words.
function wrap(text, n) {
  const words = text.split(/\s+/).filter(Boolean);
  if (n <= 1 || words.length <= 1) return [text];
  n = Math.min(n, words.length);
  const total = text.length; const out = []; let cur = "";
  for (const w of words) {
    const target = total / n;
    if (cur && out.length < n - 1 && (cur + " " + w).length > target * 1.05 && cur.length >= target * 0.6) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w;
  }
  out.push(cur);
  return out;
}

// The picture with the text written inside its places. One SVG, so it keeps its proportions at any size, on screen and on paper.
export function StampArt({ image, ink = "#1b3a8a", fields, date, texts = {}, width = 170, children }) {
  const H = W * (fields.aspect || 1);
  const put = (key) => {
    const b = fields[key];
    const raw = key === "date" ? fmtStampDate(date) : texts[key];
    if (!b || !raw) return null;
    const st = STYLE[key], text = b.upper ? raw.toUpperCase() : raw;
    const rows = wrap(text, b.lines || 1), bw = b.w * W * 0.98, slot = (b.h * H) / rows.length;
    const longest = Math.max(...rows.map((r) => r.length));
    const cw = b.upper ? 0.68 : 0.56;                                   // average width of a letter, as a share of the font size
    const fs = Math.min(slot * 0.74, bw / (longest * cw + longest * st.space));
    return rows.map((r, i) => {
      const est = r.length * fs * (cw + st.space), squeeze = est > bw;
      return <text key={key + i} x={(b.x + b.w / 2) * W} y={b.y * H + slot * (i + 0.5) + fs * 0.35} textAnchor="middle" fill={b.color || ink} fontSize={fs} fontWeight={st.weight}
        fontFamily={st.family} letterSpacing={fs * st.space} {...(squeeze ? { textLength: bw, lengthAdjust: "spacingAndGlyphs" } : {})}>{r}</text>;
    });
  };
  return (
    <svg className="stamp-art" viewBox={`0 0 ${W} ${H}`} style={{ width, maxWidth: "100%", height: "auto", display: "block" }} role="img" aria-label="Clinic stamp">
      <image href={image} x="0" y="0" width={W} height={H} />
      {PLACES.map(put)}
      {children}
    </svg>
  );
}

export default function Stamp({ image, ink = "#1b3a8a", date, clinic, fields, texts }) {
  const placed = !!(fields && fields.aspect && PLACES.some((k) => fields[k]));
  return (
    <figure className="stamp-block">
      {placed ? <StampArt image={image} ink={ink} fields={fields} date={date} texts={texts || {}} width={200} /> : <img src={image} alt="Clinic stamp" />}
      {!(placed && fields.date) && <div className="stamp-date" style={{ color: ink, borderColor: ink }}>{fmtStampDate(date)}</div>}
      {clinic && !(placed && fields.name) && <figcaption><b>{clinic}</b></figcaption>}
    </figure>
  );
}
