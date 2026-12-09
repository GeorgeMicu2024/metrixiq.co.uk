import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../components/scorecards/DriverScorecardsV22.jsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/scorecards-v22.css", import.meta.url), "utf8");

test("all stations use the same scorecard layout, density and typography", () => {
  assert.doesNotMatch(component, /dzmReadability|scorex3-dzm1-readability/);
  assert.doesNotMatch(styles, /scorex3-dzm1-readability/);
  assert.ok(component.includes('className={`scorex3-root ${tableFocus ? "scorex3-focus-mode" : ""}`}'));
  assert.ok(component.includes('className={`scorex3-table density-${tableDensity} font-${tableFontSize}`}'));
  assert.ok(styles.includes(".scorex3-root .scorex3-table.density-compact .scorex3-driver-row td{height:34px!important}"));
  assert.ok(styles.includes(".scorex3-root .scorex3-table.density-comfortable .scorex3-driver-row td{height:44px!important}"));
});

test("station history and existing inline editors are preserved", () => {
  assert.ok(component.includes('const officialScore = item.site === "DZM1" ? num(item.card?.overall_score) : null;'));
  assert.ok(component.includes('className="scorex3-concession-edit" onClick={() => openConcessionsEditor(row)}'));
  assert.ok(component.includes('onClick={() => openFicoEditor(row)}'));
});
