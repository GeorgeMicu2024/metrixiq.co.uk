import test from "node:test";
import assert from "node:assert/strict";
import { NAV_GROUPS, quickAccessPresentation } from "../components/dashboard/navigation.js";
const items = NAV_GROUPS.find(g => g.label === "QUICK ACCESS").items;
const ids = rows => rows.map(([id]) => id);
test("Quick access initially exposes five primary shortcuts in original order", () => {
  const result = quickAccessPresentation(items, false, "dashboard");
  assert.deepEqual(ids(result.displayed), ["dashboard","daily-dispatch","site-scorecards","driver-scorecards","intelligence"]);
  assert.equal(result.hasExtra, true);
});
test("Expanding restores every authorized shortcut in original order", () => {
  assert.deepEqual(quickAccessPresentation(items,true,"dashboard").displayed, items);
  assert.equal(new Set(ids(items)).size, items.length);
});
test("An active secondary shortcut stays visible when collapsed", () => {
  for (const id of ["check-lor","ndnr","check-mentor","performance"]) {
    const result = quickAccessPresentation(items,false,id);
    assert.equal(result.displayed.length,6);
    assert.ok(ids(result.displayed).includes(id));
  }
});
test("Disclosure cannot introduce unauthorized shortcuts", () => {
  const allowed = items.filter(([id]) => ["dashboard","check-lor"].includes(id));
  assert.deepEqual(ids(quickAccessPresentation(allowed,false,"admin").displayed),["dashboard"]);
  assert.deepEqual(quickAccessPresentation(allowed,true,"admin").displayed,allowed);
  assert.equal(quickAccessPresentation(allowed,false,"check-lor").hasExtra,false);
  assert.deepEqual(quickAccessPresentation([],true,"admin"),{displayed:[],hasExtra:false});
});
