import { useEffect, useState } from "react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { Empty, Notice, PageHead, Pill, Spinner, fmtStamp, label } from "../../components/ui";
import { ExportBar, PrintHeader } from "../../components/exportTools";

// Accountability: every staff member reads what they did and when. The accountant also sees every financial activity in the clinic.
export default function MyActivity() {
  const { user } = useAuth();
  const finance = user.roles?.includes("accountant");
  const [scope, setScope] = useState("mine");
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { setRows(null); api.get("/ops/my-activity", { params: { scope } }).then((r) => setRows(r.data)).catch((e) => setErr(errMsg(e))); }, [scope]);
  const title = scope === "financial" ? "Financial activities" : "My activity";
  return (
    <>
      <PageHead title={title} sub={scope === "financial" ? "Every billing, payment, expense, payroll, bank and supplier action in the clinic." : "Everything you recorded, with the date and time."}>
        {rows && <ExportBar name="activity" getCsv={() => ({ header: ["When", "Who", "Module", "Action", "What"], rows: rows.map((a) => [a.created_at, a.user_name, a.module, a.action, a.summary]) })} />}
      </PageHead>
      <PrintHeader title={title} />
      {finance && <div className="tabs-line no-print"><button className={scope === "mine" ? "on" : ""} onClick={() => setScope("mine")}>My activities</button><button className={scope === "financial" ? "on" : ""} onClick={() => setScope("financial")}>All financial activities</button></div>}
      {err && <Notice tone="error">{err}</Notice>}
      <div className="panel">{!rows ? <Spinner /> : rows.length === 0 ? <Empty text="Nothing recorded yet." /> : (
        <div className="scroll"><table className="table"><thead><tr><th>When</th>{scope === "financial" && <th>Who</th>}<th>Area</th><th>Action</th><th>What happened</th></tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id}><td>{fmtStamp(a.created_at)}</td>{scope === "financial" && <td>{a.user_name}</td>}<td>{label(a.module)}</td><td><Pill tone="gray">{a.action}</Pill></td><td>{a.summary}</td></tr>)}</tbody></table></div>)}</div>
    </>
  );
}
