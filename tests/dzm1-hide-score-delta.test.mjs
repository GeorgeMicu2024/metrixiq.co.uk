import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const jsx = readFileSync(new URL("../components/scorecards/DriverScorecardsV22.jsx", import.meta.url), "utf8");

test("the original score and score breakdown remain functional", () => {
  assert.match(jsx, /<b>\{formatDriverScore\(row\.displayScore\)\}<\/b>/);
  assert.match(jsx, /onClick=\{\(\) => setBreakdownRow\(row\)\}/);
  assert.match(jsx, /scoreDeltaLabel\(row\.scoreDelta\)/);
});
