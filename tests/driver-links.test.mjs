import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { signDriverLink, verifyDriverLink, driverLinkPath } from "../lib/driverLinks/token.js";
import { buildDriverLinkScorecard, weeklyRowsForDriver, formatDriverMetric } from "../lib/driverLinks/scorecard.js";

const KEY = "test-secret";
const ID = "3f2c8a10-5b7e-4c1d-9a2b-6e8f0d1c2b3a";

test("driver link token round-trips and rejects tampering", () => {
  const token = signDriverLink(ID, KEY);
  assert.match(token, /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{24}$/);
  assert.equal(verifyDriverLink(token, KEY), ID);
  assert.equal(verifyDriverLink(token, "other-secret"), null);
  const [id, sig] = token.split(".");
  assert.equal(verifyDriverLink(id + "." + (sig[0] === "A" ? "B" : "A") + sig.slice(1), KEY), null);
  assert.equal(verifyDriverLink(signDriverLink("3f2c8a10-5b7e-4c1d-9a2b-6e8f0d1c2b3b", KEY).split(".")[0] + "." + sig, KEY), null);
  assert.equal(verifyDriverLink("", KEY), null);
  assert.equal(verifyDriverLink("abc", KEY), null);
  assert.equal(verifyDriverLink(token + ".x", KEY), null);
  assert.equal(driverLinkPath(ID, KEY), "/d/" + token);
});

const driver = { id: "d1", site: "DLS2" };
const week = (period_end, values = {}, extra = {}) => ({
  driver_id: "d1", site: "DLS2", period_end, week_label: "Week " + period_end.slice(5, 7) + period_end.slice(8), created_at: period_end + "T10:00:00Z",
  mentor_score: 850, dcr: 99.95, dsc_dpmo: 300, lor: 0, pod: 99.995, cc: 99.95, ce_dpmo: 0, cdf_dpmo: 3000, psb: 0, ...values, ...extra,
});

test("weekly rows skip daily rows and other sites, keep the most complete row per week", () => {
  const rows = weeklyRowsForDriver(driver, [
    week("2026-11-22"),
    week("2026-11-29", { dcr: null, pod: null }),
    week("2026-11-29", {}, { created_at: "2026-11-29T09:00:00Z" }),
    week("2026-12-01", {}, { raw_data: { metric_granularity: "daily" } }),
    week("2026-12-06", {}, { site: "DLS4" }),
  ]);
  assert.deepEqual(rows.map((row) => row.period_end), ["2026-11-22", "2026-11-29"]);
  assert.equal(rows[1].dcr, 99.95);
});

