import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { canShowStationView, hasStationTools, STATION_SPECIFIC_VIEWS, canAccessNav } from "../lib/permissions/navigation.js";
import { scrubText, scrubPath, parseDsn, buildSentryEnvelope } from "../lib/monitoring/errorReporter.js";
import { cloudPreferenceType } from "../lib/data/cloudPreferences.js";

test("station-specific pages are hidden from other customers", () => {
  const other = hasStationTools({ organizationName: "Swift Parcels Ltd", sites: ["DBI7", "DXM3"] });
  assert.equal(other, false);
  for (const id of STATION_SPECIFIC_VIEWS) assert.equal(canShowStationView(id, other), false);
  assert.equal(canShowStationView("iadc", other), true);
  assert.equal(canShowStationView("driver-scorecards", other), true);
});

test("station-specific pages stay visible where they were built for", () => {
  assert.equal(hasStationTools({ sites: ["DLS2"] }), true);
  assert.equal(hasStationTools({ sites: ["dls4"] }), true);
  assert.equal(hasStationTools({ sites: ["DZM1"] }), true);
  assert.equal(hasStationTools({ organizationName: "DCSL" }), true);
  assert.equal(hasStationTools({ platformAdmin: true }), true);
  assert.equal(canShowStationView("daily-dispatch", true), true);
});

test("plan checks are unchanged by the station filter", () => {
  assert.equal(canAccessNav("daily-dispatch", { effective_plan: "pro" }, false, "owner"), true);
  assert.equal(canAccessNav("daily-dispatch", { effective_plan: "free" }, false, "owner"), false);
});

test("dashboard applies the station filter to navigation, search and shortcuts", () => {
  const dashboard = fs.readFileSync("components/DashboardClient.jsx", "utf8");
  assert.ok(dashboard.includes("hasStationTools({ platformAdmin"));
  assert.ok(dashboard.includes("canShowStationView(id, stationTools) && canAccessPlanNav(id"));
  assert.ok(dashboard.includes('{canAccessNav("daily-dispatch"'));
});

test("error reports never carry e-mails, tokens or query data", () => {
  const text = scrubText("Failed for jane.doe@example.com with Bearer abc.def.ghi and sk_live_123ABC and eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.sig");
  assert.equal(text.includes("jane.doe"), false);
  assert.equal(text.includes("abc.def.ghi"), false);
  assert.equal(text.includes("sk_live_123ABC"), false);
  assert.equal(text.includes("eyJhbGci"), false);
  assert.equal(scrubPath("/app?view=iadc&token=secret&email=a@b.co"), "/app?view=iadc");
  assert.equal(scrubPath("/auth/reset-password#access_token=x"), "/auth/reset-password");
});

test("Sentry envelope is built from the DSN and stays off without one", () => {
  assert.equal(parseDsn(""), null);
  const target = parseDsn("https://publickey@o123.ingest.sentry.io/456");
  assert.equal(target.endpoint, "https://o123.ingest.sentry.io/api/456/envelope/");
  const lines = buildSentryEnvelope({ source: "browser", name: "TypeError", message: "x is undefined", path: "/app" }, target.dsn).split("\n");
  assert.equal(lines.length, 3);
  assert.equal(JSON.parse(lines[1]).type, "event");
  const event = JSON.parse(lines[2]);
  assert.equal(event.exception.values[0].type, "TypeError");
  assert.equal(event.tags.path, "/app");
});

test("browser crashes and server errors are wired to the reporter", () => {
  assert.ok(fs.readFileSync("app/error.jsx", "utf8").includes("sendClientError(error)"));
  assert.ok(fs.readFileSync("app/global-error.jsx", "utf8").includes("sendClientError(error)"));
  assert.ok(fs.readFileSync("app/app/layout.jsx", "utf8").includes("<ClientErrorListener />"));
  assert.ok(fs.readFileSync("instrumentation.js", "utf8").includes("export async function onRequestError"));
  const route = fs.readFileSync("app/api/client-error/route.js", "utf8");
  assert.ok(route.includes("MAX_PER_IP") && route.includes("12_000"));
});

test("synced settings use private saved_views rows", () => {
  assert.equal(cloudPreferenceType("iadc-hidden-drivers:DLS4"), "pref:iadc-hidden-drivers:DLS4");
  const lib = fs.readFileSync("lib/data/cloudPreferences.js", "utf8");
  assert.ok(lib.includes("shared: false"));
  assert.ok(lib.includes('.eq("user_id", userId)'));
  const iadc = fs.readFileSync("components/operations/IadcComplianceView.jsx", "utf8");
  const mentor = fs.readFileSync("components/mentor-check/CheckMentorView.jsx", "utf8");
  assert.ok(iadc.includes("useSyncedPreference"));
  assert.equal(iadc.includes("window.localStorage.setItem(hiddenStorageKey"), false);
  assert.ok(mentor.includes('key:"check-mentor-approvals:"+siteFilter'));
  assert.equal(mentor.includes("localStorage.setItem"), false);
});

test("security page states where data is stored and servers run in London", () => {
  const page = fs.readFileSync("app/security/page.jsx", "utf8");
  assert.ok(page.includes("Where your data is stored"));
  assert.ok(page.includes("hosted in London, United Kingdom"));
  const vercel = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
  assert.deepEqual(vercel.regions, ["lhr1"]);
});

test("content security policy: full allow-list enforced and reported", () => {
  const config = fs.readFileSync("next.config.mjs", "utf8");
  assert.ok(config.includes('key: "Content-Security-Policy", value: enforcedContentSecurityPolicy'));
  assert.equal(config.includes("Content-Security-Policy-Report-Only"), false);
  assert.ok(config.includes("connect-src 'self' data: blob:"));
  for (const host of ["https://*.supabase.co", "wss://*.supabase.co", "https://www.googletagmanager.com", "https://cdn.jsdelivr.net"]) {
    assert.ok(config.includes(host), host);
  }
  assert.ok(config.includes("frame-ancestors 'none'"));
  assert.ok(config.includes("report-uri /api/csp-report"));
  assert.ok(fs.existsSync("app/api/csp-report/route.js"));
});

test("browser pop-ups are replaced by in-page messages", () => {
  const wave = fs.readFileSync("components/sites/WavePlanView.jsx", "utf8");
  assert.equal(/(?<![\w.])alert\(/.test(wave), false);
  assert.ok(wave.includes('import { showNotice } from "../ui/PageNotice"'));
  assert.ok(fs.readFileSync("components/DashboardClient.jsx", "utf8").includes("<PageNotices />"));
});

// The owner is not VAT registered (30 December 2026). Change this only once a VAT number exists.
test("prices say no VAT is added", () => {
  for (const path of ["components/LandingPricing.jsx", "app/pricing/page.jsx", "components/billing/BillingProView.jsx", "app/terms/page.jsx"]) {
    const page = fs.readFileSync(path, "utf8");
    assert.ok(page.includes("not VAT registered, so no VAT is added"));
    assert.equal(/includ\w* VAT|incl\. VAT/.test(page), false);
  }
  assert.equal(fs.readFileSync("lib/seo/homeFaqs.js", "utf8").includes("including VAT"), false);
  assert.equal(fs.readFileSync("lib/seo/site.js", "utf8").includes("valueAddedTaxIncluded"), false);
});
