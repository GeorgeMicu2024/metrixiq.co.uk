import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { findIadcHeader } from "../lib/parsers/iadc.js";
import { percentageMetric, rollingSeries } from "../lib/analyzer/html.js";
import { classifyImportFile, prepareImportFiles, summarizePreflight } from "../lib/imports/preflight.js";
import { buildImportIntelligence } from "../lib/imports/analysisSummary.js";
import { clean, inferPeriod, normalizeSiteCode, numeric, riskFor, scorecardTierFromTotal } from "../lib/analyzer/core.js";
import { parseGenericMatrix, parseMentorAliasMatrix, parseMentorMatrix, parseScorecardMatrix } from "../lib/analyzer/spreadsheet.js";
import { buildFleetIntelligence } from "../lib/intelligence/fleet.js";
import { PLAN_CATALOG, formatPlanPrice } from "../lib/config/plans.js";
import { issueFrom as persistenceIssue, riskFrom as persistenceRisk } from "../lib/persistence/metrics.js";
import { buildDriverPerformanceRows, buildExecutiveSummary, buildRiskRows, toCsv } from "../lib/reports/fleetReports.js";
import { buildDriver360Snapshot } from "../lib/drivers/driver360.js";
import { buildConcessionsSignals } from "../lib/operations/concessions.js";
import { buildWeeklyExecutiveBrief, formatWeeklyExecutiveBrief } from "../lib/reports/weeklyExecutiveBrief.js";
import { calculateDriverScorecard } from "../lib/scorecards/driverScoreFormula.js";

const read = (path) => fs.readFileSync(path, "utf8");
const pkg = JSON.parse(read("package.json"));

test("exact driver scorecard point bands match the Google Sheet", () => {
  const sourceFiles = ["UK-DCSL-DLS2-Week37-DSP-Scorecard-3.0.pdf"];

  const marinica = calculateDriverScorecard({
    mentor_score: 836,
    dcr: 99.25,
    dsc_dpmo: 0,
    lor: 0,
    pod: 100,
    cc: 100,
    ce_dpmo: 0,
    cdf_dpmo: null,
    psb: 0,
    raw_data: { source_files: sourceFiles, cdf_dpmo: null, psb: 0 },
  });
  assert.equal(marinica.value, 96);

  const joseph = calculateDriverScorecard({
    mentor_score: 847,
    dcr: 99.29,
    dsc_dpmo: 0,
    lor: 0,
    pod: 99.77,
    cc: 100,
    ce_dpmo: 0,
    cdf_dpmo: 2049,
    psb: 0,
    raw_data: { source_files: sourceFiles },
  });
  assert.equal(joseph.value, 95);

  const daniel = calculateDriverScorecard({
    mentor_score: 812,
    dcr: 99.71,
    dsc_dpmo: 0,
    lor: 0,
    pod: 100,
    cc: 100,
    ce_dpmo: 0,
    cdf_dpmo: 1921,
    psb: 0,
    raw_data: { source_files: sourceFiles },
  });
  assert.equal(daniel.value, 91);

  assert.equal(calculateDriverScorecard({}).value, null);
});

test("required scripts exist", () => {
  assert.equal(pkg.scripts.dev, "next dev");
  assert.equal(pkg.scripts.build, "next build");
  assert.equal(pkg.scripts.test, "node --test tests/*.test.mjs");
});

test("Tailwind is not a dependency", () => {
  assert.equal(pkg.dependencies?.tailwindcss, undefined);
  assert.equal(pkg.devDependencies?.tailwindcss, undefined);
});

test("performance and scorecards use the central Contact Compliance target", () => {
  const performance = read("components/performance/PerformanceView.jsx");
  const scorecards = read("components/scorecards/ScorecardViews.jsx");

  assert.ok(performance.includes("driver.cc>=TARGETS.cc"));
  assert.equal(performance.includes("driver.cc>=98"), false);
  assert.ok(scorecards.includes('key === "cc") return v >= TARGETS.cc'));
  assert.equal(scorecards.includes('key === "cc") return v >= 99'), false);
});

test("performance and scorecard views keep large styling out of component files", () => {
  const performance = read("components/performance/PerformanceView.jsx");
  const scorecards = read("components/scorecards/ScorecardViews.jsx");
  const css = read("app/globals.css");

  assert.equal(performance.includes("<style jsx global>"), false);
  assert.equal(scorecards.includes("<style jsx global>"), false);
  assert.ok(performance.length < 45000);
  assert.ok(scorecards.length < 45000);
  assert.ok(css.includes(".pfp-root"));
  assert.ok(css.includes(".sitepro-root"));
});


test("PerformanceView delegates metric logic and chart primitives", () => {
  const view = read("components/performance/PerformanceView.jsx");
  const metrics = read("lib/performance/metrics.js");
  const primitives = read("components/performance/PerformancePrimitives.jsx");

  assert.equal(view.includes("function driverIndex("), false);
  assert.equal(view.includes("function ProTrendChart("), false);
  assert.equal(view.includes("function RangeTabs("), false);
  assert.ok(view.includes("../../lib/performance/metrics"));
  assert.ok(view.includes("./PerformancePrimitives"));
  assert.ok(metrics.includes("export function driverIndex"));
  assert.ok(metrics.includes("export function metricStatus"));
  assert.ok(primitives.includes("export function ProTrendChart"));
  assert.ok(primitives.includes("export function RangeTabs"));
});


test("global CSS contains application shell styles", () => {
  assert.ok(read("app/globals.css").includes(".app-shell"));
});

test("Smart Import preflight rejects unsupported and deduplicates files", () => {
  const good = { name: "iadc-week36.xlsx", size: 1024, lastModified: 1 };
  const duplicate = { name: "iadc-week36.xlsx", size: 1024, lastModified: 1 };
  const unsupported = { name: "photo.png", size: 2048, lastModified: 2 };

  assert.equal(classifyImportFile(good).status, "ready");
  assert.equal(classifyImportFile(unsupported).status, "blocked");

  const prepared = prepareImportFiles([good], [duplicate, unsupported]);
  assert.equal(prepared.duplicates, 1);
  assert.equal(prepared.files.length, 2);

  const summary = summarizePreflight(prepared.files);
  assert.equal(summary.ready, 1);
  assert.equal(summary.blocked, 1);
});

test("Smart Import readiness explains incomplete evidence", () => {
  const intelligence = buildImportIntelligence({
    fileResults: [
      { name: "iadc.xlsx", recognized: true, status: "parsed", reportType: "iadc" },
      { name: "mentor.xlsx", recognized: false, status: "error", reportType: null },
    ],
    recognizedFiles: 1,
    errorFiles: 1,
    unsupportedFiles: 0,
    driverCount: 10,
    unmatchedDrivers: 2,
    periods: [{ key: "2026-W36" }],
  });

  assert.ok(intelligence.readiness > 0 && intelligence.readiness < 100);
  assert.ok(intelligence.reportTypes.includes("iadc"));
  assert.ok(intelligence.actions.some((item) => item.includes("failed to parse")));
  assert.ok(intelligence.actions.some((item) => item.includes("unmatched driver")));
});

test("shared analyzer parsers remain runtime-safe across formats", () => {
  assert.equal(scorecardTierFromTotal(49), "Poor");
  assert.equal(scorecardTierFromTotal(94), "Fantastic Plus");

  const generic = parseGenericMatrix(
    [
      ["TRID", "Driver Name", "DCR"],
      ["A123456789", "John Driver", "99.5%"],
    ],
    "generic.csv",
    "Sheet1"
  );

  assert.equal(generic?.records?.length, 1);
  assert.equal(generic.records[0].metrics.dcr, 99.5);
});

test("canonical percentage normalization accepts fractions and rejects impossible KPI values", () => {
  assert.equal(numeric("0.973", "dcr"), 97.3);
  assert.equal(numeric("97.3%", "dcr"), 97.3);
  assert.equal(numeric("0.82", "iadc"), 82);
  assert.equal(numeric("82%", "iadc"), 82);
  assert.equal(numeric("151", "iadc"), null);
  assert.equal(numeric("-1", "dcr"), null);
  assert.equal(numeric("151", "mentor_score"), 151);
});

test("DWC/IADC percentage parsing rejects impossible values and does not bleed into the next rolling chart", () => {
  assert.equal(percentageMetric("95.15%", "dwc"), 95.15);
  assert.equal(percentageMetric("1973.36%", "dwc"), null);
  assert.equal(percentageMetric("", "dwc"), null);

  const text = "7 Day Rolling DWC 2026-09-13 2026-09-14 2026-09-15 2026-09-16 2026-09-17 2026-09-18 2026-09-19 96.61% 93.85% 95.07% 94.81% Unable to display chart 7 Week Rolling DWC 2026-32 93.88%";
  assert.deepEqual(rollingSeries(text, "7 Day Rolling DWC", /\d{4}-\d{2}-\d{2}/g), {
    "2026-09-13": 96.61,
    "2026-09-14": 93.85,
    "2026-09-15": 95.07,
    "2026-09-16": 94.81,
  });
});

