import { useEffect, useRef, useState } from "react";
import { RotateCcw, RotateCw, Trash2 } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import Stamp, { StampArt } from "../../components/Stamp";
import { clearBoxes, findStampFields } from "../../components/stampDetect";
import { drawScaled, extractStamp, loadImage } from "../../components/stampProcessing";
import { Empty, Input, Notice, PageHead, Pill, Spinner, fmtStamp, label } from "../../components/ui";

// The stamp picture with the date place and the name place drawn on it. Drag a box to move it, drag its corner to resize it.
function FieldEditor({ image, ink, fields, onChange, name }) {
  const ref = useRef();
  const drag = useRef(null);
  const start = (key, mode) => (e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { key, mode, x: e.clientX, y: e.clientY, box: { ...fields[key] } }; };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const r = ref.current.getBoundingClientRect(), dx = (e.clientX - d.x) / r.width, dy = (e.clientY - d.y) / r.height, b = d.box;
    const nb = d.mode === "move"
      ? { ...b, x: Math.max(0, Math.min(1 - b.w, b.x + dx)), y: Math.max(0, Math.min(1 - b.h, b.y + dy)) }
      : { ...b, w: Math.max(0.06, Math.min(1 - b.x, b.w + dx)), h: Math.max(0.04, Math.min(1 - b.y, b.h + dy)) };
    onChange({ ...fields, [d.key]: nb });
  };
  const end = () => { drag.current = null; };
  return (
    <div className="stamp-editor" ref={ref} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <StampArt image={image} ink={ink} fields={fields} date={new Date().toISOString()} name={name} width={320} />
      {["date", "name"].map((k) => fields[k] && (
        <div key={k} className={`box ${k}`} style={{ left: `${fields[k].x * 100}%`, top: `${fields[k].y * 100}%`, width: `${fields[k].w * 100}%`, height: `${fields[k].h * 100}%` }} onPointerDown={start(k, "move")}>
          <b>{k === "date" ? "Date goes here" : "Name goes here"}</b><i className="grip" onPointerDown={start(k, "resize")} />
        </div>))}
    </div>
  );
}

