import { Pill } from "../ui";

export const FLAG_TONE = { normal: "green", low: "amber", high: "amber", critical: "coral" };
export const STAGE_LABEL = { requested: "New request", accepted: "Accepted", collected: "Specimen collected", received: "Specimen received", rejected: "Specimen rejected", processing: "Testing", resulted: "Result entered", verified: "Verified", released: "Released" };
export const STAGE_TONE = { requested: "gray", accepted: "blue", collected: "blue", received: "blue", rejected: "coral", processing: "amber", resulted: "amber", verified: "green", released: "green" };
export const StagePill = ({ stage }) => <Pill tone={STAGE_TONE[stage] || "gray"}>{STAGE_LABEL[stage] || stage}</Pill>;

// The measured values of a test: each with its unit, reference interval and a low / high / critical flag.
export default function LabResultView({ lines = [], findings }) {
  const cur = lines.filter((l) => !l.superseded);
  const note = findings ?? cur.find((l) => l.findings)?.findings;
  if (!cur.length) return <p className="sub">No result entered yet.</p>;
  return (
    <>
      <div className="scroll"><table className="table"><thead><tr><th>Test</th><th>Result</th><th>Unit</th><th>Reference</th><th>Flag</th></tr></thead>
        <tbody>{cur.map((l) => (
          <tr key={l.id ?? l.parameter}><td><b>{l.parameter}</b></td><td><b style={{ color: l.flag === "critical" ? "var(--coral)" : undefined }}>{l.value}</b></td><td>{l.unit || "-"}</td><td>{l.reference_range || "-"}</td>
            <td>{l.flag ? <Pill tone={FLAG_TONE[l.flag]}>{l.flag[0].toUpperCase() + l.flag.slice(1)}</Pill> : "-"}</td></tr>))}</tbody></table></div>
      {note && <p style={{ whiteSpace: "pre-wrap" }}><b>Findings: </b>{note}</p>}
    </>
  );
}
