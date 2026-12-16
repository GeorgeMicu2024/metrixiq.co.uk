import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildDriverLinkScorecard } from "../lib/driverLinks/scorecard.js";
import { LANGUAGES } from "../lib/driverLinks/i18n.js";
import { escalationLabels } from "../lib/driverLinks/escalations.js";
import { driverLinkMessage } from "../lib/driverLinks/message.js";
import { parseScorecardMatrix } from "../lib/analyzer/spreadsheet.js";

const driver = { id: "d1", site: "DZM1" };
const row = (date, ce, extra = {}) => ({
  driver_id: driver.id, site: driver.site, period_end: date,
  week_label: "W" + date, dcr: 100, ce_dpmo: ce, ...extra,
});

test("CE from an imported scorecard is shown unchanged; missing is not zero", () => {
  const parsed = parseScorecardMatrix([
    ["Transporter ID", "Driver Name", "Total Score", "Customer Escalations (CE)"],
    ["A123456789ABCDE", "Test Driver", 90, 3],
  ], "DZM1-Week49-Scorecard.xlsx", "Scorecard");
  const value = parsed.records[0].metrics.ce_dpmo;
  const rows = [
    row("2026-11-22", 0),
    row("2026-11-29", value),
    row("2026-12-06", null),
    row("2026-12-13", 1),
  ];
  const card = buildDriverLinkScorecard(driver, rows);
  assert.equal(card.escalations.selected.value, 1);
  assert.deepEqual(card.escalations.history.map(w => w.value), [1, null, 3, 0]);
  assert.equal(card.escalations.total, 4);
  assert.equal(card.escalations.reportedWeeks, 3);
  assert.equal(card.metrics.find(m => m.key === "ce_dpmo").value, "1");
  const older = buildDriverLinkScorecard(driver, rows, [], "2026-11-29");
  assert.equal(older.escalations.selected.value, 3);
  assert.equal(older.escalations.total, 4);
});

test("CE history ignores daily rows, other sites and duplicate scorecard weeks", () => {
  const card = buildDriverLinkScorecard(driver, [
    row("2026-11-29", 2, { delivered: 850 }),
    row("2026-11-29", 8, { delivered: 100 }),
    row("2026-12-06", 7, { site: "DLS4" }),
    row("2026-12-01", 9, { raw_data: { metric_granularity: "daily" } }),
    row("2026-12-06", 0),
  ]);
  assert.deepEqual(card.escalations.history.map(w => w.value), [0, 2]);
  assert.equal(card.escalations.total, 2);
});

test("all missing CE is unavailable but actual zero is counted", () => {
  const missing = buildDriverLinkScorecard(driver, [row("2026-12-06", null), row("2026-12-13", " ")]);
  assert.equal(missing.escalations.total, null);
  assert.equal(missing.escalations.reportedWeeks, 0);
  assert.equal(missing.escalations.selected.value, null);
  const zero = buildDriverLinkScorecard(driver, [row("2026-12-06", 0)]);
  assert.equal(zero.escalations.total, 0);
  assert.equal(zero.escalations.reportedWeeks, 1);
  assert.equal(buildDriverLinkScorecard(driver).escalations.selected, null);
});

test("CE respects manager corrections and source-backed raw metric fallback", () => {
  const rows = [
    row("2026-12-06", null, { raw_data: { ce_dpmo: 2 } }),
    row("2026-12-13", 3),
  ];
  const card = buildDriverLinkScorecard(driver, rows, [{
    status: "active", driver_id: driver.id, week_label: rows[1].week_label,
    metric_key: "ce_dpmo", override_value: 0,
  }]);
  assert.deepEqual(card.escalations.history.map(w => w.value), [0, 2]);
  assert.equal(card.escalations.total, 2);
});

test("CE history and total cover only the latest twelve distinct weekly rows", () => {
  const rows = Array.from({ length: 15 }, (_, i) =>
    row(new Date(Date.UTC(2026, 8, 6 + i * 7)).toISOString().slice(0, 10), 1));
  const card = buildDriverLinkScorecard(driver, rows);
  assert.equal(card.escalations.history.length, 12);
  assert.equal(card.escalations.reportedWeeks, 12);
  assert.equal(card.escalations.total, 12);
  assert.equal(card.escalations.history.at(-1).key, rows[3].period_end);
});

test("the CE tab is removed from the private link and the share text", () => {
  // CE values from some imports were wrong (rows with 0–1 parcels), so the
  // tab showed escalations drivers never had. CE stays on the Week tab.
  const source = fs.readFileSync("app/d/[token]/page.jsx", "utf8");
  assert.doesNotMatch(source, /\["ce", "CE"/);
  assert.doesNotMatch(source, /<EscalationsView/);
  assert.doesNotMatch(driverLinkMessage("Test Driver", "/d/test"), /CE tab/);
  for (const [lang] of LANGUAGES) {
    const copy = escalationLabels(lang);
    assert.ok(copy.total && copy.reportedWeeks && copy.note, lang);
    if (lang !== "en") assert.notEqual(copy.note, escalationLabels("en").note, lang);
  }
});
