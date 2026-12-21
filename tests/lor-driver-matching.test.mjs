import test from "node:test";
import assert from "node:assert/strict";
import { buildLorDriverNames, collectLorTransporterIds } from "../lib/lor/driverMatching.mjs";

test("CHECK LOR links cross-station and unassigned-site drivers using their TRID", () => {
  const scorecardDrivers = [{ id: "A1TESTDRIVER19", name: "Old scorecard name", site: "DLS2" }];
  const masterDrivers = [
    { trid: "A1TESTDRIVER19", full_name: "Sample Driver Nineteen", site: null },
    { trid: "A1TESTDRIVE20", full_name: "Sample Driver Twenty", site: null },
    { trid: "A1TESTDRIVE13", full_name: "Sample Driver Thirteen", site: "DZM1" },
  ];
  const lookup = buildLorDriverNames(scorecardDrivers, masterDrivers);
  assert.equal(lookup.get("A1TESTDRIVER19"), "Sample Driver Nineteen");
  assert.equal(lookup.get("A1TESTDRIVE20"), "Sample Driver Twenty");
  assert.equal(lookup.get("A1TESTDRIVE13"), "Sample Driver Thirteen");
});

test("collects distinct IDs across Amazon risk and package exports", () => {
  const risk = [{ trid: " a1testdrive20 " }, { trid: "A1TESTDRIVER19" }];
  const packages = [{ trid: "UNASSIGNED" }, { trid: "A1TESTDRIVE20" }, { trid: "A1TESTDRIVE13" }];
  assert.deepEqual(collectLorTransporterIds(risk, packages, row => row.trid), [
    "A1TESTDRIVE20", "A1TESTDRIVER19", "A1TESTDRIVE13",
  ]);
});
