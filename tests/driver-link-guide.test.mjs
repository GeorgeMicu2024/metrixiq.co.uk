import test from "node:test";
import assert from "node:assert/strict";
import { METRIC_GUIDE } from "../lib/driverLinks/guide.js";
import { DRIVER_SCORECARD_FORMULA } from "../lib/scorecards/driverScoreFormula.js";

test("driver score guide covers every scored metric with the same max points", () => {
  const formula = Object.fromEntries(DRIVER_SCORECARD_FORMULA.map((m) => [m.key, m.maxPoints]));
  assert.deepEqual(METRIC_GUIDE.map((m) => m.key).sort(), Object.keys(formula).sort());
  for (const m of METRIC_GUIDE) {
    assert.equal(m.max, formula[m.key], m.key);
    assert.ok(m.meaning && m.improve && m.bands.length >= 2, m.key);
    assert.match(m.bands[0], new RegExp(m.max + " pts$"), m.key);
  }
  assert.equal(DRIVER_SCORECARD_FORMULA.reduce((s, m) => s + m.maxPoints, 0), 100);
});
