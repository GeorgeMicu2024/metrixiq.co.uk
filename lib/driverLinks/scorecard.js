import { rootCauseForRow, recoveryPlan } from "../intelligence/rootCause.js";
import { applyMetricOverrides } from "../data/governanceV2.js";

// Builds the small, driver-facing view of a scorecard: latest week, total
// score, each metric with its points, what to work on next and a short trend.
// Pure, so the public page and the tests share it.

const METRICS = [
  ["fico", "Safe driving (FICO)", "score"],
  ["dcr", "Delivery completion (DCR)", "percent"],
  ["dsc_dpmo", "Delivery success (DSC DPMO)", "dpmo"],
  ["pod", "Photo on delivery (POD)", "percent"],
  ["cc", "Contact compliance (CC)", "percent"],
  ["cdf_dpmo", "Customer feedback (CDF DPMO)", "dpmo"],
  ["ce_dpmo", "Customer escalations (CE)", "count"],
  ["lor", "Lost on road (LoR)", "count"],
  ["psb", "Pick-up success (PSB)", "count"],
];

const num = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
const metricValue = (row, key) => (key === "fico" ? row?.mentor_score ?? row?.ementor ?? row?.fico : row?.[key]);

export function formatDriverMetric(value, kind) {
  const n = num(value);
  if (n == null) return "—";
  if (kind === "percent") return (n > 1 ? n : n * 100).toFixed(2) + "%";
  if (kind === "count") return Number.isInteger(n) ? String(n) : n.toFixed(2);
  return String(Math.round(n));
}

function filled(row) {
  return ["performance", "dcr", "pod", "iadc", "cc", "mentor_score", "psb", "reattempts", "concessions", "lor", "dsc_dpmo", "cdf_dpmo", "ce_dpmo"]
    .filter((key) => num(row?.[key]) != null).length;
}

// One row per week, the same way the driver_scorecards view picks a row:
// weekly rows only, the driver's own site first, then the most complete row.
export function weeklyRowsForDriver(driver, rows = []) {
  const site = String(driver?.site || "").trim().toUpperCase();
  const byPeriod = new Map();
  for (const row of rows || []) {
    if (String(row?.raw_data?.metric_granularity || "weekly") === "daily") continue;
    const rowSite = String(row?.site || "").trim().toUpperCase();
    if (site && rowSite && rowSite !== site) continue;
    const key = String(row.period_end || row.week_label || row.period_start || "");
    if (!key) continue;
    const current = byPeriod.get(key);
    const better = !current
      || (rowSite === site && String(current.site || "").trim().toUpperCase() !== site)
      || filled(row) > filled(current)
      || (filled(row) === filled(current) && String(row.created_at || "") > String(current.created_at || ""));
    if (better) byPeriod.set(key, row);
  }
  return [...byPeriod.values()].sort((a, b) =>
    String(a.period_end || a.period_start || a.week_label || "").localeCompare(String(b.period_end || b.period_start || b.week_label || "")));
}

export function buildDriverLinkScorecard(driver, metricRows = [], overrides = []) {
  const weeks = weeklyRowsForDriver(driver, applyMetricOverrides(metricRows, overrides));
  const latest = weeks.at(-1) || null;
  if (!latest) return { latest: null, weekLabel: null, score: null, tier: "Unrated", metrics: [], focus: [], trend: [] };

  const result = rootCauseForRow(latest);
  const metrics = METRICS.map(([key, label, kind]) => {
    const component = result.components.find((item) => item.key === key);
    const value = metricValue(latest, key);
    const points = component?.points ?? 0;
    const maxPoints = component?.maxPoints ?? 0;
    const missing = num(value) == null;
    return {
      key,
      label,
      value: formatDriverMetric(value, kind),
      points,
      maxPoints,
      status: missing ? "missing" : points >= maxPoints ? "good" : points === 0 ? "bad" : "warn",
    };
  });

  const focus = recoveryPlan(latest, 3)
    .filter((item) => !item.missing)
    .map((item) => ({ metric: item.metric, action: item.action, gain: item.recoverableNext }));

  const trend = weeks.slice(-6).map((row) => {
    const scored = rootCauseForRow(row);
    return { weekLabel: row.week_label || row.period_end || "", score: scored.score, tier: scored.tier };
  });

  return {
    latest,
    weekLabel: latest.week_label || latest.period_end || null,
    periodEnd: latest.period_end || null,
    score: result.score,
    tier: result.tier,
    metrics,
    focus,
    trend,
  };
}
