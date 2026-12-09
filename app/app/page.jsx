import DashboardClient from "../../components/DashboardClient";
import MfaGate from "../../components/account/MfaGate";

export default function AppPage() { return <MfaGate><DashboardClient /></MfaGate>; }
