export const PLAN_CATALOG = Object.freeze([
  {
    key: "free",
    name: "Free",
    monthlyPence: 0,
    annualPence: 0,
    description: "Core fleet visibility for small teams",
    features: ["Dashboard", "Drivers", "Core performance"],
  },
  {
    key: "pro",
    name: "Starter",
    monthlyPence: 7900,
    annualPence: 59000,
    description: "Weekly operational scorecards and quality tools",
    features: ["Scorecards", "IADC / Mentor / CDF", "Coaching & reports"],
  },
  {
    key: "business",
    name: "Professional",
    monthlyPence: 14900,
    annualPence: 129900,
    description: "Advanced fleet intelligence for growing operations",
    features: ["Everything in Starter", "Operational Intelligence", "Team Management"],
  },
  {
    key: "full",
    name: "Business",
    monthlyPence: 29900,
    annualPence: 279900,
    description: "Every MetrixIQ feature for multi-company operators",
    features: ["Everything in Professional", "Multi-company portfolio & benchmarking", "Enterprise settings & developer access"],
  },
]);

export function getPlanDefinition(key) {
  return PLAN_CATALOG.find((plan) => plan.key === key) || PLAN_CATALOG[0];
}

export function formatPlanPrice(plan, cycle = "month") {
  const pence = cycle === "year" ? plan.annualPence : plan.monthlyPence;
  if (!pence) return "£0";

  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(pence / 100);
}

// What each plan includes, for the pricing page. Keep in step with
// NAV_MIN_PLAN in lib/permissions/navigation.js (tests check this).
// minPlan is the cheapest plan that includes the row; navIds are the app pages behind it.
export const PLAN_INCLUDES = Object.freeze([
  { label: "Drivers and stations", detail: "Unlimited on every plan", minPlan: "free", navIds: [] },
  { label: "Dashboard and driver list", minPlan: "free", navIds: ["dashboard", "drivers", "driver-master"] },
  { label: "Import Center: DSP scorecard, CDF, POD, eMentor and other weekly reports", minPlan: "pro", navIds: ["imports", "data-quality"] },
  { label: "Site and driver scorecards, with PDF and WhatsApp images", minPlan: "pro", navIds: ["site-scorecards", "driver-scorecards"] },
  { label: "Quality pages: IADC, POD, DCR, CDF, Customer Compliance, eMentor, LoR, NDNR, Concessions and heatmap", minPlan: "pro", navIds: ["iadc", "pod", "dcr", "cdf", "cc", "mentor", "check-lor", "ndnr", "concessions", "concession-heatmap"] },
  { label: "Driver coaching, notifications and report builder", minPlan: "pro", navIds: ["coaching", "notifications", "reports"] },
  { label: "Team access: invite managers with their own roles", minPlan: "business", navIds: ["team"] },
  { label: "Evidence and incidents, automations, management views and what-if simulator", minPlan: "business", navIds: ["evidence", "automation", "management-views", "simulator"] },
  { label: "Integrations and audit history", minPlan: "business", navIds: ["integrations", "audit"] },
  { label: "Multi-company portfolio, enterprise settings and developer API", minPlan: "full", navIds: ["portfolio", "enterprise-settings", "developer-platform"] },
]);

const PLAN_RANK = { free: 0, pro: 1, business: 2, full: 3 };

export function planIncludes(planKey, row) {
  return (PLAN_RANK[planKey] ?? 0) >= (PLAN_RANK[row?.minPlan] ?? 99);
}
