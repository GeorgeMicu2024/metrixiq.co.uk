import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Dashboard calendar only updates when the displayed date changes", () => {
  const source = fs.readFileSync("components/DashboardClient.jsx", "utf8");
  assert.match(source, /previous\.toDateString\(\) === next\.toDateString\(\)/);
  assert.match(source, /setInterval\(syncDate, 60000\)/);
  assert.doesNotMatch(source, /setInterval\(\(\) => setNow\(new Date\(\)\), 1000\)/);
});

test("Large dashboard modules are loaded only on demand", () => {
  const source = fs.readFileSync("components/DashboardClient.jsx", "utf8");
  for (const name of ["ImportCenterV2", "WavePlanView", "ExecutiveAnalystV2", "ReportBuilderV2", "EvidenceIncidentCenter", "PortfolioDashboard", "ReliabilityCenter"]) {
    assert.ok(source.includes("const " + name + " = dynamic(() => import("), name);
    assert.ok(!source.includes("import " + name + " from "), name);
  }
});

test("Background notification regeneration pauses when hidden and cannot overlap", () => {
  const source = fs.readFileSync("components/notifications/NotificationsCenterV2.jsx", "utf8");
  assert.match(source, /if\(cancelled \|\| inFlight \|\| document\.visibilityState !== "visible"\)return/);
  assert.match(source, /finally\{inFlight=false;\}/);
  assert.match(source, /5\*60\*1000/);
});
