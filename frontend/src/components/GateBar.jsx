import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import ClinicBrand from "./ClinicBrand";

// The top bar of the full-screen pages a signed-in person can land on (set the location, inactive subscription): the clinic's badge and name on the left, Log out on the right.
export default function GateBar() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (
    <div className="gate-bar no-print">
      {user?.clinic ? <ClinicBrand clinic={user.clinic} size={36} dark /> : <div className="brand dark">ClinicPro</div>}
      <button type="button" className="logout-btn" onClick={() => { logout(); nav("/"); }}><LogOut size={16} /><span>Log out</span></button>
    </div>
  );
}