export default function ClinicStamp() {
  const { user } = useAuth();
  const [saved, setSaved] = useState(null);
  const [log, setLog] = useState([]);
  const [img, setImg] = useState(null);
  const [rot, setRot] = useState(0);
  const [sens, setSens] = useState(55);
  const [ink, setInk] = useState("original");
  const [result, setResult] = useState(null);
  const [orig, setOrig] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef();
  const [fields, setFields] = useState(null);      // where the date and the name go on the new stamp picture
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState("");
  const edited = useRef(false);

  const load = () => { api.get("/stamps/clinic").then((r) => setSaved(r.data)); api.get("/stamps/log").then((r) => setLog(r.data)); };
  useEffect(load, []);

  useEffect(() => {   // redo the clean-up whenever the photo, rotation, sensitivity or colour changes
    if (!img) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const c = drawScaled(img, rot);
      setOrig(c.toDataURL("image/jpeg", 0.7));
      setResult(extractStamp(c, { sensitivity: sens, ink }));
    }, 120);
    return () => clearTimeout(timer.current);
  }, [img, rot, sens, ink]);

  useEffect(() => {   // read the text on the stamp and find the date and name places by itself (unless the person already moved them)
    if (!result) { setFields(null); setNote(""); return undefined; }
    let cancelled = false;
    const t = setTimeout(async () => {
      setFinding(true);
      const r = await findStampFields(result.dataUrl);
      if (cancelled) return;
      if (!edited.current || !fields) { setFields(r.fields); setNote(r.note); }
      setFinding(false);
    }, 700);
    return () => { cancelled = true; clearTimeout(t); };
  }, [result?.dataUrl]);
  const change = (f) => { edited.current = true; setFields(f); };
  const addBox = (k) => change({ ...fields, [k]: k === "date" ? { x: 0.3, y: 0.62, w: 0.4, h: 0.1 } : { x: 0.3, y: 0.78, w: 0.4, h: 0.1 } });
  const dropBox = (k) => { const f = { ...fields }; delete f[k]; change(f); };

  const pick = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setMsg(null); edited.current = false;
    try { setImg(await loadImage(f)); setRot(0); } catch (x) { setMsg({ tone: "error", text: x.message }); }
  };
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const places = fields && (fields.date || fields.name) ? fields : null;
      const image = places ? await clearBoxes(result.dataUrl, places) : result.dataUrl;      // the old date and name are wiped from the picture
      await api.put("/stamps/clinic", { image, ink: result.ink, fields: places });
      setMsg({ tone: "success", text: places?.date ? "The clinic stamp is saved. Today's date and the stamping person's name will be written exactly where you see them marked." : "The clinic stamp is saved. Staff can now stamp documents with it." });
      setImg(null); setResult(null); setFields(null); load();
    }
    catch (x) { setMsg({ tone: "error", text: errMsg(x) }); } finally { setBusy(false); }
  };
  const remove = async () => { if (window.confirm("Remove the clinic stamp? Documents already stamped keep their record.")) { await api.delete("/stamps/clinic"); load(); } };
  if (!saved) return <Spinner />;

  return (
    <>
      <PageHead title="Clinic stamp" sub="Upload a photo of your clinic's stamp. It is cleaned up into a digital stamp that staff use on documents, with the date filled in automatically." />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="stamp-grid">
        <div className="panel pad">
          <h3 style={{ marginBottom: 12 }}>1. Upload a photo of the stamp</h3>
          <p className="hint" style={{ marginTop: 0 }}>Stamp it on plain white paper, in good light, and photograph it straight on. The stamp should fill most of the photo.</p>
          <input className="input" type="file" accept="image/*" onChange={pick} />
          {img && (
            <>
              <div className="row" style={{ margin: "14px 0" }}>
                <button className="btn ghost sm" onClick={() => setRot((rot + 270) % 360)}><RotateCcw size={14} /> Rotate left</button>
                <button className="btn ghost sm" onClick={() => setRot((rot + 90) % 360)}><RotateCw size={14} /> Rotate right</button>
              </div>
              <Input label={`Ink detail: ${sens}`} hint="Raise it if parts of the stamp are missing. Lower it if paper marks or shadows show up.">
                <input type="range" min="10" max="95" value={sens} onChange={(e) => setSens(Number(e.target.value))} /></Input>
              <Input label="Ink colour"><select className="input" value={ink} onChange={(e) => setInk(e.target.value)}>
                <option value="original">Keep the stamp's own colours</option><option value="blue">Blue</option><option value="red">Red</option><option value="violet">Violet</option><option value="black">Black</option></select></Input>
              <div className="stamp-compare">
                <div><span className="sub">Your photo</span><img src={orig} alt="Photo of the stamp" /></div>
                <div><span className="sub">Digital stamp</span>
                  <div className="checker">{result ? <img src={result.dataUrl} alt="Digital stamp" /> : <p className="sub" style={{ padding: 20 }}>No stamp found. Raise the ink detail or use a clearer photo.</p>}</div></div>
              </div>
            </>
          )}
        </div>
        <div className="panel pad">
          <h3 style={{ marginBottom: 12 }}>2. How it will look on a document</h3>
          {(result || saved.has_stamp) ? (
            <>
              <div className="stamp-preview">
                {result && fields ? <FieldEditor image={result.dataUrl} ink={result.ink} fields={fields} onChange={change} name={user.full_name} />
                  : <Stamp image={result ? result.dataUrl : saved.image} ink={result ? result.ink : saved.ink} fields={result ? null : saved.fields} date={new Date().toISOString()} name={user.full_name} clinic={user.clinic?.name} />}
              </div>
              {result && finding && <p className="hint">Reading the stamp to find where the date and the name go…</p>}
              {result && !finding && fields && (
                <div className="hint">
                  {fields.date ? <p style={{ margin: "0 0 6px" }}><b>Date place found.</b> Today's date will be written in the red box.</p> : <p style={{ margin: "0 0 6px" }}>No date place was found. {note}</p>}
                  {fields.name ? <p style={{ margin: "0 0 6px" }}><b>Name place found.</b> The name of the person who stamps will be written in the teal box.</p> : <p style={{ margin: "0 0 6px" }}>No name place was found on this stamp, so no name will be written.</p>}
                  <p style={{ margin: "0 0 8px" }}>Drag a box to move it and its corner to resize it. Anything printed inside a box (an old date or name) is wiped when you save.</p>
                  <div className="row">
                    {!fields.date && <button type="button" className="btn ghost sm" onClick={() => addBox("date")}>Add date place</button>}
                    {!fields.name && <button type="button" className="btn ghost sm" onClick={() => addBox("name")}>Add name place</button>}
                    {fields.date && <button type="button" className="btn ghost sm" onClick={() => dropBox("date")}>Remove date place</button>}
                    {fields.name && <button type="button" className="btn ghost sm" onClick={() => dropBox("name")}>Remove name place</button>}
                  </div>
                </div>)}
              {!result && <p className="hint">{saved.fields?.date ? "Each time a document is stamped, the current date" + (saved.fields.name ? " and the name of the person who stamps are" : " is") + " written on the stamp, exactly in the places that were found on your picture. The stamp history below records who stamped what." : "Today's date is added automatically each time a document is stamped, with the clinic name underneath. Upload a new picture to have the date and name written on the stamp itself."}</p>}
              {result && <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving…" : saved.has_stamp ? "Replace the clinic stamp" : "Save as the clinic stamp"}</button>}
              {saved.has_stamp && !result && <button className="btn danger" onClick={remove}><Trash2 size={16} />Remove stamp</button>}
            </>
          ) : <Empty text="Upload a photo to see the digital stamp." />}
        </div>
      </div>
      <h3 className="section">Stamp history</h3>
      <div className="panel">
        {log.length === 0 ? <Empty text="No documents have been stamped yet." /> : (
          <div className="scroll"><table className="table"><thead><tr><th>When</th><th>Document</th><th>Stamped by</th></tr></thead>
            <tbody>{log.map((u) => <tr key={u.id}><td className="sub">{fmtStamp(u.stamped_at)}</td><td><b>{u.doc_ref}</b> <Pill tone="gray">{label(u.doc_type)}</Pill></td><td>{u.user_name}<div className="sub">{u.role_label}</div></td></tr>)}</tbody></table></div>
        )}
      </div>
    </>
  );
}
