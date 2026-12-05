import "../globals.css";
import "../scorecard.css";
import "../mentor.css";
import "../governance-v2.css";
import "../manager-intelligence-v3.css";
import "../operations-intelligence-v4.css";
import "../intelligence-reporting-v5.css";
import "../platform-mobile-v6.css";
import "../enterprise-portfolio-v7.css";
import "../automation-workflows-v8.css";
import "../integration-delivery-v9.css";
import "../account-settings.css";
import "../analyst-v3.css";
import "../heatmap.css";
import "../operations-ui-v21.css";
import ClientErrorListener from "../../components/ClientErrorListener";

export const metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function PrivateRouteLayout({ children }) {
  return <>{children}<ClientErrorListener /></>;
}
