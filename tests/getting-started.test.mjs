import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildGettingStartedSteps, normalizeGettingStarted, shouldShowGettingStarted } from "../lib/onboarding/gettingStarted.js";

const all = () => true;

test("new workspace sees the import step first and nothing done", () => {
  const steps = buildGettingStartedSteps({ canOpen: all });
  assert.equal(steps[0].id, "import");
  assert.deepEqual(steps.map((s) => s.id), ["import", "drivers", "scorecards", "coaching", "team"]);
  assert.equal(steps.filter((s) => s.done).length, 0);
  assert.equal(shouldShowGettingStarted({}, steps), true);
});

test("free workspace is pointed to plans instead of pages it cannot open", () => {
  const free = (id) => ["dashboard", "drivers", "driver-master", "billing"].includes(id);
  const steps = buildGettingStartedSteps({ canOpen: free });
  assert.deepEqual(steps.map((s) => s.id), ["unlock", "drivers"]);
  assert.equal(steps[0].target, "billing");
});

test("steps tick off from real data and visits, and the card hides when done or dismissed", () => {
  const visited = { drivers: true, scorecards: true, coaching: true, team: true };
  const steps = buildGettingStartedSteps({ hasReports: true, driverCount: 12, canOpen: all, visited });
  assert.ok(steps.every((s) => s.done));
  assert.equal(shouldShowGettingStarted({ visited }, steps), false);
  const open = buildGettingStartedSteps({ canOpen: all });
  assert.equal(shouldShowGettingStarted({ dismissed: true }, open), false);
});

test("saved state is cleaned before use", () => {
  assert.deepEqual(normalizeGettingStarted(null), { dismissed: false, visited: {} });
  assert.deepEqual(normalizeGettingStarted({ dismissed: 1, visited: { team: true, x: "yes" } }), { dismissed: true, visited: { team: true } });
});

test("First steps are accessible in Settings, not displayed on Home", () => {
  const home = fs.readFileSync(new URL("../components/dashboard/HomeView.jsx", import.meta.url), "utf8");
  const settings = fs.readFileSync(new URL("../components/account/AccountSettingsView.jsx", import.meta.url), "utf8");
  const dashboard = fs.readFileSync(new URL("../components/DashboardClient.jsx", import.meta.url), "utf8");
  assert.ok(!home.includes("<GettingStarted "));
  assert.ok(settings.includes("<GettingStarted {...gettingStarted} dedicated"));
  assert.match(dashboard, /case "settings": view = <AccountSettingsView[^>]*gettingStarted=/);
});