test("scorecard parser does not persist zero-opportunity DCR as a real 0%", () => {
  const parsed = parseScorecardMatrix(
    [
      ["TRID", "Name", "Total Score", "Delivered", "DCR", "POD", "CC"],
      ["A123456789", "No Opportunity", 90, 0, "0%", "100%", "100%"],
      ["A987654321", "Real Delivery", 90, 120, "99.5%", "100%", "100%"],
    ],
    "Week38-DSP-Scorecard.xlsx",
    "Scorecard"
  );

  assert.equal(parsed?.records?.length, 2);
  assert.equal(parsed.records[0].metrics.delivered, 0);
  assert.equal(parsed.records[0].metrics.dcr, undefined);
  assert.equal(parsed.records[1].metrics.delivered, 120);
  assert.equal(parsed.records[1].metrics.dcr, 99.5);
});

test("analyzer delegates HTML and PDF parsing to dedicated engines", () => {
  const analyzer = read("lib/analyzer.js");
  const html = read("lib/analyzer/html.js");
  const pdf = read("lib/analyzer/pdf.js");
  const spreadsheet = read("lib/analyzer/spreadsheet.js");

  assert.ok(analyzer.includes('from "./analyzer/html"'));
  assert.ok(analyzer.includes('from "./analyzer/pdf"'));
  assert.equal(analyzer.includes("function parseIadcHtml"), false);
  assert.equal(analyzer.includes("async function extractPdf"), false);
  assert.ok(html.includes("export async function parseHtml"));
  assert.ok(html.includes("parseGenericMatrix"));
  assert.ok(pdf.includes("export async function parsePdf"));
  assert.ok(pdf.includes("scorecardTierFromTotal"));
  assert.ok(spreadsheet.includes("export function parseGenericMatrix"));
  assert.ok(analyzer.length < 18000);
});

test("analyzer delegates spreadsheet parsing to a dedicated engine", () => {
  const analyzer = read("lib/analyzer.js");
  const spreadsheet = read("lib/analyzer/spreadsheet.js");
  const core = read("lib/analyzer/core.js");

  assert.ok(analyzer.includes('from "./analyzer/spreadsheet"'));
  assert.ok(analyzer.includes("parseSpreadsheet(file)"));
  assert.equal(analyzer.includes("function parseMentorMatrix"), false);
  assert.equal(analyzer.includes("function parseConcessionMatrix"), false);
  assert.equal(analyzer.includes("function parseScorecardMatrix"), false);
  assert.ok(spreadsheet.includes("export async function parseSpreadsheet"));
  assert.ok(spreadsheet.includes("function parseMentorMatrix"));
  assert.ok(spreadsheet.includes("function parseConcessionMatrix"));
  assert.ok(spreadsheet.includes("function parseScorecardMatrix"));
  assert.ok(core.includes("export function inferPeriod"));
  assert.ok(analyzer.length < 40000);
});

test("eMentor Driver Report is performance data, not an alias dictionary", () => {
  const matrix = [
    [
      "First Name",
      "Last Name",
      "FICO® Safe Driving Score",
      "Acceleration Rating",
      "Braking Rating",
      "Cornering Rating",
      "Distraction Rating",
      "Speeding Rating",
      "Speeding",
      "Training Assigned",
      "Training Completed",
    ],
    [
      "Gfboppcmlg7lb+emwpfooa==",
      "Dhzmglxrehilnuhxjh/1iq==",
      624,
      "Low Risk",
      "High Risk",
      "Low Risk",
      "High Risk",
      "High Risk",
      0,
      25,
      0,
    ],
  ];

  const mentor = parseMentorMatrix(
    matrix,
    "Driver Report_2026-09-18.xlsx",
    "Driver Report (VRM)"
  );
  const aliases = parseMentorAliasMatrix(
    matrix,
    "Driver Report_2026-09-18.xlsx",
    "Driver Report (VRM)"
  );

  assert.equal(mentor?.reportType, "mentor");
  assert.equal(mentor?.records?.length, 1);
  assert.equal(mentor?.records?.[0]?.metrics?.mentor_score, 624);
  assert.equal(mentor?.records?.[0]?.details?.mentor?.braking, "High Risk");
  assert.equal(mentor?.records?.[0]?.details?.mentor?.speedingRisk, "High Risk");
  assert.equal(mentor?.records?.[0]?.details?.mentor?.training, 25);
  assert.equal(mentor?.records?.[0]?.details?.mentor?.completed, 0);
  assert.equal(aliases, null);

  const source = read("lib/analyzer/spreadsheet.js");
  assert.ok(
    source.indexOf("const mentor = parseMentorMatrix") <
      source.indexOf("const mentorAliases = parseMentorAliasMatrix")
  );
});

test("Concessions spreadsheet parsers preserve site from source filenames", () => {
  const spreadsheet = read("lib/analyzer/spreadsheet.js");

  assert.ok(spreadsheet.includes("const site = inferSiteCode(fileName, sheetName);"));
  assert.ok(spreadsheet.includes("trid,\n        site,\n        metrics: { concessions: count }"));
  assert.ok(spreadsheet.includes("name,\n        site,\n        source: fileName"));
  assert.ok(spreadsheet.includes("name: x.name,\n        site,\n        metrics: {"));
});

test("Concessions historical site backfill remains conflict-safe", () => {
  const migration = read("supabase/migrations/202609182039_backfill_driver_site_from_metric_sources.sql");

  assert.ok(migration.includes("having count(distinct site)=1"));
  assert.ok(migration.includes("d.site is null or btrim(d.site)=''"));
  assert.ok(migration.includes("raw_data->'source_files'"));
});



test("persistence metrics use central KPI targets", () => {
  assert.equal(
    persistenceIssue({ cc: 98.5 }),
    "No active concern"
  );
  assert.equal(
    persistenceIssue({ cc: 97.5 }),
    "Contact Compliance below 98.00% target"
  );
  assert.equal(
    persistenceRisk({ dcr: 98, pod: 99, iadc: 70, mentor_score: 800 }),
    "High"
  );

  const metrics = read("lib/persistence/metrics.js");
  assert.ok(metrics.includes('from "../config/performance.js"'));
  assert.equal(metrics.includes("Number(row.cc) < 99"), false);
});

test("Weekly Executive Brief combines fleet movement and command center evidence", () => {
  const brief = buildWeeklyExecutiveBrief({
    drivers: [
      { id: "A1", name: "Driver One", site: "DLS2", risk: "High", performance: 82, dcr: 98.8, pod: 99.5, iadc: 75, cc: 97, mentor_score: 810, concessions: 2 },
      { id: "A2", name: "Driver Two", site: "DLS2", risk: "Low", performance: 91, dcr: 99.5, pod: 99.8, iadc: 88, cc: 99, mentor_score: 830, concessions: 0 },
    ],
    kpis: { dcr: 99.15, pod: 99.65, iadc: 81.5, cc: 98, mentor: 820, concessions: 1 },
    history: [
      { week_label: "W36", performance: 84 },
      { week_label: "W37", performance: 87 },
    ],
    commandCenter: {
      period_label: "W37",
      alerts: { total: 3, critical: 1, high: 1, repeat_concessions: 1, dcr_drop: 1, deteriorating: 0 },
      coaching: { open: 2, overdue: 1, closed: 3 },
      priority_drivers: [
        { driver_name: "Driver One", trid: "A1", site: "DLS2", alert_count: 2, critical_count: 1, high_count: 1, rank_score: 140 },
      ],
    },
  });

  assert.equal(brief.period, "W37");
  assert.equal(brief.performance.delta, 3);
  assert.equal(brief.alerts.total, 3);
  assert.equal(brief.coaching.overdue, 1);
  assert.equal(brief.priorities[0].trid, "A1");

  const textBrief = formatWeeklyExecutiveBrief(brief);
  assert.ok(textBrief.includes("METRIXIQ WEEKLY EXECUTIVE BRIEF"));
  assert.ok(textBrief.includes("PRIORITY DRIVERS"));
  assert.ok(textBrief.includes("NEXT ACTIONS"));
});

