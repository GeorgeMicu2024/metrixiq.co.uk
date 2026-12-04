import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { trialBannerState } from "../lib/billing/trialBanner.js";
import { buildLifecycleEmail, dueLifecycleEmail, lifecycleEmailConfig } from "../lib/email/lifecycle.mjs";

const DAY = 86400000;
const now = Date.parse("2026-12-10T09:30:00Z");
const iso = (offsetDays) => new Date(now + offsetDays * DAY).toISOString();

test("trial banner shows days left, turns urgent near the end and hides elsewhere", () => {
  const access = { subscription_status: "trialing", trial_ends_at: iso(5) };
  assert.equal(trialBannerState(access, { now }).days, 5);
  assert.equal(trialBannerState(access, { now }).urgent, false);
  assert.equal(trialBannerState({ ...access, trial_ends_at: iso(0.5) }, { now }).headline, "Your free trial ends tomorrow.");
  assert.equal(trialBannerState({ ...access, trial_ends_at: iso(1.5) }, { now }).urgent, true);
  assert.equal(trialBannerState(access, { now, active: "billing" }), null);
  assert.equal(trialBannerState(access, { now, platformAdmin: true }), null);
  assert.equal(trialBannerState({ subscription_status: "active" }, { now }), null);
  assert.equal(trialBannerState({ ...access, trial_ends_at: iso(-1) }, { now }), null);
});

test("each trial email is chosen once at the right time", () => {
  const fresh = { subscription_status: "trialing", trial_started_at: iso(-0.5), trial_ends_at: iso(6.5) };
  assert.equal(dueLifecycleEmail(fresh, {}, now), "welcome");
  assert.equal(dueLifecycleEmail(fresh, { welcome: "x" }, now), null);

  const ending = { subscription_status: "trialing", trial_started_at: iso(-5), trial_ends_at: iso(2) };
  assert.equal(dueLifecycleEmail(ending, { welcome: "x" }, now), "trial_ending");
  assert.equal(dueLifecycleEmail(ending, { welcome: "x", trial_ending: "x" }, now), null);

  const endedStillMarked = { subscription_status: "trialing", trial_started_at: iso(-8), trial_ends_at: iso(-1) };
  const movedToFree = { subscription_status: "free", trial_started_at: iso(-9), trial_ends_at: null };
  assert.equal(dueLifecycleEmail(endedStillMarked, {}, now), "trial_ended");
  assert.equal(dueLifecycleEmail(movedToFree, {}, now), "trial_ended");
  assert.equal(dueLifecycleEmail(movedToFree, { trial_ended: "x" }, now), null);
});

test("paying, suspended, never-trialled and old workspaces get no trial emails", () => {
  assert.equal(dueLifecycleEmail({ subscription_status: "active", trial_started_at: iso(-9) }, {}, now), null);
  assert.equal(dueLifecycleEmail({ subscription_status: "canceled", trial_started_at: iso(-9) }, {}, now), null);
  assert.equal(dueLifecycleEmail({ subscription_status: "free", trial_started_at: null }, {}, now), null);
  assert.equal(dueLifecycleEmail({ subscription_status: "free", trial_started_at: iso(-90) }, {}, now), null);
  assert.equal(dueLifecycleEmail({ subscription_status: "trialing", trial_started_at: iso(-1), trial_ends_at: iso(6), suspended_at: iso(-0.1) }, {}, now), null);
});

test("emails are plain, safe and link to the app", () => {
  const org = { name: "<b>Acme</b> Logistics", trial_ends_at: iso(2) };
  for (const kind of ["welcome", "trial_ending", "trial_ended"]) {
    const email = buildLifecycleEmail(kind, org, { appUrl: "https://www.metrixiq.co.uk", now });
    assert.ok(email.subject.length > 10);
    assert.ok(email.text.includes("https://www.metrixiq.co.uk/app"));
    assert.ok(!email.html.includes("<b>Acme</b>"));
  }
  assert.equal(buildLifecycleEmail("trial_ending", org, { now }).subject, "Your MetrixIQ trial ends in 2 days");
});

test("emails stay off until Resend is configured, and the daily job is scheduled", () => {
  assert.equal(lifecycleEmailConfig({}).enabled, false);
  assert.equal(lifecycleEmailConfig({ RESEND_API_KEY: "re_x", LIFECYCLE_EMAIL_FROM: "MetrixIQ <hello@metrixiq.co.uk>" }).enabled, true);
  const vercel = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(vercel.crons.some((c) => c.path === "/api/cron/lifecycle-emails"));
  const route = fs.readFileSync(new URL("../app/api/cron/lifecycle-emails/route.js", import.meta.url), "utf8");
  assert.ok(route.includes('request.headers.get("authorization") !== "Bearer " + secret'));
});
