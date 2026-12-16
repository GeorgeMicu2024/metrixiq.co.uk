import { rootCauseForRow } from "../intelligence/rootCause.js";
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
  ["psb", "Pickup success behaviours (PSB)", "count"],
];

const num = (value) => (value == null || String(value).trim() === "" || !Number.isFinite(Number(value)) ? null : Number(value));
const metricValue = (row, key) => (key === "fico" ? row?.mentor_score ?? row?.ementor ?? row?.fico : row?.[key]);

// CE is the scorecard's reported, possibly weighted value; it is not an
// independently verified count of individual escalation incidents.
function escalationValue(row) {
  const direct = row?.ce_dpmo;
  const value = num(direct == null || String(direct).trim() === "" ? row?.raw_data?.ce_dpmo : direct);
  return value != null && value >= 0 ? value : null;
}

export function formatDriverMetric(value, kind) {
  const n = num(value);
  if (n == null) return "—";
  if (kind === "percent") return (n > 1 ? n : n * 100).toFixed(2) + "%";
  if (kind === "count") return Number.isInteger(n) ? String(n) : n.toFixed(2);
  if (kind === "dpmo") return Math.round(n).toLocaleString("en-GB");
  return String(Math.round(n));
}

function filled(row) {
  return ["performance", "dcr", "pod", "iadc", "cc", "mentor_score", "psb", "reattempts", "concessions", "lor", "dsc_dpmo", "cdf_dpmo", "ce_dpmo"]
    .filter((key) => num(row?.[key]) != null).length;
}

// Parcels the driver delivered in this row's scorecard; -1 when unknown.
const deliveredIn = (row) => num(row?.delivered) ?? -1;

// A real weekly scorecard row (the same test Driver Scorecards uses): it has
// Amazon's score, or parcels plus at least five metrics. A stub row (one
// parcel and no metrics, for example from a rescue at another station) never
// replaces it.
const SCORE_KEYS = ["mentor_score", "ementor", "fico", "dcr", "dsc_dpmo", "lor", "pod", "cc", "ce_dpmo", "cdf_dpmo", "psb"];
export function isScorecardRow(row) {
  const metrics = SCORE_KEYS.filter((key) => num(row?.[key]) != null).length;
  return num(row?.scorecard_score ?? row?.raw_data?.scorecard_score) != null || (num(row?.delivered) != null && metrics >= 5);
}

export const normaliseSite = (value) => {
  const site = String(value || "").trim().toUpperCase();
  return /^[A-Z0-9]{3,8}$/.test(site) ? site : "";
};

// One row per week: weekly rows only, the driver's own site first. A driver
// with no home site can have one scorecard row per station in the same week
// (for example 770 parcels at DZM1 and 122 at DLS4). Without a station, a
// real scorecard row comes first, then the row where they delivered the most
// parcels, so a few rescue routes at another station never replace it. Then
// the most complete row, then the newest import. A link made from a station's
// scorecard passes that station, and only its rows count.
export function weeklyRowsForDriver(driver, rows = []) {
  const site = String(driver?.site || "").trim().toUpperCase();
  const siteOf = (row) => String(row?.site || "").trim().toUpperCase();
  const homeRank = (row) => (site && siteOf(row) === site ? 0 : 1);
  const byPeriod = new Map();
  for (const row of rows || []) {
    if (String(row?.raw_data?.metric_granularity || "weekly") === "daily") continue;
    const rowSite = siteOf(row);
    if (site && rowSite && rowSite !== site) continue;
    const key = String(row.period_end || row.week_label || row.period_start || "");
    if (!key) continue;
    const current = byPeriod.get(key);
    let better = !current;
    if (!better) {
      const home = homeRank(current) - homeRank(row);
      const real = Number(isScorecardRow(row)) - Number(isScorecardRow(current));
      const parcels = deliveredIn(row) - deliveredIn(current);
      const complete = filled(row) - filled(current);
      better = home > 0
        || (home === 0 && real > 0)
        || (home === 0 && real === 0 && parcels > 0)
        || (home === 0 && real === 0 && parcels === 0 && complete > 0)
        || (home === 0 && real === 0 && parcels === 0 && complete === 0 && String(row.created_at || "") > String(current.created_at || ""));
    }
    if (better) byPeriod.set(key, row);
  }
  return [...byPeriod.values()].sort((a, b) =>
    String(a.period_end || a.period_start || a.week_label || "").localeCompare(String(b.period_end || b.period_start || b.week_label || "")));
}


// A week counts only when it has at least one scored metric. Partial imports
// (for example a CDF file or a new week that has no scorecard yet) can leave a
// newer row with nothing to score; the link then shows the latest real week.
const hasScoredMetric = (row) => METRICS.some(([key]) => key === "ce_dpmo" ? escalationValue(row) != null : num(metricValue(row, key)) != null);

export const driverWeekKey = (row) => String(row?.period_end || row?.week_label || row?.period_start || "");
const weekName = (row) => row?.week_label || row?.period_end || "";

function escalationWeek(row) {
  return {
    key: driverWeekKey(row), label: weekName(row),
    periodStart: row.period_start || null, periodEnd: row.period_end || null,
    value: escalationValue(row),
  };
}

function buildEscalations(weeks, selected) {
  const history = weeks.slice(-12).reverse().map(escalationWeek);
  const measured = history.filter((week) => week.value != null);
  return {
    selected: selected ? escalationWeek(selected) : null,
    history,
    reportedWeeks: measured.length,
    total: measured.length ? measured.reduce((sum, week) => sum + week.value, 0) : null,
  };
}