test("driver with no home site gets the station where they delivered most parcels that week", () => {
  const rows = weeklyRowsForDriver({ id: "d1", site: null }, [
    week("2026-12-13", { dcr: 97.84, dsc_dpmo: 1299, cdf_dpmo: 9091, cc: 98.1, delivered: 770 }, { site: "DZM1", created_at: "2026-12-08T17:40:50Z" }),
    week("2026-12-13", { dcr: 100, dsc_dpmo: 0, cdf_dpmo: 24590, cc: 100, delivered: 122 }, { site: "DLS4", created_at: "2026-12-11T12:49:10Z" }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].site, "DZM1");
  assert.equal(rows[0].dcr, 97.84);
  const card = buildDriverLinkScorecard({ id: "d1", site: null }, [
    week("2026-12-13", { mentor_score: null, dcr: 97.84, dsc_dpmo: 1299, pod: 99.8, cc: 98.1, cdf_dpmo: 9091, delivered: 770 }, { site: "DZM1", created_at: "2026-12-08T17:40:50Z" }),
    week("2026-12-13", { mentor_score: null, dcr: 100, dsc_dpmo: 0, pod: 100, cc: 100, cdf_dpmo: 24590, delivered: 122 }, { site: "DLS4", created_at: "2026-12-11T12:49:10Z" }),
  ]);
  assert.equal(card.metrics.find((m) => m.key === "dcr").value, "97.84%");
  assert.equal(card.metrics.find((m) => m.key === "cdf_dpmo").value, "9,091");
});

test("the driver's own site still wins over a busier station", () => {
  const rows = weeklyRowsForDriver({ id: "d1", site: "DLS2" }, [
    week("2026-12-13", { delivered: 900 }, { site: null }),
    week("2026-12-13", { delivered: 100 }, { site: "DLS2" }),
  ]);
  assert.equal(rows[0].site, "DLS2");
});

test("driver scorecard shows score, metrics, losses and trend", () => {
  const card = buildDriverLinkScorecard(driver, [
    week("2026-11-22"),
    week("2026-11-29", { mentor_score: 790, pod: 97.5 }),
  ]);
  assert.equal(card.weekLabel, "Week 1129");
  assert.equal(card.trend.length, 2);
  assert.ok(card.score < card.trend[0].score);
  assert.equal(card.metrics.length, 9);
  assert.equal(card.metrics.find((m) => m.key === "fico").status, "warn");
  assert.equal(card.metrics.find((m) => m.key === "dcr").status, "good");
  assert.equal(card.summary.losses[0].key, "fico");
  assert.ok(card.summary.losses.every((item) => item.lost > 0));
});

test("driver scorecard applies active manager overrides", () => {
  const card = buildDriverLinkScorecard(driver, [week("2026-11-29", { mentor_score: 700 })], [
    { status: "active", driver_id: "d1", week_label: "Week 1129", metric_key: "mentor_score", override_value: 850 },
  ]);
  assert.equal(card.metrics.find((m) => m.key === "fico").value, "850");
});

test("driver scorecard skips newer weeks that have no scorecard data", () => {
  const empty = Object.fromEntries(["mentor_score", "dcr", "dsc_dpmo", "lor", "pod", "cc", "ce_dpmo", "cdf_dpmo", "psb"].map((k) => [k, null]));
  const card = buildDriverLinkScorecard({ id: "d1", site: "" }, [
    week("2026-11-29", { mentor_score: 820 }),
    week("2026-12-13", { ...empty, concessions: 2 }),
  ]);
  assert.equal(card.weekLabel, "Week 1129");
  assert.notEqual(card.tier, "Unrated");
  assert.equal(card.metrics.find((m) => m.key === "fico").value, "820");
});

test("driver can pick an older week and gets a plain explanation", () => {
  const rows = [week("2026-11-22", { mentor_score: 790, pod: 97.5 }), week("2026-11-29")];
  const latest = buildDriverLinkScorecard(driver, rows);
  assert.equal(latest.isLatest, true);
  assert.deepEqual(latest.weekOptions.map((w) => w.key), ["2026-11-29", "2026-11-22"]);
  const older = buildDriverLinkScorecard(driver, rows, [], "2026-11-22");
  assert.equal(older.selectedKey, "2026-11-22");
  assert.equal(older.isLatest, false);
  assert.equal(older.trend.length, 1);
  assert.ok(older.summary.losses.length >= 2);
  const fico = older.metrics.find((m) => m.key === "fico");
  assert.ok(fico.lost > 0);
  assert.equal(fico.value, "790");
  assert.deepEqual(fico.next, { target: "FICO ≥ 800", gain: 3 });
  assert.equal(fico.fullTarget, "FICO ≥ 849");
  const cdf = older.metrics.find((m) => m.key === "cdf_dpmo");
  assert.equal(cdf.next, null);
  assert.equal(cdf.fullTarget, "CDF ≤ 2,500");
  assert.equal(buildDriverLinkScorecard(driver, rows, [], "nope").selectedKey, "2026-11-29");
});

test("empty driver gives an empty scorecard", () => {
  const card = buildDriverLinkScorecard(driver, []);
  assert.equal(card.weekLabel, null);
  assert.deepEqual(card.metrics, []);
});

test("metric formatting", () => {
  assert.equal(formatDriverMetric(0.9985, "percent"), "99.85%");
  assert.equal(formatDriverMetric(99.5, "percent"), "99.50%");
  assert.equal(formatDriverMetric(null, "dpmo"), "—");
  assert.equal(formatDriverMetric(812.4, "score"), "812");
  assert.equal(formatDriverMetric(9091, "dpmo"), "9,091");
  assert.equal(formatDriverMetric(764, "dpmo"), "764");
});

test("driver link pages are private and wired into the app", () => {
  const config = fs.readFileSync("next.config.mjs", "utf8");
  assert.ok(config.includes('source: "/d/:path*"'));
  assert.ok(config.includes('"no-referrer"'));
  assert.ok(fs.readFileSync("app/robots.js", "utf8").includes('"/d/"'));
  const page = fs.readFileSync("app/d/[token]/page.jsx", "utf8");
  assert.ok(page.includes("index: false"));
  assert.ok(!/metadata[\s\S]{0,400}driver\.name/.test(page));
  assert.ok(fs.readFileSync("components/DeferredGoogleAnalytics.jsx", "utf8").includes('startsWith("/d/")'));
  assert.ok(fs.readFileSync("components/drivers/Driver360V2.jsx", "utf8").includes("<DriverLinkPanel"));
  assert.ok(fs.readFileSync("components/feedback/DriverFeedbackView.jsx", "utf8").includes("<DriverLinkPanel"));
  const server = fs.readFileSync("lib/driverLinks/server.js", "utf8");
  assert.ok(server.includes("authoriseManager"));
  assert.ok(fs.readFileSync("app/api/driver-links/route.js", "utf8").match(/authoriseManager\(/g).length >= 3);
});

test("trend table uses real measured weeks and the latest losses",()=>{
 const rows=[week("2026-10-25",{psb:0}),week("2026-11-01",{psb:1}),week("2026-11-08",{psb:0}),week("2026-11-15",{psb:1}),week("2026-11-22",{psb:0}),week("2026-11-29",{psb:0,dsc_dpmo:900,cdf_dpmo:6000,pod:null})];
 const card=buildDriverLinkScorecard(driver,rows);
 assert.equal(card.trendTable.weeks.length,6);
 assert.equal(card.metrics.find(x=>x.key==="psb").points,7);
 assert.equal(card.trendTable.metrics.find(x=>x.key==="psb").cells.filter(c=>c.status==="bad").length,2);
 assert.equal(card.metrics.find(x=>x.key==="dsc_dpmo").lost,11);
 assert.equal(card.metrics.find(x=>x.key==="cdf_dpmo").fullTarget,"CDF ≤ 2,500");
 assert.equal(card.metrics.find(x=>x.key==="pod").status,"missing");
 assert.equal(card.metrics.find(x=>x.key==="pod").lost,0);
 assert.equal(card.trendTable.weeks.at(-1).score,card.score);
});

test("driver links expire 24 hours after they are made", async () => {
  const { isLinkExpired, linkExpiresAt, DRIVER_LINK_TTL_MS } = await import("../lib/driverLinks/server.js");
  assert.equal(DRIVER_LINK_TTL_MS, 86400000);
  const made = "2026-12-09T10:00:00.000Z";
  assert.equal(linkExpiresAt({ created_at: made }), "2026-12-10T10:00:00.000Z");
  assert.equal(isLinkExpired({ created_at: made }, Date.parse("2026-12-10T09:59:00Z")), false);
  assert.equal(isLinkExpired({ created_at: made }, Date.parse("2026-12-10T10:00:00Z")), true);
  assert.equal(isLinkExpired({}), true);
  const route = fs.readFileSync("app/api/driver-links/route.js", "utf8");
  assert.match(route, /isLinkExpired\(existing\)/);
  assert.match(fs.readFileSync("app/d/[token]/page.jsx", "utf8"), /page\?\.expired/);
});

test("driver link message is friendly and mentions the 24 hours", async () => {
  const { driverLinkMessage } = await import("../lib/driverLinks/message.js");
  const text = driverLinkMessage("Cristi Madalin Padure", "https://www.metrixiq.co.uk/d/abc");
  assert.match(text, /^Hi Cristi/);
  assert.match(text, /https:\/\/www\.metrixiq\.co\.uk\/d\/abc/);
  assert.match(text, /24 hours/);
});

test("a stub row at another station never replaces the real scorecard", () => {
  const driver = { id: "d1", site: null };
  const rows = [
    { driver_id: "d1", site: "DZM1", week_label: "W48", period_end: "2026-11-29", delivered: 1, psb: 0, created_at: "2026-12-02" },
    { driver_id: "d1", site: "DLS4", week_label: "W48", period_end: "2026-11-29", delivered: 0, dcr: 99.8, mentor_score: 847, dsc_dpmo: 0, pod: 99.9, cc: 99.5, cdf_dpmo: 0, ce_dpmo: 0, lor: 0, psb: 0, created_at: "2026-12-01" },
  ];
  const [week] = weeklyRowsForDriver(driver, rows);
  assert.equal(week.site, "DLS4");
});

test("a link made from a station shows that station's scorecard", () => {
  const rows = [
    { driver_id: "d1", site: "DZM1", week_label: "W50", period_end: "2026-12-13", delivered: 770, dcr: 97.84, mentor_score: null, dsc_dpmo: 1299, pod: 99.8, cc: 98.1, cdf_dpmo: 9091, ce_dpmo: 0, lor: 0, psb: 0, scorecard_score: 44.58 },
    { driver_id: "d1", site: "DLS4", week_label: "W50", period_end: "2026-12-13", delivered: 122, dcr: 100, mentor_score: 840, dsc_dpmo: 0, pod: 100, cc: 100, cdf_dpmo: 0, ce_dpmo: 0, lor: 0, psb: 0, scorecard_score: 90 },
  ];
  assert.equal(buildDriverLinkScorecard({ id: "d1", site: null }, rows).latest.site, "DZM1");
  assert.equal(buildDriverLinkScorecard({ id: "d1", site: "DLS4" }, rows).latest.site, "DLS4");
  assert.equal(buildDriverLinkScorecard({ id: "d1", site: "DZM1" }, rows).latest.site, "DZM1");
});

test("every next step reaches exactly the points it promises", async () => {
  const { rootCauseForRow } = await import("../lib/intelligence/rootCause.js");
  const base = { mentor_score: 830, dcr: 99.5, dsc_dpmo: 600, lor: 0, pod: 99.5, cc: 99.5, ce_dpmo: 0, cdf_dpmo: 3000, psb: 0, delivered: 500 };
  const samples = {
    mentor_score: [700, 779, 790, 805, 815, 830], dcr: [95, 98.7, 98.9, 99.3], dsc_dpmo: [2000, 1100, 900, 800, 700, 600],
    pod: [90, 97.5, 98.7, 99.2], cc: [70, 95.5, 97, 99.2], cdf_dpmo: [13445, 9000, 6000, 3000], ce_dpmo: [5, 1], lor: [2], psb: [3],
  };
  for (const [field, values] of Object.entries(samples)) {
    const key = field === "mentor_score" ? "fico" : field;
    for (const value of values) {
      const before = rootCauseForRow({ ...base, [field]: value }).components.find((c) => c.key === key);
      if (!before.nextTarget) continue;
      const after = rootCauseForRow({ ...base, [field]: before.nextTarget.target }).components.find((c) => c.key === key);
      assert.equal(after.points, before.points + before.nextTarget.gain, `${key} ${value} → ${before.nextTarget.target}`);
    }
  }
});
