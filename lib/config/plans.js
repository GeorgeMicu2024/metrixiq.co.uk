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
    annualPence: 79000,
    description: "Weekly operational scorecards and quality tools",
    features: ["Scorecards", "IADC / Mentor / CDF", "Coaching & reports"],
  },
  {
    key: "business",
    name: "Professional",
    monthlyPence: 14900,
    annualPence: 149000,
    description: "Advanced fleet intelligence for growing operations",
    features: ["Everything in Starter", "Operational Intelligence", "Team Management"],
  },
  {
    key: "full",
    name: "Business",
    monthlyPence: 29900,
    annualPence: 299000,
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