// Language-neutral targets; the page wraps them in the reader's language.
const SHORT = { fico: "FICO", dcr: "DCR", dsc_dpmo: "DSC", pod: "POD", cc: "CC", cdf_dpmo: "CDF", ce_dpmo: "CE", lor: "LoR", psb: "PSB" };
const FULL_TARGET = { fico: "FICO ≥ 849", dcr: "DCR ≥ 99.90%", dsc_dpmo: "DSC ≤ 550", pod: "POD ≥ 99.99%", cc: "CC ≥ 99.90%", cdf_dpmo: "CDF ≤ 2,500", ce_dpmo: "CE = 0", lor: "LoR = 0", psb: "PSB = 0" };
const KIND = Object.fromEntries(METRICS.map(([key, , kind]) => [key, kind]));

// What one metric lost and the next band to aim for (null once passed).
function explainMetric(metric, component) {
  const lost = metric.status === "missing" ? 0 : Math.max(0, metric.maxPoints - metric.points);
  const fullTarget = FULL_TARGET[metric.key];
  if (!lost) return { ...metric, lost, next: null, fullTarget };
  const band = component?.nextTarget;
  const value = num(component?.value);
  const target = Number(band?.target);
  const lowerIsBetter = /^Reduce/.test(band?.label || "");
  const passed = !band || !Number.isFinite(target) || (value != null && (lowerIsBetter ? value <= target : value >= target));
  const targetText = `${SHORT[metric.key]} ${lowerIsBetter ? "≤" : "≥"} ${formatDriverMetric(target, KIND[metric.key])}`;
  const next = passed || targetText === fullTarget ? null : { target: targetText, gain: Math.max(0, band.gain || 0) };
  return { ...metric, lost, next, fullTarget };
}

export function buildDriverLinkScorecard(driver, metricRows = [], overrides = [], selectedWeek = "") {
  const allWeeks = weeklyRowsForDriver(driver, applyMetricOverrides(metricRows, overrides));
  // Weeks with a real scorecard, as in Driver Scorecards; a stub row (one
  // parcel, no metrics) never shows as a week of its own.
  const realWeeks = allWeeks.filter(isScorecardRow);
  const scoredWeeks = realWeeks.length ? realWeeks : allWeeks.filter(hasScoredMetric);
  const weeks = scoredWeeks.length ? scoredWeeks : allWeeks;
  if (!weeks.length) return { latest: null, weekLabel: null, score: null, tier: "Unrated", metrics: [], trend: [], weekOptions: [], trendTable: null, escalations: buildEscalations([], null), selectedKey: null, isLatest: true, summary: null };

  const wanted = String(selectedWeek || "");
  const foundAt = wanted ? weeks.findIndex((row) => driverWeekKey(row) === wanted) : -1;
  const index = foundAt >= 0 ? foundAt : weeks.length - 1;
  const latest = weeks[index];
  const upTo = weeks.slice(0, index + 1);

  const result = rootCauseForRow(latest);
  const metrics = METRICS.map(([key, label, kind]) => {
    const component = result.components.find((item) => item.key === key);
    const value = component?.value ?? metricValue(latest, key);
    const points = component?.points ?? 0;
    const maxPoints = component?.maxPoints ?? 0;
    const missing = num(value) == null;
    return explainMetric({
      key,
      label,
      value: formatDriverMetric(value, kind),
      points,
      maxPoints,
      status: missing ? "missing" : points >= maxPoints ? "good" : points === 0 ? "bad" : "warn",
    }, component);
  });


  const trend = upTo.slice(-6).map((row) => {
    const scored = rootCauseForRow(row);
    return { weekLabel: weekName(row), score: scored.score, tier: scored.tier };
  });

  // Trend view: the last 12 weeks with data, oldest first, every metric's
  // value and points per week.
  const trendWeeks = weeks.slice(-12).map((row) => ({ row, scored: rootCauseForRow(row) }));
  const trendTable = {
    weeks: trendWeeks.map(({ row, scored }) => ({ key: driverWeekKey(row), label: weekName(row), periodStart: row.period_start || null, periodEnd: row.period_end || null, score: scored.score, tier: scored.tier })),
    metrics: METRICS.map(([key, label, kind]) => ({
      key,
      label,
      cells: trendWeeks.map(({ row, scored }) => {
        const c = scored.components.find((item) => item.key === key);
        const raw = c?.value ?? metricValue(row, key);
        const missing = num(raw) == null;
        const points = c?.points ?? 0;
        const maxPoints = c?.maxPoints ?? 0;
        const n = num(raw);
        return { value: formatDriverMetric(raw, kind), n: n == null ? null : kind === "percent" && n <= 1 ? n * 100 : n, points: missing ? null : points, maxPoints, status: missing ? "missing" : points >= maxPoints ? "good" : points === 0 ? "bad" : "warn" };
      }),
    })),
  };

  const weekOptions = weeks.map((row) => {
    const scored = rootCauseForRow(row);
    return { key: driverWeekKey(row), label: weekName(row), periodStart: row.period_start || null, periodEnd: row.period_end || null, score: scored.score, tier: scored.tier };
  }).reverse();

  return {
    latest,
    weekLabel: weekName(latest) || null,
    periodStart: latest.period_start || null,
    periodEnd: latest.period_end || null,
    score: result.score,
    tier: result.tier,
    summary: result.score == null ? null : {
      score: result.score,
      losses: metrics.filter((m) => m.lost > 0).sort((a, b) => b.lost - a.lost).map((m) => ({ key: m.key, lost: m.lost })),
    },
    metrics,
    trend,
    weekOptions,
    trendTable,
    escalations: buildEscalations(weeks, latest),
    selectedKey: driverWeekKey(latest),
    isLatest: index === weeks.length - 1,
  };
}
