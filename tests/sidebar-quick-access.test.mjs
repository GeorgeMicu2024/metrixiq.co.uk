import test from "node:test";
import assert from "node:assert/strict";
import { NAV_GROUPS, MAIN_NAV_LABEL, sidebarPresentation } from "../components/dashboard/navigation.js";
import { NAV_MIN_PLAN, canAccessNav } from "../lib/permissions/navigation.js";

const ids = rows => rows.map(([id]) => id);
const main = NAV_GROUPS.find(g => g.label === MAIN_NAV_LABEL).items;

test("MAIN keeps a short list of everyday pages and everything else goes under More", () => {
  assert.equal(NAV_GROUPS[0].label, MAIN_NAV_LABEL);
  assert.ok(main.length <= 12, "MAIN must stay short");
  assert.deepEqual(ids(main), ["dashboard","daily-dispatch","driver-scorecards","performance","driver-links","site-scorecards","check-lor","ndnr","check-mentor","coaching","drivers","imports"]);
  const all = ids(NAV_GROUPS.flatMap(g => g.items));
  assert.equal(new Set(all).size, all.length, "Each page appears once");
  for (const id of Object.keys(NAV_MIN_PLAN).filter(id => !["manager-control","automation","mobile-manager","site-operations"].includes(id))) {
    assert.ok(all.includes(id), "Page missing from the menu: " + id);
  }
});

test("More starts closed and opens every other group in order", () => {
  const closed = sidebarPresentation(NAV_GROUPS, false, "dashboard");
  assert.deepEqual(closed.main, main);
  assert.deepEqual(closed.more, []);
  assert.equal(closed.pinnedActive, null);
  assert.equal(closed.moreCount, NAV_GROUPS.slice(1).reduce((n, g) => n + g.items.length, 0));
  const open = sidebarPresentation(NAV_GROUPS, true, "dashboard");
  assert.deepEqual(open.more.map(g => g.label), NAV_GROUPS.slice(1).map(g => g.label));
});

test("A page under More that is open stays visible while More is closed", () => {
  const result = sidebarPresentation(NAV_GROUPS, false, "concession-heatmap");
  assert.deepEqual(result.pinnedActive, ["concession-heatmap", "Concessions Heatmap"]);
  assert.equal(sidebarPresentation(NAV_GROUPS, true, "concession-heatmap").pinnedActive, null);
  assert.equal(sidebarPresentation(NAV_GROUPS, false, "ndnr").pinnedActive, null);
});

test("Disclosure cannot introduce pages the user may not open", () => {
  const allowed = [{ label: MAIN_NAV_LABEL, items: [["dashboard","Home"]] }, { label: "ADMINISTRATION", items: [] }];
  const result = sidebarPresentation(allowed, true, "admin");
  assert.deepEqual(result.main, [["dashboard","Home"]]);
  assert.deepEqual(result.more, []);
  assert.equal(result.moreCount, 0);
  assert.equal(result.pinnedActive, null);
});

test("Concessions Heatmap direct link preserves CDF access", () => {
  const group = NAV_GROUPS.find(g => g.label === "QUALITY & COMPLIANCE");
  assert.ok(group.items.some(([id,label]) => id === "concession-heatmap" && label === "Concessions Heatmap"));
  for (const plan of ["free","pro","business","full"]) for (const allowed of [true,false]) {
    const args = [{effective_plan:plan},false,"viewer",{view_driver_data:allowed}];
    assert.equal(canAccessNav("concession-heatmap",...args),canAccessNav("cdf",...args));
  }
  assert.equal(canAccessNav("concession-heatmap",{effective_plan:"free"},true),true);
});
