import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Station-specific DZM1 desktop styles were removed when the driver scorecard
// layout was unified across stations (a3012dc). The shared badge colours stay.
const css = readFileSync(new URL("../app/scorecards-v22.css", import.meta.url), "utf8");

test("driver scorecards use one shared layout without DZM1-only overrides", () => {
  assert.equal(css.includes("scorex3-dzm1-readability"), false);
});

test("concession warning colours remain distinct for zero, active and high counts", () => {
  for (const tone of ["zero", "active", "high"]) {
    assert.match(css, new RegExp(`scorex3-concession-badge\\.${tone}\\{`));
  }
});
