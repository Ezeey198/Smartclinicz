import TabbedPage from "../../components/TabbedPage";
import Patients from "./Patients";
import ReceptionDesk from "./ReceptionDesk";
import Calendar from "./Calendar";
import { Appointments, CheckIn, Directory, Queue } from "./records";

export const RegistrationAndVisits = () => <TabbedPage tabs={[{ key: "registration", label: "Patient registration", element: <Patients /> }, { key: "visits", label: "Visit management", element: <ReceptionDesk />, module: "cases" },
  { key: "directory", label: "Patient directory", element: <Directory /> }]} />;
export const AppointmentsAndCalendar = () => <TabbedPage tabs={[{ key: "appointments", label: "Appointments", element: <Appointments /> }, { key: "calendar", label: "Appointment calendar", element: <Calendar /> }]} />;
export const CheckInAndQueue = () => <TabbedPage tabs={[{ key: "checkin", label: "Patient check-in", element: <CheckIn /> }, { key: "queue", label: "Queue management", element: <Queue />, module: "queue" }]} />;
