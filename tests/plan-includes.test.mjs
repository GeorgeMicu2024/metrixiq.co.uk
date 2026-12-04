import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PLAN_CATALOG, PLAN_INCLUDES, planIncludes } from "../lib/config/plans.js";
import { NAV_MIN_PLAN } from "../lib/permissions/navigation.js";

test("pricing 'what each plan includes' matches what the app really unlocks", () => {
  for (const row of PLAN_INCLUDES) {
    for (const id of row.navIds) {
      assert.equal(NAV_MIN_PLAN[id], row.minPlan, `${id} is ${NAV_MIN_PLAN[id]} in the app but ${row.minPlan} on the pricing page`);
    }
  }
});

test("higher plans include everything lower plans include", () => {
  for (const row of PLAN_INCLUDES) {
    const flags = PLAN_CATALOG.map((plan) => planIncludes(plan.key, row));
    assert.deepEqual(flags, [...flags].sort((a, b) => Number(a) - Number(b)), row.label);
  }
  assert.ok(fs.readFileSync(new URL("../app/pricing/page.jsx", import.meta.url), "utf8").includes('id="whats-included"'));
});
