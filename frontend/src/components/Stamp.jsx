// One stamp as it appears on a document. When the stamp has a place for the date (and the name), today's date and the stamping person's name are written
// exactly there, on the picture itself. A stamp without such places keeps the old look: the date under the picture and the clinic name.
export const fmtStampDate = (v) => {
  const d = v ? new Date(typeof v === "string" && !/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v + "Z" : v) : new Date();
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
};

const W = 1000;
// The picture with text written inside its boxes. Everything is drawn in one SVG so it keeps its proportions at any size, on screen and on paper.
export function StampArt({ image, ink = "#1b3a8a", fields, date, name, width = 170, sample, children }) {
  const H = W * (fields.aspect || 1);
  const put = (box, text, key) => {
    if (!box || !text) return null;
    const fs = Math.min(box.h * H * 0.78, box.w * W * 0.5);
    const bw = box.w * W;
    const wide = text.length * fs * 0.62 > bw;                         // too long for its place: squeeze it to fit instead of running over the stamp
    return <text key={key} x={(box.x + box.w / 2) * W} y={(box.y + box.h / 2) * H + fs * 0.35} textAnchor="middle" fill={ink} fontSize={fs}
      fontWeight="700" fontFamily="'Arial Narrow', Arial, Helvetica, sans-serif" letterSpacing={fs * 0.03} {...(wide ? { textLength: bw * 0.96, lengthAdjust: "spacingAndGlyphs" } : {})}>{text}</text>;
  };
  return (
    <svg className="stamp-art" viewBox={`0 0 ${W} ${H}`} style={{ width, maxWidth: "100%", height: "auto", display: "block" }} role="img" aria-label="Clinic stamp">
      <image href={image} x="0" y="0" width={W} height={H} />
      {put(fields.date, fmtStampDate(date), "d")}
      {put(fields.name, name, "n")}
      {sample && <title>Stamp preview</title>}
      {children}
    </svg>
  );
}

export default function Stamp({ image, ink = "#1b3a8a", date, clinic, fields, name }) {
  const placed = !!(fields && fields.aspect && fields.date);
  return (
    <figure className="stamp-block">
      {placed ? <StampArt image={image} ink={ink} fields={fields} date={date} name={name} /> : <img src={image} alt="Clinic stamp" />}
      {!placed && <div className="stamp-date" style={{ color: ink, borderColor: ink }}>{fmtStampDate(date)}</div>}
      {clinic && <figcaption><b>{clinic}</b></figcaption>}
    </figure>
  );
}
