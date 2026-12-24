import { useEffect, useMemo, useState } from "react";
import api, { errMsg } from "../../api";
import LabOrderModal from "../../components/lab/LabOrderModal";
import { StagePill } from "../../components/lab/LabResultView";
import { Empty, Notice, PageHead, Pill, Spinner, fmtStamp } from "../../components/ui";

// The doctor's lab queue shows only what the laboratory has finished and released: the results that are ready to read. Work still in progress at the lab is not shown.
export default function LabResultsReady() {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState("");
  const load = () => api.get("/labwork/orders").then((r) => setRows(r.data.filter((o) => o.stage === "released"))).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  const shown = useMemo(() => (rows || []).filter((r) => `${r.patient_name} ${r.patient_no} ${r.test_name} ${r.case_no || ""}`.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  if (err) return <Notice tone="error">{err}</Notice>;
  if (!rows) return <Spinner />;
  return (
    <>
      <PageHead title="Lab queues" sub="Results the laboratory has released to you. Open one to read the full report." />
      <div className="toolbar"><input className="input search" placeholder="Search patient, test or case" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="panel">{shown.length === 0 ? <Empty text="No results are ready yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>Released</th><th>Patient</th><th>Test</th><th>Status</th><th /></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} className="click" onClick={() => setOpen(r.id)}>
              <td className="sub">{fmtStamp(r.released_at || r.created_at)}</td>
              <td><b>{r.patient_name}</b><div className="sub">{r.patient_no}{r.case_no ? ` · case ${r.case_no}` : ""}</div></td>
              <td><b>{r.test_name}</b> {r.critical && <Pill tone="coral">Critical</Pill>}</td>
              <td><StagePill stage={r.stage} /></td>
              <td className="row-actions"><button className="btn primary sm" onClick={(e) => { e.stopPropagation(); setOpen(r.id); }}>Read result</button></td></tr>))}</tbody></table></div>)}</div>
      {open && <LabOrderModal id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
