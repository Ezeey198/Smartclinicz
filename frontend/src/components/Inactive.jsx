import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import GateBar from "./GateBar";

export default function Inactive() {
  const { logout } = useAuth();
  const nav = useNavigate();
  return (
    <div className="link-page"><GateBar /><div className="link-card">
      <h2>This clinic or pharmacy is inactive</h2>
      <p>The subscription has ended. The admin needs to renew it before staff can use the system again.</p>
      <button className="btn primary" onClick={() => { logout(); nav("/"); }}>Sign out</button>
    </div></div>
  );
}
