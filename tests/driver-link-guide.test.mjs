import test from "node:test";
import assert from "node:assert/strict";
import { METRIC_GUIDE, bandText } from "../lib/driverLinks/guide.js";
import { DICTIONARIES, LANGUAGES, pickLanguage } from "../lib/driverLinks/i18n.js";
import { DRIVER_SCORECARD_FORMULA } from "../lib/scorecards/driverScoreFormula.js";

test("driver score guide covers every scored metric with the same max points", () => {
  const formula = Object.fromEntries(DRIVER_SCORECARD_FORMULA.map((m) => [m.key, m.maxPoints]));
  assert.deepEqual(METRIC_GUIDE.map((m) => m.key).sort(), Object.keys(formula).sort());
  for (const m of METRIC_GUIDE) {
    assert.equal(m.max, formula[m.key], m.key);
    const first = m.bands[0];
    assert.equal(first[first[0] === "range" ? 3 : 2], m.max, m.key);
    assert.equal(bandText(first, DICTIONARIES.en).endsWith(m.max + " pts"), true);
  }
});

test("every language has every text and every metric", () => {
  const keys = Object.keys(DICTIONARIES.en).sort();
  assert.equal(LANGUAGES.length, Object.keys(DICTIONARIES).length);
  for (const [code] of LANGUAGES) {
    const dict = DICTIONARIES[code];
    assert.deepEqual(Object.keys(dict).sort(), keys, code);
    assert.deepEqual(Object.keys(dict.status).sort(), Object.keys(DICTIONARIES.en.status).sort(), code);
    assert.deepEqual(Object.keys(dict.band).sort(), Object.keys(DICTIONARIES.en.band).sort(), code);
    for (const m of METRIC_GUIDE) {
      const [name, meaning, improve] = dict.metrics[m.key] || [];
      assert.ok(name && meaning && improve, code + " " + m.key);
      assert.ok(m.bands.every((band) => bandText(band, dict).length > 3), code);
    }
    for (const [name, value] of Object.entries(dict)) {
      if (typeof value === "function") assert.equal(typeof value("W49", 2, 3, "x"), "string", code + " " + name);
    }
  }
});

test("language comes from the link, then the phone, else English", () => {
  assert.equal(pickLanguage("ro"), "ro");
  assert.equal(pickLanguage("", "pl-PL,pl;q=0.9,en;q=0.8"), "pl");
  assert.equal(pickLanguage("xx", "ja-JP"), "en");
  assert.equal(pickLanguage("", "fr-FR"), "fr");
  assert.equal(pickLanguage("ps"), "ps");
  assert.equal(pickLanguage("UR"), "ur");
});

test("trend chart geometry and week labels", async () => {
  const { linePoints, pathFor, weekNumber, weekRange } = await import("../lib/driverLinks/chart.js");
  const { points } = linePoints([40, null, 80], { width: 100, height: 100, min: 0, max: 100 });
  assert.deepEqual(points.map((p) => p.y), [60, null, 20]);
  assert.equal(pathFor(points), "M0 60M100 20");
  assert.equal(weekNumber("W49"), 49);
  assert.equal(weekNumber("2026-W07"), 7);
  assert.equal(weekRange("2026-11-30", "2026-12-06", "en"), "30 Nov – 6 Dec");
  assert.equal(weekRange(null, "2026-12-06", "en"), "30 Nov – 6 Dec");
  assert.match(weekRange("2026-11-30", "2026-12-06", "ps"), /دسمبر/); // Gregorian months, not the Afghan solar calendar
  assert.equal(weekRange(null, null), "");
});
