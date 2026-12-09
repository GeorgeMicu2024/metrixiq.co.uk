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


const FULL_TARGETS = {
 fico: ["Reach at least 849 FICO", "Drive smoothly, stay within speed limits, avoid harsh braking where safe and complete eMentor trips correctly."],
 dcr: ["Reach 99.90% DCR", "Review failed deliveries, follow the correct delivery status workflow and reattempt when safe and appropriate."],
 dsc_dpmo: ["Reduce DSC DPMO to 550 or below", "Check the address, scan at the correct location and follow delivery instructions."],
 pod: ["Reach 99.99% POD", "Take a clear, well-lit photo showing the parcel in the approved delivery location."],
 cc: ["Reach 99.90% CC", "Follow the required customer contact and Notify of Arrival workflow at the delivery location."],
 cdf_dpmo: ["Reduce CDF DPMO to 2,500 or below", "Review feedback with your manager, follow customer instructions and use an approved safe place."],
 ce_dpmo: ["Reduce CE to 0", "Review escalation evidence with your manager and follow the agreed corrective actions."],
 lor: ["Reduce LoR to 0", "Reconcile parcels at loading and before returning to the station; report missing parcels promptly."],
 psb: ["Reach 0 PSB defects", "Review pickup exceptions with your manager and follow the pickup and scanning workflow."],
};
const rounded=n=>Math.round(n*100)/100;
function driverReport(weeks){
 const scored=weeks.slice(-6).map(row=>({weekLabel:row.week_label||row.period_end,periodEnd:row.period_end, ...rootCauseForRow(row)}));
 const valid=scored.filter(w=>w.score!=null);
 const latest=scored.at(-1);
 const previous=scored.at(-2);
 const recurring=METRICS.map(([key,label,kind])=>{
   const history=scored.map(w=>{
     const c=w.components.find(x=>x.key===key);
     return {weekLabel:w.weekLabel,periodEnd:w.periodEnd,value:c&&!c.missing?formatDriverMetric(c.value,kind):"—",points:c&&!c.missing?c.points:null,maxPoints:c?.maxPoints??0};
   });
   const measured=history.filter(x=>x.points!=null);
   const missed=measured.filter(x=>x.points<x.maxPoints);
   const c=latest?.components.find(x=>x.key===key);
   return {key,label,history,measuredWeeks:measured.length,belowTargetWeeks:missed.length,lostPoints:missed.reduce((sum,x)=>sum+x.maxPoints-x.points,0),latestGap:c&&!c.missing?c.maxPoints-c.points:null,target:FULL_TARGETS[key][0],advice:FULL_TARGETS[key][1]};
 });
 const actions=recurring.filter(x=>x.latestGap>0).sort((a,b)=>b.latestGap-a.latestGap||b.lostPoints-a.lostPoints);
 const recurringIssues=recurring.filter(x=>x.belowTargetWeeks>0).sort((a,b)=>b.belowTargetWeeks-a.belowTargetWeeks||b.lostPoints-a.lostPoints);
 const missing=recurring.filter(x=>x.latestGap==null).map(x=>x.label);
 return {weeks:scored.length,average:valid.length?rounded(valid.reduce((s,w)=>s+w.score,0)/valid.length):null,best:valid.length?Math.max(...valid.map(w=>w.score)):null,weekChange:latest?.score!=null&&previous?.score!=null?rounded(latest.score-previous.score):null,periodChange:latest?.score!=null&&scored[0]?.score!=null&&scored.length>1?rounded(latest.score-scored[0].score):null,actions,recurringIssues,missing,metrics:recurring};
}

// A week counts only when it has at least one scored metric. Partial imports
// (for example a CDF file or a new week that has no scorecard yet) can leave a
// newer row with nothing to score; the link then shows the latest real week.
const hasScoredMetric = (row) => METRICS.some(([key]) => num(metricValue(row, key)) != null);

export function buildDriverLinkScorecard(driver, metricRows = [], overrides = []) {
  const allWeeks = weeklyRowsForDriver(driver, applyMetricOverrides(metricRows, overrides));
  const scoredWeeks = allWeeks.filter(hasScoredMetric);
  const weeks = scoredWeeks.length ? scoredWeeks : allWeeks;
  const latest = weeks.at(-1) || null;
  if (!latest) return { latest: null, weekLabel: null, score: null, tier: "Unrated", metrics: [], focus: [], trend: [] };

  const result = rootCauseForRow(latest);
  const metrics = METRICS.map(([key, label, kind]) => {
    const component = result.components.find((item) => item.key === key);
    const value = component?.value ?? metricValue(latest, key);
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

  const report = driverReport(weeks);
  const focus = report.actions.slice(0,3).map(item=>({metric:item.label,action:item.target,gain:item.latestGap}));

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
    report,
  };
}
