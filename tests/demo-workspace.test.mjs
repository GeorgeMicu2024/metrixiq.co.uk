import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEMO_FILE_PREFIX,
  DEMO_SITE,
  DEMO_TRACKING_PREFIX,
  buildDemoFiles,
  demoFeedbackRows,
  demoSiteScorecards,
  demoWeeks,
  isDemoTrid,
} from "../lib/demo/demoWorkspace.js";
import { parseGenericMatrix } from "../lib/analyzer/spreadsheet.js";
import { inferPeriod, inferSiteCode, normalizeSiteCode, riskFor, numeric } from "../lib/analyzer/core.js";
import { isValidTrid } from "../lib/identity.js";

const NOW = new Date("2026-12-05T12:00:00Z");

function parseScorecard(file) {
  const rows = JSON.parse(file.text).drivers;
  const headers = Object.keys(rows[0]);
  return parseGenericMatrix([headers, ...rows.map((row) => headers.map((key) => row[key]))], file.name, "drivers");
}

test("sample data covers the last six finished weeks", () => {
  const weeks = demoWeeks(NOW);
  assert.deepEqual(weeks.map((week) => week.weekLabel), ["W43", "W44", "W45", "W46", "W47", "W48"]);
  const january = demoWeeks(new Date("2027-01-06T12:00:00Z"));
  assert.equal(january.at(-1).weekLabel, "W53");
  assert.equal(january.at(-1).year, 2026);
});

test("every sample file is marked and maps to its week and station", () => {
  const { weeks, files } = buildDemoFiles(NOW);
  assert.equal(files.length, weeks.length * 2);
  for (const file of files) {
    assert.ok(file.name.startsWith(DEMO_FILE_PREFIX));
    assert.equal(inferSiteCode(file.name), DEMO_SITE);
    assert.ok(weeks.some((week) => week.key === inferPeriod(file.name).key), file.name);
  }
  // The heatmap only accepts three letters and a digit as a station code.
  assert.match(DEMO_SITE, /^[A-Z]{3}\d{1,2}$/);
  assert.equal(normalizeSiteCode(DEMO_SITE), DEMO_SITE);
  assert.deepEqual(buildDemoFiles(NOW), buildDemoFiles(NOW));
});

test("the weekly scorecard is read as 24 named drivers with clean metrics", () => {
  const { files } = buildDemoFiles(NOW);
  const parsed = parseScorecard(files[0]);
  assert.equal(parsed.identities.length, 24);
  assert.equal(parsed.records.length, 24);
  for (const identity of parsed.identities) {
    assert.ok(isValidTrid(identity.trid));
    assert.ok(isDemoTrid(identity.trid));
    assert.equal(identity.site, DEMO_SITE);
  }
  const keys = Object.keys(parsed.records[0].metrics).sort();
  assert.deepEqual(keys, ["cc", "cdf_dpmo", "ce_dpmo", "concessions", "dcr", "delivered", "dsc_dpmo", "lor", "mentor_score", "pod", "psb", "scorecard_score"]);
  const risks = parsed.records.map((record) => riskFor(record.metrics));
  assert.ok(risks.filter((risk) => risk === "Low").length >= 12, "most sample drivers are fine");
  assert.ok(risks.includes("High"), "some sample drivers need coaching");
});

test("customer feedback has real LS6 postcodes, concessions and demo tracking IDs", () => {
  const weeks = demoWeeks(NOW);
  const rows = weeks.flatMap((week, index) => demoFeedbackRows(week, index));
  assert.ok(rows.length > 40);
  assert.ok(rows.every((row) => row.trackingId.startsWith(DEMO_TRACKING_PREFIX)));
  assert.ok(rows.every((row) => /^LS6 \d[A-Z]{2}$/.test(row.postalCode)));
  assert.ok(rows.filter((row) => row.dnrConcession === "Yes").length > 15);
  assert.equal(new Set(rows.map((row) => row.trackingId)).size, rows.length);
  const html = buildDemoFiles(NOW).files[1].text;
  assert.match(html, /section data-tab="negative_feedback_tracking_ids"/);
  assert.match(html, /DNR Concession/);
});

test("site scorecards point at the sample scorecard files", () => {
  const weeks = demoWeeks(NOW);
  const cards = demoSiteScorecards(weeks);
  const names = new Set(buildDemoFiles(NOW).files.map((file) => file.name));
  assert.equal(cards.length, weeks.length);
  for (const card of cards) {
    assert.ok(names.has(card.sourceFile));
    assert.equal(card.site, DEMO_SITE);
    assert.ok(card.overallScore > 0 && card.overallScore <= 100);
  }
});

test("removing sample data only touches marked rows and runs on the server", () => {
  const remove = fs.readFileSync(new URL("../lib/demo/demoData.js", import.meta.url), "utf8");
  assert.match(remove, /like\("tracking_id", DEMO_TRACKING_PREFIX \+ "%"\)/);
  assert.match(remove, /like\("trid", DEMO_TRID_PREFIX \+ "%"\)/);
  assert.match(remove, /like\("file_name", DEMO_FILE_PREFIX \+ "%"\)/);
  assert.match(remove, /like\("source_file", DEMO_FILE_PREFIX \+ "%"\)/);
  for (const match of remove.matchAll(/\.delete\(\)([^;]*);/g)) {
    assert.match(match[1], /eq\("organization_id", organizationId\)/, "every delete is limited to one workspace");
  }
  const route = fs.readFileSync(new URL("../app/api/demo-data/route.js", import.meta.url), "utf8");
  assert.match(route, /auth\.getUser\(token\)/);
  assert.match(route, /created_by === user\.id/);
});


test("all sample FICO scores and site averages respect the 850 ceiling", () => {
  for (const now of [NOW, new Date("2027-01-06T12:00:00Z")]) {
    const {weeks,files}=buildDemoFiles(now);
    for(const file of files.filter(f=>f.type==="application/json")) {
      for(const row of JSON.parse(file.text).drivers) assert.ok(row["FICO Score"]>=0 && row["FICO Score"]<=850);
    }
    for(const card of demoSiteScorecards(weeks)) assert.ok(card.metrics.mentor_score.value<=850);
  }
});


test("FICO inputs reject invalid values without fabricating an imported score",()=>{
  for(const key of ["mentor_score","fico","ementor"]){assert.equal(numeric(850,key),850);assert.equal(numeric(851,key),null);assert.equal(numeric(882,key),null);assert.equal(numeric(-1,key),null);}
});
