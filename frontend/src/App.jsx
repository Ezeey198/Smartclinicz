import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import Shell from "./components/Shell";
import { Spinner } from "./components/ui";
import ServerBanner from "./components/ServerBanner";
import LocationGate from "./components/LocationGate";
import Login from "./pages/Login";
import About from "./pages/public/About";
import ClinicPage from "./pages/public/ClinicPage";
import Directory from "./pages/public/Directory";
import Home from "./pages/public/Home";
import PublicLayout from "./pages/public/PublicLayout";
import { Activate, ApproveClinic } from "./pages/Links";
import PatientActivate from "./pages/patient/PatientActivate";
import PatientHome from "./pages/patient/PatientHome";
import PatientLogin from "./pages/patient/PatientLogin";

function Guard({ superadmin }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={superadmin ? "/superadmin" : "/login"} replace />;
  if (!!superadmin !== !!user.is_superadmin) return <Navigate to={user.is_superadmin ? "/super" : "/app"} replace />;
  // After the clinic is approved, its admin must first detect the exact location with "Use my location" before using the system.
  if (user.clinic && (user.roles || [user.role]).includes("admin") && user.clinic.status === "active" && user.clinic.location_set === false) return <LocationGate />;
  return <Shell />;
}

export default function App() {
  return (
    <>
    <ServerBanner />
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/clinics" element={<Directory />} />
        <Route path="/clinics/:code" element={<ClinicPage />} />
      </Route>
      <Route path="/login" element={<Login />} />
      <Route path="/superadmin" element={<Login superadmin />} />
      <Route path="/activate" element={<Activate />} />
      <Route path="/patient" element={<PatientLogin />} />
      <Route path="/patient/activate" element={<PatientActivate />} />
      <Route path="/patient/home" element={<PatientHome />} />
      <Route path="/approve-clinic" element={<ApproveClinic />} />
      <Route path="/super/*" element={<Guard superadmin />} />
      <Route path="/app/*" element={<Guard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
