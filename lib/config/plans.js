// Length of the free full-access trial for a new workspace. The database
// function start_workspace_trial uses the same number (see
// supabase/migrations/20261205170000_trial_30_days_and_team_seats.sql).
export const TRIAL_DAYS = 30;

// People a Starter workspace can add besides the owner (members + pending
// invites). Free adds none; Professional and Business are unlimited. The
// database enforces the same limit (private.team_seat_limit).
export const STARTER_TEAM_SEATS = 2;

export const PLAN_CATALOG = Object.freeze([
  {
    key: "free",
    name: "Free",
    monthlyPence: 0,
    annualPence: 0,
    description: "Weekly scorecard and driver PDFs, free forever",
    features: ["Upload the weekly DSP scorecard", "Driver and site scorecards (PDF)", "Dashboard and drivers"],
  },
  {
    key: "pro",
    name: "Starter",
    monthlyPence: 7900,
    annualPence: 59000,
    description: "Weekly operational scorecards and quality tools",
    features: ["All weekly reports: CDF, POD, eMentor and more", "Driver coaching & reports", `Invite ${STARTER_TEAM_SEATS} team members`],
  },
  {
    key: "business",
    name: "Professional",
    monthlyPence: 14900,
    annualPence: 129900,
    description: "Advanced fleet intelligence for growing operations",
    features: ["Everything in Starter", "Operational Intelligence", "Unlimited team members"],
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
  { label: "Drivers and stations", detail: "Unlimited", minPlan: "free", navIds: [] },
  { label: "Dashboard and driver list", minPlan: "free", navIds: ["dashboard", "drivers", "driver-master"] },
  { label: "Upload the weekly DSP scorecard, with site and driver scorecards as PDF and WhatsApp images", minPlan: "free", navIds: ["imports", "site-scorecards", "driver-scorecards"] },
  { label: "All other weekly reports: CDF, POD, eMentor, DCR and more, with import checks", minPlan: "pro", navIds: ["data-quality"] },
  { label: "Quality pages: IADC, POD, DCR, CDF, Customer Compliance, eMentor, LoR, NDNR, Concessions and heatmap", minPlan: "pro", navIds: ["iadc", "pod", "dcr", "cdf", "cc", "mentor", "check-lor", "ndnr", "concessions", "concession-heatmap"] },
  { label: "Driver coaching, notifications and report builder", minPlan: "pro", navIds: ["coaching", "notifications", "reports"] },
  { label: "Team access: invite managers with their own roles", minPlan: "pro", navIds: ["team"], detailByPlan: { pro: `${STARTER_TEAM_SEATS} people`, business: "Unlimited", full: "Unlimited" } },
  { label: "Evidence and incidents, automations, management views and what-if simulator", minPlan: "business", navIds: ["evidence", "automation", "management-views", "simulator"] },
  { label: "Integrations and audit history", minPlan: "business", navIds: ["integrations", "audit"] },
  { label: "Multi-company portfolio, enterprise settings and developer API", minPlan: "full", navIds: ["portfolio", "enterprise-settings", "developer-platform"] },
]);

const PLAN_RANK = { free: 0, pro: 1, business: 2, full: 3 };

export function planIncludes(planKey, row) {
  return (PLAN_RANK[planKey] ?? 0) >= (PLAN_RANK[row?.minPlan] ?? 99);
}

// The text shown in the "what each plan includes" table for one plan and row.
export function planIncludesLabel(planKey, row) {
  if (!planIncludes(planKey, row)) return "—";
  return row?.detailByPlan?.[planKey] || row?.detail || "✓";
}

// How many people (besides the owner) a workspace on this plan can add.
// null means no limit.
export function teamSeatLimit(effectivePlan) {
  if (effectivePlan === "business" || effectivePlan === "full") return null;
  if (effectivePlan === "pro") return STARTER_TEAM_SEATS;
  return 0;
}

// On the Free plan the Import Center takes the weekly DSP scorecard only.
// Returns the names of recognised files in an analysis that are other reports.
export function nonScorecardFiles(analysis) {
  return (analysis?.fileResults || [])
    .filter((file) => file?.recognized)
    .filter((file) => String(file.reportType || "").split(",").map((t) => t.trim()).some((t) => t && !/^scorecard/.test(t)))
    .map((file) => file.name);
}

export function freeImportMessage(names) {
  return "The Free plan imports the weekly DSP scorecard only. Remove " + names.join(", ") +
    " or upgrade to Starter to import CDF, POD, eMentor and the other weekly reports.";
}
