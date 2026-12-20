import { useEffect, useState } from "react";
import { Pencil, Plus, Power, Send, Trash2, Unlock } from "lucide-react";
import api, { errMsg } from "../../api";
import { useAuth } from "../../auth";
import { Empty, Notice, PageHead, Pill, Spinner } from "../../components/ui";
import StaffForm from "./StaffForm";
import RoleSettings from "./RoleSettings";
import { Link } from "react-router-dom";

const STATE = { active: ["green", "Active"], pending: ["amber", "Awaiting activation"], inactive: ["gray", "Deactivated"], locked: ["coral", "Locked"] };

export default function Staff() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [roles, setRoles] = useState([]);
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => api.get("/clinic/users").then((r) => setRows(r.data));
  const loadRoles = () => api.get("/clinic/roles").then((r) => setRoles(r.data));
  useEffect(() => { load(); loadRoles(); }, []);
  // After an email-sending action, say plainly if the email did not go out and show the link to share by hand.
  const withMail = (ok, m) => (m && !m.sent
    ? { tone: "error", text: `${ok} But the email to ${m.to} was not sent (${m.error || "email sending is not set up"}). Give them this link:`, link: m.link }
    : { tone: "success", text: m ? `${ok} An email was sent to ${m.to}.` : ok });
  const act = async (fn, ok) => { try { const r = await fn(); setMsg(withMail(ok, r?.data?.email)); load(); } catch (e) { setMsg({ tone: "error", text: errMsg(e) }); } };
  if (!rows) return <Spinner />;
  const cls = user.clinic.clinic_class;

  return (
    <>
      <PageHead title="Staff" sub="Create accounts for your team and choose their roles."><div className="row" style={{ gap: 8, flexWrap: "wrap" }}>{user.modules?.hr && <Link className="btn ghost" to="/app/leave">Leave requests</Link>}{user.modules?.payroll && <Link className="btn ghost" to="/app/payroll">Salaries</Link>}<button className="btn primary" onClick={() => setEdit({})}><Plus size={16} />Add staff member</button></div></PageHead>
      <Notice>{cls === "P" ? "Pharmacy" : "Clinic"}: {roles.length} roles available. A person can hold more than one role and gets the combined sidebar. A person who types a wrong password three times is locked: you are alerted and can email them a link to set a new password.</Notice>
      <RoleSettings onChanged={loadRoles} />
      {msg && <Notice tone={msg.tone}>{msg.text}{msg.link && <> <a href={msg.link}>{msg.link}</a></>}</Notice>}
      <div className="panel">
        {rows.length === 0 ? <Empty text="No staff yet." /> : (
          <div className="scroll"><table className="table"><thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Status</th><th /></tr></thead>
            <tbody>{rows.map((u) => {
              const me = u.id === user.id;
              return (
                <tr key={u.id}>
                  <td><b>{u.full_name}{me && " (you)"}</b><div className="sub">{u.email}</div></td><td>{u.role_label}</td><td>{u.phone}</td>
                  <td><Pill tone={STATE[u.state][0]}>{STATE[u.state][1]}</Pill>{u.state === "locked" && <div className="sub">Locked after {u.failed_logins} wrong passwords</div>}</td>
                  <td className="row-actions">
                    <button className="icon-btn" title="Edit" onClick={() => setEdit(u)}><Pencil size={16} /></button>
                    {u.state === "locked" && <button className="icon-btn" title="Unlock this account" onClick={() => act(() => api.post(`/clinic/users/${u.id}/unlock`), "Account unlocked.")}><Unlock size={16} /></button>}
                    <button className="icon-btn" title={u.state === "pending" ? "Resend activation link" : "Email a link to set a new password"} onClick={() => act(() => api.post(`/clinic/users/${u.id}/resend`), "Link sent.")}><Send size={16} /></button>
                    {!me && <button className="icon-btn" title={u.state === "active" ? "Deactivate" : "Reactivate"} onClick={() => act(() => api.post(`/clinic/users/${u.id}/toggle`), u.state === "active" ? "Account deactivated." : "Account reactivated.")}><Power size={16} /></button>}
                    {!me && <button className="icon-btn danger" title="Delete" onClick={() => window.confirm(`Delete ${u.full_name}?`) && act(() => api.delete(`/clinic/users/${u.id}`), "Account deleted.")}><Trash2 size={16} /></button>}
                  </td>
                </tr>);
            })}</tbody></table></div>
        )}
      </div>
      {edit && <StaffForm u={edit} me={edit.id === user.id} roles={roles} onClose={() => setEdit(null)}
        onDone={(t, m) => { setEdit(null); setMsg(withMail(t, m)); load(); }} />}
    </>
  );
}

