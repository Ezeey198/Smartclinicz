import { useNavigate } from "react-router-dom";
import { Wallet as WalletIcon, BadgeCheck } from "lucide-react";
import { useAuth } from "../auth";
import GateBar from "./GateBar";
import TabbedPage from "./TabbedPage";
import Subscription from "../roles/admin/Subscription";
import WalletPage from "./WalletPage";

// What the clinic admin sees when the subscription has ended: the renewal page and the wallet, and nothing else. Because nothing else is on this screen,
// nothing else is asked of the server (it would refuse), so the page cannot flicker, reload or loop while the payment is made.
export default function ExpiredGate() {
  const { user } = useAuth();
  const noun = user.clinic?.clinic_class === "P" ? "pharmacy" : "clinic";
  return (
    <div className="gate-page">
      <GateBar />
      <main className="main gate-main" data-tone="navy">
        <div className="sub-banner warn" role="alert"><span><b>The {noun} is inactive:</b> the subscription has ended. Staff cannot sign in until you renew. Pay below; it switches on at once.</span></div>
        <TabbedPage tabs={[{ key: "renew", label: "Renew subscription", element: <Subscription gate /> }, { key: "wallet", label: "Wallet", element: <WalletPage /> }]} />
      </main>
    </div>
  );
}
