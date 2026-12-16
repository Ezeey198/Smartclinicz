import { useMemo, useState } from "react";
import { Copy, Download, Printer } from "lucide-react";
import { useAuth } from "../../auth";
import ClinicBrand from "../../components/ClinicBrand";
import { Input, Notice, PageHead } from "../../components/ui";
import { qrMatrix, qrSvg } from "../../lib/qr";

const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

// A QR code that opens the website's homepage (or the clinic's own page), ready to print and put up. It is made here in the browser, so it works offline and needs no outside service.
export default function QrPage() {
  const { user } = useAuth();
  const clinic = user.clinic;
  const origin = window.location.origin;
  const [target, setTarget] = useState("home");
  const [custom, setCustom] = useState(`${origin}/`);
  const [msg, setMsg] = useState(null);
  const url = target === "home" ? `${origin}/` : target === "clinic" ? `${origin}/clinics/${clinic.code}` : custom.trim();
  const valid = /^https?:\/\/\S+$/i.test(url) && url.length <= 200;
  const svg = useMemo(() => { try { return valid ? qrSvg(url, { size: 600 }) : null; } catch { return null; } }, [url, valid]);

  const png = () => {
    const m = qrMatrix(url), n = m.length + 8, px = Math.floor(1400 / n) * n, k = px / n, c = document.createElement("canvas");
    c.width = c.height = px;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, px, px); g.fillStyle = "#000";
    m.forEach((row, y) => row.forEach((d, x) => { if (d) g.fillRect((x + 4) * k, (y + 4) * k, k, k); }));
    c.toBlob((b) => save(b, "qr-code.png"), "image/png");
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setMsg({ tone: "success", text: "Address copied." }); } catch { setMsg({ tone: "error", text: "Could not copy. Select the address and copy it." }); } };

  return (
    <>
      <PageHead title="QR code" sub="Anyone who scans this code with their phone camera opens the website. Print it and put it on the door, the counter, receipts or posters." />
      <div className="qr-layout">
        <div className="panel pad no-print">
          <h3 style={{ marginTop: 0 }}>What should it open?</h3>
          <label className="check"><input type="radio" name="qr" checked={target === "home"} onChange={() => setTarget("home")} /> The homepage</label>
          {clinic && <label className="check"><input type="radio" name="qr" checked={target === "clinic"} onChange={() => setTarget("clinic")} /> Our own page ({clinic.name})</label>}
          <label className="check"><input type="radio" name="qr" checked={target === "custom"} onChange={() => setTarget("custom")} /> Another address</label>
          {target === "custom" && <Input label="Web address" value={custom} onChange={(e) => setCustom(e.target.value)} hint="Start with https://" />}
          {!valid && <Notice tone="error">Enter a full web address that starts with http:// or https:// (up to 200 characters).</Notice>}
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <button className="btn primary" disabled={!svg} onClick={() => window.print()}><Printer size={16} />Print</button>
            <button className="btn ghost" disabled={!svg} onClick={png}><Download size={16} />Download PNG</button>
            <button className="btn ghost" disabled={!svg} onClick={() => save(new Blob([svg], { type: "image/svg+xml" }), "qr-code.svg")}><Download size={16} />Download SVG</button>
            <button className="btn ghost" onClick={copy}><Copy size={16} />Copy address</button>
          </div>
          <p className="hint">The code opens <b>{url}</b>. Test it with your phone before you print many copies. The SVG file stays sharp at any size, so use it for large posters.</p>
        </div>

        <div className="qr-sheet print-area">
          {clinic ? <ClinicBrand clinic={clinic} size={56} dark /> : <div className="brand dark">ClinicPro</div>}
          <h2>Scan to visit us</h2>
          {svg ? <div className="qr-art" role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="qr-art qr-empty">Enter a valid address</div>}
          <p className="qr-url">{url.replace(/^https?:\/\//i, "")}</p>
          <p className="qr-help">Open your phone's camera and point it at the code.</p>
        </div>
      </div>
    </>
  );
}