test("Reports exposes the Weekly Executive Brief workflow", () => {
  const reports = read("components/reports/ReportsView.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.ok(reports.includes("Weekly Executive Brief"));
  assert.ok(reports.includes("copyWeeklyBrief"));
  assert.ok(reports.includes("formatWeeklyExecutiveBrief"));
  assert.ok(dashboard.includes("commandCenter={commandCenter}"));
});

test("reports builders export real fleet evidence", () => {
  const drivers = [
    { id: "TRID1", name: "Driver One", site: "DLS2", risk: "High", dcr: 98, pod: 99, iadc: 70, ementor: 800, cc: 96, concessions: 4 },
    { id: "TRID2", name: "Driver Two", site: "DLS2", risk: "Low", dcr: 100, pod: 100, iadc: 90, ementor: 830, cc: 99, concessions: 0 },
  ];

  const driverRows = buildDriverPerformanceRows(drivers);
  const riskRows = buildRiskRows(drivers);
  const csv = toCsv(driverRows);
  const executive = buildExecutiveSummary(drivers, {}, []);

  assert.equal(driverRows.length, 2);
  assert.equal(riskRows.length, 1);
  assert.ok(csv.includes("trid,name,site"));
  assert.ok(csv.includes("TRID1"));
  assert.equal(executive.fleet.drivers, 2);
  assert.equal(executive.fleet.highRisk, 1);
});

test("Reports CSV export is Excel-friendly and formula-safe", () => {
  const csv = toCsv([
    {
      name: "=2+2",
      note: "@SUM(A1:A2)",
      negative_text: "-5+2",
      negative_number: -5,
      normal: "Driver",
    },
  ]);

  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("'=2+2"));
  assert.ok(csv.includes("'@SUM(A1:A2)"));
  assert.ok(csv.includes("'-5+2"));
  assert.ok(csv.includes(",-5,"));
  assert.ok(csv.includes("\r\n"));
});


