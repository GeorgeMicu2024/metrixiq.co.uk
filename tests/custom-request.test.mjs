import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCustomRequestEmail, customRequestConfig, validateCustomRequest } from "../lib/email/customRequest.mjs";

const good = { company: "Example Logistics Ltd", email: "ops@example.co.uk", type: "Custom reports", sites: "3", requirements: "Weekly site report for all stations." };

test("custom request email sending needs Resend key, sender and a contact email", () => {
  assert.equal(customRequestConfig({}).enabled, false);
  assert.equal(customRequestConfig({ RESEND_API_KEY: "k", LIFECYCLE_EMAIL_FROM: "MetrixIQ <hello@metrixiq.co.uk>" }).enabled, false);
  const config = customRequestConfig({ RESEND_API_KEY: "k", LIFECYCLE_EMAIL_FROM: "MetrixIQ <hello@metrixiq.co.uk>", CONTACT_EMAIL: "hello@metrixiq.co.uk" });
  assert.equal(config.enabled, true);
  assert.equal(config.to, "hello@metrixiq.co.uk");
  const privateInbox = customRequestConfig({ RESEND_API_KEY: "k", LIFECYCLE_EMAIL_FROM: "MetrixIQ <hello@metrixiq.co.uk>", CUSTOM_REQUEST_TO: "owner@example.com" });
  assert.equal(privateInbox.enabled, true);
  assert.equal(privateInbox.to, "owner@example.com");
});

test("custom requests are validated before sending", () => {
  assert.equal(validateCustomRequest(good).ok, true);
  assert.equal(validateCustomRequest({ ...good, email: "nope" }).ok, false);
  assert.equal(validateCustomRequest({ ...good, type: "Anything" }).ok, false);
  assert.equal(validateCustomRequest({ ...good, sites: "3; drop" }).ok, false);
  assert.equal(validateCustomRequest({ ...good, requirements: "short" }).ok, false);
  assert.equal(validateCustomRequest({ ...good, website: "http://spam" }).error, "spam");
  assert.equal(validateCustomRequest({ ...good, company: "x".repeat(500) }).value.company.length, 120);
});

test("the email subject cannot carry extra header lines", () => {
  const { value } = validateCustomRequest({ ...good, company: "Acme\nBcc: other@example.com" });
  assert.equal(buildCustomRequestEmail(value).subject.includes("\n"), false);
});

test("the contact form sends through the API and keeps a fallback", () => {
  const form = readFileSync(new URL("../components/CustomSolutionRequest.jsx", import.meta.url), "utf8");
  assert.ok(form.includes('fetch("/api/custom-request"'));
  assert.ok(form.includes("mailto:"));
  const shared = readFileSync(new URL("../app/public-pages.css", import.meta.url), "utf8");
  assert.equal(shared.includes(".custom-request-form"), false, "form styles load only on /contact");
});
