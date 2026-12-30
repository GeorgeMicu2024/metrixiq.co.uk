import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) =>
  fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("MetrixIQ entity schema clearly identifies the fleet software category", () => {
  const site = read("lib/seo/site.js");

  assert.ok(site.includes('alternateName: "MetrixIQ Fleet Performance Intelligence"'));
  assert.ok(site.includes("disambiguatingDescription"));
  assert.ok(site.includes('"Fleet performance management"'));
  assert.ok(site.includes('applicationSubCategory: "Fleet performance management software"'));
  assert.ok(site.includes('"Driver performance scorecards"'));
  assert.ok(site.includes('"Fleet compliance monitoring"'));
  assert.ok(site.includes('audienceType: "Delivery operators, fleet managers and site managers"'));
});

test("public entity signals are UK English and UK-targeted", () => {
  const site = read("lib/seo/site.js");

  assert.ok(site.includes('inLanguage: "en-GB"'));
  assert.ok(site.includes('name: "United Kingdom"'));
});

test("homepage and About page define MetrixIQ as fleet and driver performance software", () => {
  const home = read("app/page.jsx");
  const landing = read("components/Landing.jsx");
  const about = read("app/about/page.jsx");

  // "Amazon DSP" keeps the title clear of advertising DSPs (demand-side platforms).
  assert.ok(home.includes('title: "Amazon DSP Scorecard Software for UK Delivery Partners"'));
  // The homepage FAQ text (shared with the FAQPage data) lives in lib/seo/homeFaqs.js.
  assert.ok(home.includes("HOME_FAQS"));
  assert.ok(read("lib/seo/homeFaqs.js").includes("MetrixIQ is fleet and driver performance software for delivery operations."));
  assert.ok(landing.includes("SCORECARD SOFTWARE FOR UK DELIVERY SERVICE PARTNERS (DSPs)"));
  assert.ok(about.includes('title: "About MetrixIQ Fleet Performance Software"'));
  assert.ok(about.includes("MetrixIQ is fleet and driver performance software for delivery operations."));
});

test("entity clarification avoids invented legal identifiers and only emits verified social profiles", () => {
  const site = read("lib/seo/site.js");

  // No company is registered yet (owner, 30 December 2026), so none may be named.
  assert.equal(site.includes("legalName"), false);
  for (const path of ["lib/config/company.js", "app/terms/page.jsx", "app/privacy/page.jsx"])
    assert.equal(/metrixiq (limited|ltd)/i.test(read(path)), false);
  assert.ok(site.includes("PUBLIC_SAME_AS.length ? { sameAs: PUBLIC_SAME_AS } : {}"));
  assert.ok(site.includes("telephone: CONTACT_PHONE_E164"));
});


test("About page publishes explicit AboutPage schema for the MetrixIQ entity", () => {
  const about = read("app/about/page.jsx");

  assert.ok(about.includes('"@type": "AboutPage"'));
  assert.ok(about.includes('mainEntity: { "@id": organizationSchema["@id"] }'));
  assert.ok(about.includes('inLanguage: "en-GB"'));
});

test("software schema has an explicit Brand node", () => {
  const site = read("lib/seo/site.js");

  assert.ok(site.includes('"@type": "Brand"'));
  assert.ok(site.includes("name: SITE_NAME"));
});


test("authority profiles and public email are emitted only from verified environment values", () => {
  const site = read("lib/seo/site.js");
  const envExample = read(".env.example");
  const contact = read("app/contact/page.jsx");

  assert.ok(site.includes("PUBLIC_CONTACT_EMAIL"));
  assert.ok(site.includes("PUBLIC_AUTHORITY_URLS"));
  assert.ok(site.includes("LINKEDIN_COMPANY_URL"));
  assert.ok(site.includes("PUBLIC_SOCIAL_PROFILE_URLS"));
  assert.ok(site.includes("PUBLIC_SAME_AS.length ? { sameAs: PUBLIC_SAME_AS } : {}"));
  assert.ok(site.includes("PUBLIC_CONTACT_EMAIL ? { email: PUBLIC_CONTACT_EMAIL } : {}"));
  assert.ok(envExample.includes("LINKEDIN_COMPANY_URL="));
  assert.ok(envExample.includes("PUBLIC_SOCIAL_PROFILE_URLS="));
  assert.ok(contact.includes("PUBLIC_CONTACT_EMAIL"));
});

test("homepage names the DSP audience for search and keeps the no-affiliation note", () => {
  const site = read("lib/seo/site.js");
  const home = read("app/page.jsx");
  const landing = read("components/Landing.jsx");

  assert.match(site, /DEFAULT_TITLE = "MetrixIQ — DSP Scorecard/);
  assert.match(site, /Amazon Delivery Service Partners \(DSPs\)/);
  const faqs = read("lib/seo/homeFaqs.js");
  // The visible FAQ and the FAQPage structured data share one list.
  assert.ok(home.includes("HOME_FAQS.map"));
  assert.ok(landing.includes("HOME_FAQS.map"));
  assert.ok(faqs.includes('"Is MetrixIQ built for Amazon DSPs?"'));
  assert.ok(faqs.includes("not affiliated with or endorsed by Amazon"));
});
