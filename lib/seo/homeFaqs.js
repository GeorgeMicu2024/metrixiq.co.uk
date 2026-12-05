import { PLAN_CATALOG, TRIAL_DAYS, formatPlanPrice } from "../config/plans";
import { MONEY_BACK_DAYS } from "../config/marketing";

const paidPrices = PLAN_CATALOG.filter((plan) => plan.monthlyPence > 0).map((plan) => `${plan.name} ${formatPlanPrice(plan, "month")}`);
const priceList = paidPrices.length > 1 ? `${paidPrices.slice(0, -1).join(", ")} or ${paidPrices.at(-1)}` : paidPrices.join("");

// Homepage questions. The visible FAQ (components/Landing.jsx) and the
// FAQPage structured data (app/page.jsx) both use this list, so they always match.
export const HOME_FAQS = Object.freeze([
  ["Is MetrixIQ built for Amazon DSPs?", "Yes. MetrixIQ is built around the weekly reports UK Amazon Delivery Service Partners (DSPs) already download: the DSP scorecard, Customer Delivery Feedback (CDF), POD, DCR, eMentor and other quality reports. Import them and see each driver's scores, who needs coaching and how each station is trending. MetrixIQ is independent and is not affiliated with or endorsed by Amazon."],
  ["How much does MetrixIQ cost?", `The Free plan costs £0. Paid plans are ${priceList} a month, including VAT, for your whole company with unlimited stations and drivers. Every new account gets ${TRIAL_DAYS} days of full access free, with no card needed.`],
  ["Which reports can I import?", "The weekly DSP scorecard, Customer Delivery Feedback (CDF), POD, DCR, eMentor and other quality reports, as Excel, CSV or PDF files. Our step-by-step guides show where to download each one."],
  ["Where is my data stored?", "In the United Kingdom. The database and application servers are in London. Each company's data is kept separate, and only the people you invite can see it."],
  ["Can I cancel anytime?", `Yes. Upgrade, downgrade or cancel whenever you like. If a paid plan is not right for you, ask within ${MONEY_BACK_DAYS} days of your first payment and we refund it in full.`],
  ["Can MetrixIQ work across multiple sites?", "Yes. MetrixIQ is built around site-aware data and role-based access, so teams can review individual sites while keeping fleet-level visibility where permissions allow."],
  ["What is MetrixIQ?", "MetrixIQ is fleet and driver performance software for delivery operations. It brings operational reports, driver scorecards, compliance metrics, coaching workflows and management reporting into one workspace."],
  ["Who is MetrixIQ designed for?", "Delivery operators, fleet managers, site managers and operations teams that need a clearer way to monitor driver and site performance."],
  ["Does MetrixIQ replace source systems?", "No. MetrixIQ is an intelligence and management layer that helps teams organise, reconcile and interpret operational evidence while keeping source reports in context."],
]);