test("Report Builder V2 is the canonical reporting module", () => {
  const dashboardViews = read("components/dashboard/DashboardViews.jsx");
  const reports = read("components/reports/ReportBuilderV2.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.equal(dashboardViews.includes("export function ReportsView"), false);
  assert.ok(reports.includes("buildExecutivePack"));
  assert.ok(reports.includes("Export CSV"));
  assert.ok(reports.includes("Print / Save PDF"));
  assert.ok(reports.includes("Weekly Executive Pack"));
  assert.ok(dashboard.includes('./reports/ReportBuilderV2'));
});

test("persistence orchestration delegates identity and evidence storage", () => {
  const persistence = read("lib/persistence.js");
  const identity = read("lib/persistence/identity.js");
  const evidence = read("lib/persistence/evidence.js");

  assert.ok(persistence.includes("persistImportAudit"));
  assert.ok(persistence.includes("persistSiteScorecards"));
  assert.ok(persistence.includes("persistFeedbackEvents"));
  assert.ok(persistence.includes("persistResolvedNameAliases"));
  assert.ok(persistence.includes("replaceConcessionSnapshotWeeks"));
  assert.equal(persistence.includes('.from("imports")'), false);
  assert.equal(persistence.includes('.from("site_scorecards")'), false);
  assert.equal(persistence.includes('.from("feedback_events")'), false);
  assert.ok(identity.includes("export async function seedIdentityRecords"));
  assert.ok(evidence.includes("export async function persistImportAudit"));
  assert.ok(persistence.length < 9000);
});

test("persistence delegates driver metric repository access", () => {
  const persistence = read("lib/persistence.js");
  const repository = read("lib/persistence/driverMetrics.js");

  assert.equal(persistence.includes('.from("driver_metrics")'), false);
  assert.ok(persistence.includes("fetchExistingMetricRows"));
  assert.ok(persistence.includes("persistVerifiedMetricRows"));
  assert.ok(read("lib/persistence/importMetricRows.js").includes("upsertDriverMetricRows"));
  assert.ok(repository.includes("export async function fetchExistingMetricRows"));
  assert.ok(repository.includes("export async function upsertDriverMetricRows"));
});


test("fleet intelligence prioritises operational risk and next actions", () => {
  const intelligence = buildFleetIntelligence(
    [
      {
        id: "A1",
        name: "Driver One",
        risk: "High",
        dcr: 98,
        pod: 99,
        iadc: 70,
        ementor: 800,
        cc: 96,
        concessions: 4,
        dataConfidence: 90,
      },
      {
        id: "A2",
        name: "Unresolved identity",
        risk: "Medium",
        dcr: 99.5,
        pod: 99.8,
        iadc: 90,
        ementor: 830,
        cc: 99,
        concessions: 0,
        dataConfidence: 60,
      },
    ],
    {},
    [
      { week_label: "W35", performance: 90 },
      { week_label: "W36", performance: 84 },
    ]
  );

  assert.equal(intelligence.highRisk, 1);
  assert.ok(intelligence.priorityDrivers[0].score > 0);
  assert.ok(intelligence.actions.some((action) => action.destination === "coaching"));
  assert.ok(intelligence.actions.some((action) => action.destination === "performance"));
  assert.equal(intelligence.trend.direction, "down");
});

test("Notifications V2 uses the auditable notification feed", () => {
  const dashboard = read("components/DashboardClient.jsx");
  const notifications = read("components/notifications/NotificationsCenterV2.jsx");
  const page = read("components/notifications/NotificationsPageV2.jsx");
  const data = read("lib/data/notificationsV2.js");

  assert.ok(dashboard.includes('import NotificationsCenterV2 from "./notifications/NotificationsCenterV2"'));
  assert.ok(data.includes('supabase.rpc("list_notification_events"'));
  assert.ok(data.includes('supabase.rpc("refresh_notification_events"'));
  assert.ok(notifications.includes("NOTIFICATIONS V2"));
  assert.ok(page.includes("Action Feed"));
  assert.ok(page.includes("Reviewed"));
  assert.ok(notifications.includes("siteFilter"));
  assert.ok(notifications.includes("onOpenDriver"));
});

test("Command Center V2 uses the server-side workspace summary", () => {
  const panel = read("components/dashboard/CommandCenterPanel.jsx");
  const dashboard = read("components/DashboardClient.jsx");
  const workspace = read("lib/data/workspace.js");
  const importFlow = read("lib/data/importWorkflow.js");
  const data = read("lib/data/commandCenter.js");

  assert.ok(panel.includes("TODAY · COMMAND CENTER"));
  assert.ok(panel.includes("Priority alerts"));
  assert.ok(panel.includes("Overdue coaching"));
  assert.ok(panel.includes("Repeat concessions"));
  assert.ok(panel.includes("Deterioration signals"));
  assert.ok(data.includes('supabase.rpc("get_command_center_summary"'));
  assert.ok(importFlow.includes("refreshCommandCenterSummary"));
  assert.ok(importFlow.includes("refreshAlerts: true"));
  assert.ok(workspace.includes("fetchCommandCenterSummary"));
  assert.ok(dashboard.includes("setCommandCenter"));
  assert.ok(dashboard.includes('onConcessions={() => navigate("concessions")}'));
});

test("dashboard consumes explainable fleet intelligence and exposes the grounded AI Analyst", () => {
  const dashboardViews = read("components/dashboard/DashboardViews.jsx");
  const dashboardClient = read("components/DashboardClient.jsx");
  const navigation = read("components/dashboard/navigation.js");
  const analyst = read("components/intelligence/ExecutiveAnalystV2.jsx");

  assert.ok(dashboardViews.includes("buildFleetIntelligence"));
  assert.ok(dashboardViews.includes("Command Center"));
  assert.ok(dashboardViews.includes("Recommended actions")); assert.ok(dashboardViews.includes("confidence"));
  assert.ok(dashboardClient.includes('onDataQuality={() => navigate("data-quality")}'));
  assert.ok(dashboardClient.includes('./intelligence/ExecutiveAnalystV2'));
  assert.ok(navigation.includes('["intelligence", "AI Analyst"]'));
  assert.ok(analyst.includes("Evidence grounded"));
  assert.equal(navigation.includes("AI Insights"), false);
});

test("priority driver tables expose intentional empty states", () => {
  const views = read("components/dashboard/DashboardViews.jsx");
  const css = read("app/globals.css");

  assert.ok(views.includes("No drivers currently require priority management attention."));

  assert.ok(views.includes('className="table-empty-state"'));
  assert.ok(css.includes(".table-empty-state"));
});


test("Smart Import exposes professional preflight and readiness UI", () => {
  const view = read("components/imports/SmartImportView.jsx");
  const css = read("app/globals.css");

  assert.ok(view.includes("summarizePreflight"));
  assert.ok(view.includes("buildImportIntelligence"));
  assert.ok(view.includes("onDrop={onDrop}"));
  assert.ok(view.includes("Smart next actions"));
  assert.ok(view.includes("Data readiness"));
  assert.ok(css.includes(".smart-import-drop"));
  assert.ok(css.includes(".smart-readiness"));
});

test("dashboard exposes Import Center V2", () => {
  const navigation = read("components/dashboard/navigation.js");
  const dashboard = read("components/DashboardClient.jsx");
  const view = read("components/imports/ImportCenterV2.jsx");

  assert.ok(navigation.includes('["imports", "Import Center"]'));
  assert.ok(dashboard.includes('./imports/ImportCenterV2'));
  assert.ok(view.includes("Analyse queue"));
  assert.ok(view.includes("History & Rollback"));
  assert.ok(view.includes("Replace previous"));
});

test("analyzer core validates station codes and reporting periods", () => {
  assert.equal(normalizeSiteCode("dls2"), "DLS2");
  assert.equal(normalizeSiteCode("unknown"), "");
  assert.equal(inferPeriod("DLS2_week36_2026.xlsx").key, "2026-W36");
  assert.equal(riskFor({ dcr: 98, pod: 98, iadc: 70, mentor_score: 800 }), "High");

  const analyzer = read("lib/analyzer.js");
  assert.ok(analyzer.includes('from "./analyzer/core"'));
  assert.equal(analyzer.includes("function normalizeSiteCode"), false);
});

test("auth callback restricts redirects to internal paths", () => {
  const callback = read("app/auth/callback/page.jsx");
  assert.ok(callback.includes("function safeInternalPath"));
  assert.ok(callback.includes('candidate.startsWith("//")'));
});

test("billing catalogue matches the live MetrixIQ Stripe pricing", () => {
  const starter = PLAN_CATALOG.find((plan) => plan.key === "pro");
  const professional = PLAN_CATALOG.find((plan) => plan.key === "business");
  const business = PLAN_CATALOG.find((plan) => plan.key === "full");

  assert.equal(formatPlanPrice(starter, "month"), "£79");
  assert.equal(formatPlanPrice(starter, "year"), "£790");
  assert.equal(formatPlanPrice(professional, "month"), "£149");
  assert.equal(formatPlanPrice(professional, "year"), "£1,490");
  assert.equal(formatPlanPrice(business, "month"), "£299");
  assert.equal(formatPlanPrice(business, "year"), "£2,990");

  const billing = read("components/billing/BillingProView.jsx");
  assert.ok(billing.includes("PLAN_CATALOG"));
  assert.ok(billing.includes("dateLabel"));
  assert.equal(billing.includes('"AI Insights"'), false);
});

test("public landing page consumes the same canonical plan catalogue", () => {
  const landing = read("components/Landing.jsx");

  assert.ok(landing.includes("PLAN_CATALOG"));
  assert.ok(landing.includes("formatPlanPrice"));
  assert.equal(landing.includes('"£39"'), false);
  assert.equal(landing.includes('"£89"'), false);
  assert.equal(landing.includes('"£169"'), false);
  assert.equal(landing.includes("AI Insights"), false);
  assert.equal(landing.includes('href="/app">Open product demo'), false);
  assert.ok(landing.includes("See how it works"));
});


test("site-scoped data quality hardening is tracked in code", () => {
  const persistence = read("lib/persistence.js");
  const dataQuality = read("lib/data/dataQuality.js");
  const migration = read("supabase/migrations/202609181948_harden_site_scope_and_sensitive_rpcs.sql");

  assert.ok(persistence.includes("site: driver.site"));
  assert.ok(dataQuality.includes('from("unmatched_driver_records")'));
  assert.ok(dataQuality.includes('.select("*")'));
  assert.ok(migration.includes("add column if not exists site text"));
  assert.ok(migration.includes("private.can_access_driver(organization_id, driver_id)"));
  assert.ok(migration.includes("private.can_access_site(organization_id, site)"));
  assert.ok(migration.includes("create or replace function public.choose_free_plan"));
  assert.ok(migration.includes("create or replace function public.get_command_center_summary"));
});

test("password recovery is complete from login to password update", () => {
  const login = read("components/LoginClient.jsx");
  const reset = read("app/auth/reset-password/page.jsx");

  assert.ok(login.includes("resetPasswordForEmail"));
  assert.ok(login.includes("/auth/reset-password"));
  assert.ok(login.includes("Forgot password?"));
  assert.ok(reset.includes('event === "PASSWORD_RECOVERY"'));
  assert.ok(reset.includes("updateUser({ password })"));
  assert.ok(reset.includes('router.replace("/app")'));
});

test("billing API routes are present", () => {
  for (const path of [
    "app/api/billing/checkout/route.js",
    "app/api/billing/portal/route.js",
    "app/api/billing/webhook/route.js",
  ]) {
    assert.ok(fs.existsSync(path), `missing ${path}`);
  }
});

test("release routes expose hardened production defaults", () => {
  const nextConfig = read("next.config.mjs");
  const appLayout = read("app/app/layout.jsx");
  const loginLayout = read("app/login/layout.jsx");
  const authLayout = read("app/auth/layout.jsx");
  const health = read("app/api/health/route.js");

  assert.ok(nextConfig.includes("X-Content-Type-Options"));
  assert.ok(nextConfig.includes("X-Frame-Options"));
  assert.ok(nextConfig.includes("Strict-Transport-Security"));
  assert.ok(nextConfig.includes("Permissions-Policy"));
  assert.ok(appLayout.includes("index: false"));
  assert.ok(loginLayout.includes("index: false"));
  assert.ok(authLayout.includes("index: false"));
  assert.ok(health.includes('status: "ok"'));
  assert.ok(health.includes('"cache-control": "no-store"'));
});

test("active product controls keep accessible names", () => {
  const dashboard = read("components/DashboardClient.jsx");
  const performance = read("components/performance/PerformanceView.jsx");
  const scorecards = read("components/scorecards/ScorecardViews.jsx");
  const iadc = read("components/operations/IadcView.jsx");
  const mentor = read("components/operations/MentorView.jsx");
  const cdf = read("components/customer-feedback/CdfView.jsx");

  assert.equal(dashboard.includes('aria-label="Sign out"'), false);
  assert.ok(dashboard.includes('aria-label="Filter workspace by site"'));
  assert.ok(performance.includes('aria-label="Search performance drivers"'));
  assert.ok(scorecards.includes('aria-label="Search scorecards"'));
  assert.ok(iadc.includes('aria-label={`Search ${meta.label} drivers`}'));
  assert.ok(mentor.includes('aria-label="Search Mentor drivers"'));
  assert.ok(cdf.includes('aria-label="Search CDF records"'));
});


test("CI workflow is present", () => {
  assert.ok(fs.existsSync(".github/workflows/ci.yml"));
});

test("accidental local Downloads folder is not tracked", () => {
  assert.equal(fs.existsSync("Downloads/metrixiq-v7-professional-ops/components/ProfessionalViewsV7.jsx"), false);
});

test("versioned professional view files are removed", () => {
  assert.equal(fs.existsSync("components/ProfessionalViewsV7.jsx"), false);
  assert.equal(fs.existsSync("components/ProfessionalViewsV9.jsx"), false);
  assert.equal(fs.existsSync("components/ProfessionalViewsV10.jsx"), false);
  assert.ok(fs.existsSync("components/ProfessionalViews.jsx"));
  assert.ok(fs.existsSync("components/DirectOperationalViews.jsx"));
});

test("central KPI target configuration is used", () => {
  const config = read("lib/config/performance.js");
  assert.ok(config.includes("dcr: 99.2"));
  assert.ok(config.includes("pod: 99.6"));
  assert.ok(config.includes("iadc: 80"));
  assert.ok(config.includes("mentor: 815"));

  const dashboard = read("components/DashboardClient.jsx");
  assert.equal(dashboard.includes('"98.8%"'), false);
  assert.equal(dashboard.includes('"98.0%"'), false);
});

test("team management delegates data and permission logic", () => {
  const teamView = read("components/team/TeamManagementView.jsx");
  const teamData = read("lib/data/team.js");
  const roles = read("lib/permissions/roles.js");

  assert.equal(teamView.includes(".rpc("), false);
  assert.equal(teamView.includes("supabase.auth.getUser"), false);
  assert.ok(teamView.includes("fetchTeamWorkspace"));
  assert.ok(teamView.includes("parseSiteScope"));
  assert.ok(teamData.includes("export async function createTeamInvite"));
  assert.ok(teamData.includes("export async function updateTeamMember"));
  assert.ok(roles.includes("export function canManageTeam"));
  assert.ok(roles.includes("export function parseSiteScope"));
});

test("team invite signup flow joins an existing workspace instead of asking for a new organisation", () => {
  const team = read("components/team/TeamManagementView.jsx");
  const login = read("components/LoginClient.jsx");
  const workspace = read("lib/data/workspace.js");

  assert.ok(team.includes('new URLSearchParams({ mode: "register", invite: "1" })'));
  assert.ok(team.includes("window.location.origin"));
  assert.ok(team.includes('params.set("email", invite.email)'));
  assert.ok(login.includes('params.get("invite") === "1"'));
  assert.ok(login.includes("inviteMode ?"));
  assert.ok(login.includes("JOIN WORKSPACE"));
  assert.ok(login.includes("!inviteMode &&"));
  const loadContext = workspace.slice(workspace.indexOf("export async function loadWorkspaceShellContext"), workspace.indexOf("export async function loadWorkspaceContext"));
  const redeem = loadContext.indexOf("redeem_my_pending_invites");
  const resolve = loadContext.indexOf("resolveWorkspace(supabase, user, preferredOrganizationId)");
  assert.ok(redeem >= 0 && resolve > redeem);
  assert.match(loadContext, /if \(inviteError\) throw inviteError/);
});


test("team invite RPC migration qualifies status references", () => {
  const migration = read("supabase/migrations/202609182055_fix_team_invite_rpc_ambiguity.sql");

  assert.ok(migration.includes("wi.status='pending'"));
  assert.ok(migration.includes("wi.status = 'pending'"));
  assert.ok(migration.includes("update public.workspace_invites wi"));
});


test("SaaS product views delegate Supabase and billing operations", () => {
  const onboarding = read("components/saas/PlanOnboardingView.jsx");
  const billing = read("components/billing/BillingProView.jsx");
  const admin = read("components/admin/PlatformAdminView.jsx");
  const billingData = read("lib/data/billing.js");
  const adminData = read("lib/data/admin.js");

  assert.equal(onboarding.includes(".rpc("), false);
  assert.equal(billing.includes(".rpc("), false);
  assert.equal(billing.includes('fetch("/api/billing'), false);
  assert.equal(admin.includes(".rpc("), false);
  assert.ok(onboarding.includes("activateWorkspaceMode"));
  assert.ok(billing.includes("createBillingCheckout"));
  assert.ok(billing.includes("createBillingPortal"));
  assert.ok(admin.includes("fetchAdminAccounts"));
  assert.ok(billingData.includes("export async function fetchWorkspaceAccess"));
  assert.ok(billingData.includes("export async function createBillingCheckout"));
  assert.ok(adminData.includes("export async function setAdminWorkspacePlan"));
});

test("Billing distinguishes Stripe-managed subscriptions from manual admin access", () => {
  const billingView = read("components/billing/BillingProView.jsx");
  const billingData = read("lib/data/billing.js");

  assert.ok(billingData.includes("has_stripe_subscription"));
  assert.ok(billingData.includes('from("organizations")'));
  assert.ok(billingView.includes("manualActiveAccess"));
  assert.ok(billingView.includes("Plan access enabled by administrator"));
  assert.equal(
    billingView.includes('const hasStripeSubscription = ["active", "past_due", "cancelled"].includes(status)'),
    false
  );
});

test("workspace context loads canonical billing state on first render", () => {
  const workspace = read("lib/data/workspace.js");

  assert.ok(workspace.includes('import { fetchWorkspaceAccess } from "./billing";'));
  assert.ok(workspace.includes("fetchWorkspaceAccess(supabase, resolved.organization.id)"));
  assert.equal(workspace.includes('supabase.rpc("get_workspace_access"'), false);
});



test("SaaS foundation is split into canonical product modules", () => {
  const legacy = read("components/SaasFoundation.jsx");
  const shared = read("components/saas/SaasShared.jsx");
  const onboarding = read("components/saas/PlanOnboardingView.jsx");
  const suspended = read("components/saas/SuspendedWorkspaceView.jsx");
  const billing = read("components/billing/BillingProView.jsx");
  const team = read("components/team/TeamManagementView.jsx");
  const admin = read("components/admin/PlatformAdminView.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.equal(legacy.includes("export function BillingProView"), false);
  assert.equal(legacy.includes("export function TeamManagementView"), false);
  assert.equal(legacy.includes("export function PlatformAdminView"), false);
  assert.ok(shared.includes("export function SaasStyles"));
  assert.ok(onboarding.includes("export function PlanOnboardingView"));
  assert.ok(suspended.includes("export function SuspendedWorkspaceView"));
  assert.ok(billing.includes("export function BillingProView"));
  assert.ok(team.includes("export function TeamManagementView"));
  assert.ok(admin.includes("export function PlatformAdminView"));
  assert.ok(dashboard.includes('./billing/BillingProView'));
  assert.ok(dashboard.includes('./team/TeamAccessHub'));
  assert.ok(dashboard.includes('./admin/PlatformAdminView'));
  assert.equal(dashboard.includes('./SaasFoundation'), false);
});

test("internal workspace navigation cannot bypass plan or role permissions", () => {
  const dashboard = read("components/DashboardClient.jsx");

  assert.ok(dashboard.includes("function navigate(id)"));
  assert.ok(dashboard.includes("canAccessNav(id, access, platformAdmin, session?.role, permissions)"));
  assert.ok(dashboard.includes("const routedActive"));
  assert.ok(dashboard.includes('onImport={() => navigate("imports")}'));
  assert.ok(dashboard.includes('onDataQuality={() => navigate("data-quality")}'));
  assert.equal(dashboard.includes('onImport={() => setActive("imports")}'), false);
});

test("navigation permissions live outside UI components", () => {
  const saas = read("components/SaasFoundation.jsx");
  const permissions = read("lib/permissions/navigation.js");
  const dashboard = read("components/DashboardClient.jsx");

  assert.equal(saas.includes("const NAV_MIN_PLAN"), false);
  assert.equal(saas.includes("export function canAccessNav"), false);
  assert.ok(saas.includes('from "../lib/permissions/navigation"'));
  assert.ok(permissions.includes("export const NAV_MIN_PLAN"));
  assert.ok(permissions.includes("export function canAccessNav"));
  assert.ok(dashboard.includes('../lib/permissions/navigation'));
});

test("dashboard delegates Smart Import persistence workflow", () => {
  const dashboard = read("components/DashboardClient.jsx");
  const workflow = read("lib/data/importWorkflow.js");

  assert.ok(dashboard.includes("../lib/data/importWorkflow"));
  assert.equal(dashboard.includes("persistAnalysis("), false);
  assert.equal(dashboard.includes("sync_driver_directory"), false);
  assert.ok(workflow.includes("persistAnalysis"));
  assert.ok(workflow.includes("sync_driver_directory"));
  assert.ok(workflow.includes("if (syncError) throw syncError"));
  assert.ok(workflow.includes("refreshWorkspacePerformance"));
});

test("workspace topbar has no global Ctrl K search", () => {
  const dashboard = read("components/DashboardClient.jsx");

  assert.equal(dashboard.includes('key === "k"'), false);
  assert.equal(dashboard.includes("event.ctrlKey || event.metaKey"), false);
  assert.equal(dashboard.includes("searchRef.current?.focus()"), false);
  assert.equal(dashboard.includes("<kbd>⌘ / Ctrl K</kbd>"), false);
  assert.equal(dashboard.includes('aria-label="Search workspace"'), false);
});

test("Driver 360 calculates recent trajectory and evidence correctly", () => {
  const snapshot = buildDriver360Snapshot(
    {
      name: "Driver One",
      risk: "Medium",
      performance: 86,
      dcr: 99.1,
      pod: 99.7,
      iadc: 82,
      cc: 98,
      mentor_score: 820,
      concessions: 1,
    },
    [
      { week_label: "W35", performance: 80, dcr: 98.6, pod: 99.2, iadc: 72, cc: 95, mentor_score: 805, concessions: 2, risk: "High", data_confidence: 80 },
      { week_label: "W36", performance: 83, dcr: 98.9, pod: 99.5, iadc: 77, cc: 97, mentor_score: 812, concessions: 1, risk: "Medium", data_confidence: 90 },
      { week_label: "W37", performance: 86, dcr: 99.1, pod: 99.7, iadc: 82, cc: 98, mentor_score: 820, concessions: 1, risk: "Medium", data_confidence: 100 },
    ]
  );

  assert.equal(snapshot.latestLabel, "W37");
  assert.equal(snapshot.previousLabel, "W36");
  assert.equal(snapshot.performanceDelta, 3);
  assert.equal(snapshot.fourWeekConcessions, 4);
  assert.equal(snapshot.concessionWeeks, 3);
  assert.equal(snapshot.coverage, 100);
  assert.equal(snapshot.latestRisk, "Medium");
  assert.equal(snapshot.previousRisk, "Medium");
  assert.equal(snapshot.metricDeltas.find((metric) => metric.key === "iadc").delta, 5);
});

test("Driver 360 V2 exposes trajectory, KPI movement and evidence timeline", () => {
  const views = read("components/dashboard/DashboardViews.jsx");
  const sections = read("components/drivers/Driver360Sections.jsx");
  const model = read("lib/drivers/driver360.js");

  assert.ok(views.includes("Driver360Overview"));
  assert.ok(views.includes("Driver360Overview"));
  assert.ok(views.includes("Driver360DeltaGrid"));
  assert.ok(views.includes("DriverTrajectoryChart"));
  assert.ok(views.includes("DriverEvidenceTimeline"));
  assert.ok(sections.includes("KPI movement"));
  assert.ok(sections.includes("Evidence timeline"));
  assert.ok(model.includes("buildDriver360Snapshot"));
  assert.ok(model.includes("fourWeekConcessions"));
  assert.ok(model.includes("performanceDelta"));
});

test("Driver history returns the latest periods in chronological display order", () => {
  const data = read("lib/data/driverMetrics.js");

  assert.ok(data.includes('.order("period_end", { ascending: false, nullsFirst: false })'));
  assert.ok(data.includes("return (data || []).reverse()"));
  assert.ok(data.includes("psb,reattempts,concessions,lor"));
  assert.ok(data.includes("scorecard_score,tier,risk,issue,data_confidence"));
});

test("DashboardClient is orchestration-focused", () => {
  const dashboard = read("components/DashboardClient.jsx");
  assert.ok(dashboard.includes('./dashboard/DashboardViews'));
  assert.ok(dashboard.includes('./dashboard/navigation'));
  assert.ok(dashboard.includes('../lib/data/workspace'));
  assert.ok(dashboard.includes('../lib/data/scorecards'));
  assert.ok(dashboard.includes('../lib/data/driverMetrics'));
  assert.equal(dashboard.includes('.from("driver_metrics")'), false);
  assert.equal(dashboard.includes('setFleetHistory'), false);
  assert.equal(dashboard.includes('async function resolveWorkspace'), false);
  assert.equal(dashboard.includes('function mapScorecard'), false);
  assert.ok(read("lib/data/workspace.js").includes("export async function loadWorkspaceContext"));
  assert.ok(read("lib/data/workspace.js").includes("export async function refreshWorkspacePerformance"));
  assert.ok(read("lib/data/driverMetrics.js").includes("export async function fetchDriverHistory"));
  assert.ok(read("components/dashboard/DashboardViews.jsx").includes("export function DashboardView"));
});

test("Coaching V3 lives in the coaching product module", () => {
  const coaching = read("components/coaching/CoachingV3.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.ok(coaching.includes("export default function CoachingV3"));
  assert.ok(coaching.includes("Evaluate improvement"));
  assert.ok(coaching.includes("Create coaching plan"));
  assert.ok(dashboard.includes('./coaching/CoachingV3'));
});

test("Coaching V3 delegates workflow mutations and reads to its data layer", () => {
  const coaching = read("components/coaching/CoachingV3.jsx");
  const data = read("lib/data/coachingV3.js");
  const templates = read("lib/coaching/templates.js");

  assert.equal(coaching.includes(".rpc("), false);
  assert.ok(coaching.includes("fetchCoachingV3"));
  assert.ok(coaching.includes("evaluateCoachingImprovement"));
  assert.ok(coaching.includes("openCoachingCaseDirect"));
  assert.ok(data.includes("export async function fetchCoachingV3"));
  assert.ok(data.includes("export async function evaluateCoachingImprovement"));
  assert.ok(templates.includes("COACHING_TEMPLATES"));
});


test("ScorecardViews delegates shared metrics and primitives", () => {
  const view = read("components/scorecards/ScorecardViews.jsx");
  const metrics = read("lib/scorecards/metrics.js");
  const primitives = read("components/scorecards/ScorecardPrimitives.jsx");

  assert.equal(view.includes("function indexFor("), false);
  assert.equal(view.includes("function LeaderList("), false);
  assert.equal(view.includes("function LoadingPanel("), false);
  assert.ok(view.includes("../../lib/scorecards/metrics"));
  assert.ok(view.includes("./ScorecardPrimitives"));
  assert.ok(metrics.includes("export function driverShape"));
  assert.ok(metrics.includes("export function indexFor"));
  assert.ok(primitives.includes("export function LeaderList"));
  assert.ok(primitives.includes("export function useLoad"));
});

test("scorecard views live in the scorecards product module", () => {
  const operational = read("components/OperationalViews.jsx");
  const scorecards = read("components/scorecards/ScorecardViews.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.ok(scorecards.includes("export function SiteScorecardsView"));
  assert.ok(scorecards.includes("export function DriverScorecardsView"));
  assert.equal(operational.includes("export function SiteScorecardsView"), false);
  assert.equal(operational.includes("export function DriverScorecardsView"), false);
  assert.ok(operational.includes('from "./scorecards/ScorecardViews"'));
  assert.ok(dashboard.includes('./scorecards/ScorecardViews'));
});

test("scorecard UI delegates data access to the data layer", () => {
  const scorecards = read("components/scorecards/ScorecardViews.jsx");
  const data = read("lib/data/scorecardData.js");

  assert.equal(scorecards.includes('.from("site_scorecards")'), false);
  assert.equal(scorecards.includes('.from("driver_metrics")'), false);
  assert.ok(scorecards.includes("fetchSiteCards"));
  assert.ok(data.includes("export async function fetchSiteCards"));
  assert.ok(scorecards.includes("fetchDriverScorecardData"));
  assert.ok(data.includes("export async function fetchSiteScorecardData"));
  assert.ok(data.includes("export async function fetchDriverScorecardData"));
});


test("Import Center V2 lives in its own product module", () => {
  const dashboardViews = read("components/dashboard/DashboardViews.jsx");
  const importCenter = read("components/imports/ImportCenterV2.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.equal(dashboardViews.includes("export function ImportsView"), false);
  assert.ok(importCenter.includes("export default function ImportCenterV2"));
  assert.ok(importCenter.includes("analyseFiles"));
  assert.ok(importCenter.includes("findPotentialDuplicateImports"));
  assert.ok(dashboard.includes('./imports/ImportCenterV2'));
});

test("CDF and Data Quality use canonical product modules", () => {
  const legacy = read("components/OperationalViews.jsx");
  const cdf = read("components/customer-feedback/CdfView.jsx");
  const dataQuality = read("components/data-quality/DataQualityV2.jsx");
  const cdfData = read("lib/data/cdf.js");
  const dataQualityData = read("lib/data/dataQuality.js");
  const dashboard = read("components/DashboardClient.jsx");

  assert.equal(legacy.includes("export function CdfView"), false);
  assert.equal(legacy.includes("export function DataQualityView"), false);
  assert.equal(legacy.includes("export function IadcView"), false);
  assert.ok(cdf.includes("export default function CdfView"));
  assert.ok(dataQuality.includes("export default function DataQualityV2"));
  assert.equal(cdf.includes('.from("feedback_events")'), false);
  assert.equal(dataQuality.includes(".rpc("), false);
  assert.equal(dataQuality.includes("driver_aliases"), false);
  assert.ok(cdfData.includes("export async function fetchCdfWorkspaceData"));
  assert.ok(dataQualityData.includes("export async function fetchDataQualityState"));
  assert.ok(dataQualityData.includes("export async function resolveDriverIdentity"));
  assert.ok(dashboard.includes('./customer-feedback/CdfView'));
  assert.ok(dashboard.includes('./data-quality/DataQualityV2'));
});

test("Concessions V2 calculates movement, repeat offenders and actions", () => {
  const ranking = [
    { id: "A", affected: 3, total: 6, byWeek: { W35: 1, W36: 2, W37: 3 } },
    { id: "B", affected: 2, total: 3, byWeek: { W35: 0, W36: 1, W37: 2 } },
    { id: "C", affected: 1, total: 1, byWeek: { W35: 0, W36: 0, W37: 1 } },
  ];
  const signals = buildConcessionsSignals({
    ranking,
    weeks: ["W35", "W36", "W37", "W38"],
    presentSet: new Set(["W35", "W36", "W37"]),
    weekTotals: [10, 12, 15, 0],
  });

  assert.equal(signals.latestWeek, "W37");
  assert.equal(signals.previousWeek, "W36");
  assert.equal(signals.wow, 3);
  assert.equal(signals.wowPct, 25);
  assert.equal(signals.repeatOffenders.length, 2);
  assert.deepEqual(signals.missingWeeks, ["W38"]);
  assert.ok(signals.managementActions.some((action) => action.id === "repeat"));
  assert.ok(signals.managementActions.some((action) => action.id === "increase"));
  assert.ok(signals.managementActions.some((action) => action.id === "missing"));
});

test("Concessions uses isolated weekly snapshots for the last four weeks", () => {
  const view = read("components/operations/ConcessionsView.jsx");
  const simple = read("components/operations/ConcessionsSimpleView.jsx");
  const data = read("lib/data/concessions.js");

  assert.ok(view.includes("ConcessionsSimpleView"));
  assert.ok(simple.includes("<h1>Concessions</h1>"));
  assert.ok(simple.includes("Clean DNR history from dedicated Associates Concessions snapshots."));
  assert.ok(simple.includes("fetchConcessionSnapshots"));
  assert.ok(simple.includes("buildFourWeekConcessionMatrix"));
  assert.ok(data.includes('from("concessions_weekly_snapshots")'));
  assert.ok(data.includes("latestFourConcessionWeeks"));
});

test("Concessions no longer reads its page data from the mixed operational matrix", () => {
  const view = read("components/operations/ConcessionsView.jsx");
  const simple = read("components/operations/ConcessionsSimpleView.jsx");

  assert.equal(view.includes("ConcessionsMatrix"), false);
  assert.equal(view.includes("buildConcessionsSignals"), false);
  assert.equal(simple.includes("driver_metrics"), false);
  assert.ok(simple.includes("buildFourWeekConcessionMatrix"));
  assert.ok(simple.includes("fetchConcessionSnapshots"));
  assert.ok(simple.includes("fetchLatestConcessionRoster"));
  assert.ok(simple.includes("Driver concessions · last {weeks.length} weeks"));
});

test("IADC Mentor and Concessions use canonical operational modules", () => {
  const legacy = read("components/DirectOperationalViews.jsx");
  const shared = read("components/operations/OperationalShared.jsx");
  const iadc = read("components/operations/IadcView.jsx");
  const mentor = read("components/operations/MentorView.jsx");
  const concessions = read("components/operations/ConcessionsView.jsx");
  const data = read("lib/data/directOperational.js");
  const dashboard = read("components/DashboardClient.jsx");

  assert.equal(legacy.includes("export function DirectIadcView"), false);
  assert.equal(legacy.includes("export function DirectMentorView"), false);
  assert.equal(legacy.includes("export function DirectConcessionsView"), false);
  assert.ok(iadc.includes("export default function IadcView"));
  assert.ok(mentor.includes("export default function MentorView"));
  assert.ok(concessions.includes("export default function ConcessionsView"));
  assert.ok(shared.includes("useOperationalRows"));
  assert.equal(iadc.includes('.from("driver_metrics")'), false);
  assert.equal(mentor.includes('.from("driver_metrics")'), false);
  assert.equal(concessions.includes('.from("driver_metrics")'), false);
  assert.ok(data.includes("export async function fetchDirectOperationalRows"));
  assert.ok(dashboard.includes('./operations/IadcView'));
  assert.ok(dashboard.includes('./operations/MentorView'));
  assert.ok(dashboard.includes('./operations/ConcessionsView'));
});

test("Concessions wrapper stays hook-free and delegates to the source-locked view", () => {
  const concessions = read("components/operations/ConcessionsView.jsx");
  const simple = read("components/operations/ConcessionsSimpleView.jsx");

  assert.equal(concessions.includes("useState("), false);
  assert.equal(concessions.includes("useMemo("), false);
  assert.ok(concessions.includes("<ConcessionsSimpleView"));
  assert.ok(simple.includes("useEffect("));
});

test("site-scoped operational views recover from stale week selections", () => {
  const iadc = read("components/operations/IadcView.jsx");
  const cdf = read("components/customer-feedback/CdfView.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.ok(iadc.includes('availableWeeks.includes(week)?week'));
  assert.ok(cdf.includes("!weeks.includes(week)"));
  assert.equal(
    (dashboard.match(/aria-label="Filter workspace by site"/g) || []).length,
    1
  );
});

test("Performance inherits workspace site scope and recovers stale week filters", () => {
  const performance = read("components/performance/PerformanceView.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.ok(performance.includes('siteFilter = "all"'));
  assert.ok(dashboard.includes('siteFilter={siteFilter}'));
  assert.equal(performance.includes('setSite('), false);
  assert.ok(performance.includes('focusWeek !== "latest"'));
  assert.ok(performance.includes('setFocusWeek("latest")'));
});




test("legacy compatibility files stay thin and cannot regrow into monoliths", () => {
  const directLegacy = read("components/DirectOperationalViews.jsx");
  const operationalLegacy = read("components/OperationalViews.jsx");
  const saasLegacy = read("components/SaasFoundation.jsx");

  assert.ok(directLegacy.length < 1000);
  assert.ok(operationalLegacy.length < 1000);
  assert.ok(saasLegacy.length < 1000);
});

test("product views are split by responsibility", () => {
  const professional = read("components/ProfessionalViews.jsx");
  const performance = read("components/performance/PerformanceView.jsx");
  const drivers = read("components/drivers/DriverDirectoryView.jsx");
  const dashboard = read("components/DashboardClient.jsx");

  assert.ok(professional.includes('from "./performance/PerformanceView"'));
  assert.ok(performance.includes("export default function PerformanceView"));
  assert.ok(drivers.includes("export default function DriverDirectoryView"));
  assert.ok(dashboard.includes('./feedback/DriverFeedbackView'));
  assert.ok(dashboard.includes('case "performance": view = <DriverFeedbackView'));
  assert.ok(dashboard.includes('./drivers/DriverDirectoryView'));
  assert.equal(performance.includes("export function ProConcessionsView"), false);
  assert.equal(performance.includes("export function ProMentorView"), false);
});


test("real DWC/IADC report headers are detected", () => {
  const matrix = [
    ["", "Delivery Misses - DNR Risk", "In-app Delivery Workflow (IADC)"],
    ["Contact Miss", "Not Compliant with Unattended"],
    ["Transporter ID", "DWC %", "IADC %", "Total"],
    ["A123456789", "98.67%", "73.64%", "4"],
  ];

  assert.deepEqual(findIadcHeader(matrix), {
    rowIndex: 2,
    idIndex: 0,
    dwcIndex: 1,
    iadcIndex: 2,
  });
});

test("IADC parser does not invent a DLS2 site fallback", () => {
  const analyzer = read("lib/analyzer.js");
  const html = read("lib/analyzer/html.js");
  const pdf = read("lib/analyzer/pdf.js");
  const core = read("lib/analyzer/core.js");

  assert.equal(analyzer.includes('|| "DLS2"'), false);
  assert.equal(html.includes('|| "DLS2"'), false);
  assert.equal(pdf.includes('|| "DLS2"'), false);
  assert.ok(core.includes("export function inferSiteCode"));
  assert.ok(html.includes("inferSiteCode(fileName"));
  assert.ok(pdf.includes("inferSiteCode(fileName"));
});


test("RC auth and navigation safety rails stay wired", () => {
  const login = read("components/LoginClient.jsx");
  const dashboard = read("components/DashboardClient.jsx");
  const inviteApi = read("app/api/team/invite/route.js");
  const registerInviteApi = read("app/api/auth/register-invite/route.js");
  const accountDeleteApi = read("app/api/account/delete/route.js");
  const adminDeleteApi = read("app/api/admin/accounts/delete/route.js");
  const team = read("components/team/TeamManagementView.jsx");

  assert.ok(login.includes("registerWithInviteToken"));
  assert.ok(login.includes("setInviteToken(\"\")"));
  assert.ok(login.includes("window.history.replaceState"));
  assert.ok(inviteApi.includes("inviteUserByEmail"));
  assert.ok(registerInviteApi.includes("complete_team_invite_signup"));
  assert.ok(accountDeleteApi.includes("deleteMetrixAccount"));
  assert.ok(adminDeleteApi.includes("is_platform_admin"));
  assert.ok(team.includes("transferWorkspaceOwnership"));
  assert.ok(team.includes("setMemberPermissionOverrides"));

  assert.ok(dashboard.includes("window.history.pushState"));
  assert.ok(dashboard.includes("window.addEventListener(\"popstate\""));
  assert.ok(dashboard.includes("syncViewFromHistory"));
  assert.ok(dashboard.includes('params.set("view", id)'));
});


test("Team Access V2 migration is reproducible and RPCs are permission-hardened", () => {
  const migration = read("supabase/migrations/20260920235500_team_access_v2.sql");
  const team = read("components/team/TeamManagementView.jsx");
  assert.ok(migration.includes("create or replace function public.transfer_workspace_ownership"));
  assert.ok(migration.includes("create or replace function public.set_member_permission_overrides"));
  assert.ok(migration.includes("private.has_workspace_permission(p_organization_id,'manage_permissions')"));
  assert.ok(migration.includes("Unsupported permission"));
  assert.ok(migration.includes("revoke execute on function public.set_member_permission_overrides"));
  assert.equal(migration.includes("See live database definitions"), false);
  assert.ok(team.includes("Promise.allSettled"));
  assert.ok(team.includes("canManagePermissions"));
  assert.ok(team.includes("canViewAudit"));
});


test("eMentor reconciliation is idempotent by stable source identity", () => {
  const persistence = read("lib/persistence/identity.js");
  const migration = read("supabase/migrations/20260921155500_dedupe_mentor_daily_reconciliation.sql");
  const mapping = read("components/operations/MentorMappingPanel.jsx");

  assert.ok(persistence.includes('reconciliation_key: reconciliationKey || null'));
  assert.ok(persistence.includes('row.payload?.driver?.mentorHash'));
  assert.ok(persistence.includes('row.payload?.driver?.details?.mentor?.identityKey'));
  assert.ok(persistence.includes('const pendingByKey = new Map()'));
  assert.ok(persistence.includes('.insert(pending)'));

  assert.ok(migration.includes('unmatched_mentor_daily_identity_unique'));
  assert.ok(migration.includes("payload->>'reportDate'"));
  assert.ok(migration.includes('reconciliation_key'));

  assert.ok(mapping.includes('const reconciled = useMemo'));
  assert.ok(mapping.includes('source account'));
});

test("daily eMentor supports multiple source accounts per driver and persistent hide", () => {
  const daily = read("lib/persistence/mentorDaily.js");
  const view = read("components/operations/MentorView.jsx");
  const migration = read("supabase/migrations/20260921154000_mentor_daily_persistent_visibility.sql");

  assert.ok(daily.includes('rowsBySource.set(sourceIdentityKey, row)'));
  assert.ok(daily.includes('organization_id,site,report_date,source_identity_key'));
  assert.ok(view.includes('setMentorDailyVisibility'));
  assert.ok(view.includes('Show hidden rows'));
  assert.ok(view.includes('Restore'));
  assert.ok(migration.includes('set_mentor_daily_visibility'));
  assert.ok(migration.includes('is_hidden'));
});


test("IADC POD and DCR views normalize daily composite week labels", () => {
  const view = read("components/operations/IadcView.jsx");
  assert.ok(view.includes('raw.match(/W\\d+/i)'));
  assert.ok(view.includes('match?match[0].toUpperCase():raw'));
  assert.ok(view.includes('granularity(r)==="daily"&&calendarWeek(r)===selectedWeek'));
});


test("IADC HTML parser returns daily and weekly outputs without nesting", () => {
  const html = read("lib/analyzer/html.js");
  assert.ok(html.includes("const outputs = parseIadcHtml(doc, file.name, period)"));
  assert.ok(html.includes("if (outputs.length) return outputs"));
  assert.ok(html.includes("if (outputs.length) return outputs"));
});


test("POD and DCR aliases cover common percentage headers", () => {
  const definitions = read("lib/analyzer/definitions.js");
  assert.ok(definitions.includes('"pod compliance %"'));
  assert.ok(definitions.includes('"photo on delivery compliance"'));
  assert.ok(definitions.includes('"dcr %"'));
  assert.ok(definitions.includes('"delivery completion rate %"'));
  assert.equal(clean("POD Compliance %"), "pod compliance");
  assert.equal(clean("DCR %"), "dcr");
});


test("IADC direct import stays on the IADC page and rejects invalid files with a centered modal", () => {
  const view = read("components/operations/IadcView.jsx");
  assert.ok(view.includes("Upload IADC Report"));
  assert.ok(view.includes("Choose File"));
  assert.ok(view.includes("Invalid file format"));
  assert.ok(view.includes('role="alertdialog"'));
  assert.ok(view.includes("setImportError"));
  assert.ok(view.includes("onImported?.(result,[file],importSite)"))
  assert.ok(view.includes("savedMetrics||0"));
  assert.equal(view.includes("<th>Band</th>"), false);
  assert.equal(view.includes("bandFilter"), false);
});


test("IADC import is direct, validated, and keeps band out of the table", () => {
  const iadc = read("components/operations/IadcView.jsx");
  assert.ok(iadc.includes('const IADC_ACCEPT=".xlsx,.xls,.html,.htm,.pdf"'));
  assert.ok(iadc.includes("iadcv3-error-modal"));
  assert.ok(iadc.includes("This doesn’t look like a valid Amazon IADC report"));
  assert.equal(iadc.includes("<th>Transporter ID</th>"), false);
  assert.equal(iadc.includes('"Band"'), false);
  assert.equal(iadc.includes('className="iadcv3-charts"'), false);
});


test("analysis preserves daily granularity for IADC persistence and IADC opens imported period", () => {
  const analyzer = read("lib/analyzer.js");
  const iadc = read("components/operations/IadcView.jsx");
  assert.ok(analyzer.includes('granularity: bucket.granularity || "weekly"'));
  assert.ok(iadc.includes('x.includes("iadc-daily")'));
  assert.ok(iadc.includes('x.includes("iadc-weekly")'));
  assert.ok(iadc.includes('setMode(hasDaily?"daily":hasWeekly?"weekly":mode)'));
});


test("concessions ignores unrelated operational rows through the isolated snapshot table", () => {
  const data = read("lib/data/concessions.js");
  const simple = read("components/operations/ConcessionsSimpleView.jsx");
  const persistence = read("lib/persistence/concessions.js");

  assert.ok(data.includes("parseTrustedConcessionsFile"));
  assert.ok(data.includes("concessions_weekly_snapshots"));
  assert.ok(simple.includes("Clean DNR history from dedicated Associates Concessions snapshots."));
  assert.ok(persistence.includes("replaceConcessionSnapshotWeeks"));
  assert.ok(persistence.includes("DSP_Associates_Concessions_"));
});


test("global site selector is the single site scope control for operational pages", () => {
  const dashboard = read("components/DashboardClient.jsx");
  const mentor = read("components/operations/MentorView.jsx");
  const concessions = read("components/operations/ConcessionsSimpleView.jsx");
  const analyst = read("components/intelligence/ExecutiveAnalystV2.jsx");
  const reports = read("components/reports/ReportBuilderV2.jsx");
  const driverScorecards = read("components/scorecards/DriverScorecardsV22.jsx");
  const siteOperations = read("components/sites/SiteOperationsCenter.jsx");

  assert.equal((dashboard.match(/aria-label="Filter workspace by site"/g) || []).length, 1);
  assert.ok(dashboard.includes("SITE_SCOPED_VIEWS"));
  assert.equal(mentor.includes('aria-label="Filter eMentor report by site"'), false);
  assert.equal(concessions.includes("<span>Site</span>"), false);
  assert.equal(analyst.includes("<span>Site</span><select"), false);
  assert.equal(reports.includes("<span>Site</span><select"), false);
  assert.equal(driverScorecards.includes('aria-label="Filter driver scorecards by site"'), false);
  assert.equal(siteOperations.includes("changeSite(value)"), false);
});


test("POD workspace excludes scorecard-only percentages from reject analysis", () => {
  const podView = read("components/operations/PodQualityView.jsx");
  const operational = read("lib/data/directOperational.js");

  assert.ok(operational.includes('if (kind === "pod")'));
  assert.ok(operational.includes('query.contains("raw_data", { pod_detail: {} })'));
  assert.ok(operational.includes("raw_data?.pod_detail"));
  assert.equal(operational.includes("row.pod != null ||"), false);
  assert.ok(podView.includes("Driver-level POD Quality from dedicated Amazon POD reports only."));
  assert.ok(podView.includes("No detailed POD weeks"));
  assert.equal(podView.includes("Clear page"), false);
});


test("Contact Compliance history stays site-scoped and source-locked", () => {
  const view = read("components/operations/CustomerComplianceView.jsx");
  const data = read("lib/data/directOperational.js");
  const metrics = read("lib/persistence/metrics.js");

  assert.ok(view.includes("inferSiteFromFile"));
  assert.ok(view.includes("onImported?.(result,[file],importSite)"));
  assert.ok(data.includes('if (kind === "cc")'));
  assert.ok(data.includes("contact_compliance_detail"));
  assert.ok(metrics.includes("contact_compliance_detail: freshRaw.contact_compliance_detail || oldRaw.contact_compliance_detail || null"));
});

test("Stripe checkout prices are real price IDs, not placeholders", () => {
  const server = read("lib/billing/stripeServer.js");
  assert.equal(/NEW_[A-Z_]+_PRICE_ID/.test(server), false, "Replace NEW_*_PRICE_ID placeholders with live Stripe price IDs");
  assert.ok(server.includes("LEGACY_PRICE_MAP"), "Legacy prices must stay mapped for existing subscribers");
});
