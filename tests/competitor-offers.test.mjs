import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TRIAL_DAYS, STARTER_TEAM_SEATS, PLAN_INCLUDES, planIncludesLabel, teamSeatLimit, nonScorecardFiles, freeImportMessage } from "../lib/config/plans.js";
import { NAV_MIN_PLAN } from "../lib/permissions/navigation.js";
import { FOUNDING_OFFER, SWITCH_OFFER, offerLive, stationCostComparison } from "../lib/config/marketing.js";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("trial is 30 days in the app and in the database function", () => {
  assert.equal(TRIAL_DAYS, 30);
  const sql = read("supabase/migrations/20261205170000_trial_30_days_and_team_seats.sql");
  assert.match(sql, /v_end := now\(\) \+ interval '30 days'/);
  for (const file of ["components/Landing.jsx", "components/LandingPricing.jsx", "components/LandingAuth.jsx", "components/saas/PlanOnboardingView.jsx", "components/billing/BillingProView.jsx", "app/pricing/page.jsx"]) {
    assert.doesNotMatch(read(file), /\b7[- ](day|Day|DAY)/, file + " still mentions a 7-day trial");
  }
});

test("Free plan can upload the scorecard and see scorecards; Starter gets team access", () => {
  for (const id of ["imports", "site-scorecards", "driver-scorecards"]) assert.equal(NAV_MIN_PLAN[id], "free", id);
  assert.equal(NAV_MIN_PLAN.team, "pro");
  assert.equal(NAV_MIN_PLAN["data-quality"], "pro");
  const team = PLAN_INCLUDES.find((row) => row.navIds.includes("team"));
  assert.equal(planIncludesLabel("free", team), "—");
  assert.equal(planIncludesLabel("pro", team), `${STARTER_TEAM_SEATS} people`);
  assert.equal(planIncludesLabel("business", team), "Unlimited");
  assert.deepEqual(["free", "pro", "business", "full"].map(teamSeatLimit), [0, 2, null, null]);
  assert.match(read("supabase/migrations/20261205170000_trial_30_days_and_team_seats.sql"), /o\.plan = 'pro' then 2/);
});

test("Free import accepts scorecards only", () => {
  const analysis = { fileResults: [
    { name: "DLS2_Week48_Scorecard.pdf", recognized: true, reportType: "scorecard" },
    { name: "scorecard.xlsx", recognized: true, reportType: "scorecard_spreadsheet" },
    { name: "CDF.html", recognized: true, reportType: "cdf" },
    { name: "mixed.xlsx", recognized: true, reportType: "scorecard_spreadsheet, pod" },
    { name: "notes.txt", recognized: false, reportType: "unknown" },
  ] };
  assert.deepEqual(nonScorecardFiles(analysis), ["CDF.html", "mixed.xlsx"]);
  assert.match(freeImportMessage(["CDF.html"]), /CDF\.html.*Starter/);
  const ui = read("components/imports/ImportCenterV2.jsx");
  assert.ok(ui.includes("scorecardOnly"));
  assert.ok(read("components/DashboardClient.jsx").includes("scorecardOnly={"));
});

test("offers stay hidden until a Stripe code is set, and the calculator adds up", () => {
  assert.equal(offerLive({ code: "" }), false);
  assert.equal(offerLive({ code: "FOUNDING20" }), true);
  assert.equal(offerLive({ code: "bad code!" }), false);
  assert.equal(typeof offerLive(FOUNDING_OFFER), "boolean");
  assert.equal(typeof offerLive(SWITCH_OFFER), "boolean");
  const c = stationCostComparison(3, { flat: 149 });
  assert.deepEqual([c.perStationLow, c.perStationHigh, c.saveLow, c.saveHigh], [255, 1020, 106, 871]);
  assert.equal(stationCostComparison(1, { flat: 149 }).saveLow, 0);
  assert.equal(stationCostComparison("abc").stations, 1);
  assert.equal(stationCostComparison(500).stations, 50);
  assert.ok(read("app/pricing/page.jsx").includes("<PricingOffers"));
  assert.ok(read("components/Landing.jsx").includes("<PricingOffers"));
  assert.ok(read("app/contact/page.jsx").includes('id="setup"'));
  assert.match(read("app/terms/page.jsx"), /Money-back guarantee/);
});
