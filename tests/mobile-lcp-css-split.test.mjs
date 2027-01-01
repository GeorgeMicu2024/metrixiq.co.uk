import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) =>
  fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("public root no longer ships the full private application stylesheet", () => {
  const root = read("app/layout.jsx");
  const marketing = read("app/marketing-base.css");

  assert.ok(root.includes('import "./shared-base.css"'));
  assert.equal(root.includes('import "./marketing-base.css"'), false);
  assert.ok(read("app/page.jsx").includes('import "./marketing-base.css"'));
  assert.equal(root.includes('import "./globals.css"'), false);
  // The legacy 26k source-character target predated the complete homepage design.
  // Enforce zero source growth from the consolidated 2.0 stylesheet AND actual
  // delivered CSS/LCP budgets in release-performance.mjs, which runs on main PRs.
  // Do not replace measured network performance with a source-size proxy.
  assert.ok(marketing.length <= 45561, "Consolidated marketing CSS source grew");
  const performanceWorkflow = read(".github/workflows/release-browser-qa.yml");
  assert.ok(performanceWorkflow.includes("branches: [main, release/metrixiq-v2]"));
  assert.ok(performanceWorkflow.includes("node scripts/release-performance.mjs"));
  const measured = read("scripts/release-performance.mjs");
  for (const threshold of [
    "current.cssDecoded<=70000", "current.cssDecoded<=previous.cssDecoded*.80",
    "current.cssEncoded<=15000", "current.cssEncoded<=previous.cssEncoded*.85",
    "current.cssTransfer<=16000", "current.cssTransfer<=previous.cssTransfer*.85",
    "current.lcpMs<=1500", "current.lcpMs<=previous.lcpMs*1.05",
  ]) assert.ok(measured.includes(threshold), "Missing measured budget: " + threshold);
  assert.ok(marketing.includes(".mk-live-grid"));
});

test("full application CSS remains scoped to authenticated routes", () => {
  assert.ok(read("app/app/layout.jsx").includes('import "../globals.css"'));
  // Sign-in pages load only the small subset they use, not the full app CSS.
  for (const path of ["app/auth/layout.jsx", "app/login/layout.jsx"]) {
    const layout = read(path);
    assert.ok(layout.includes('import "../auth-pages.css"'), path);
    assert.equal(layout.includes("globals.css"), false, path);
  }
  const authCss = read("app/auth-pages.css");
  assert.ok(authCss.length < 40000);
  for (const selector of [".auth-page", ".submit-btn", ".provider-row", ".auth-switch"]) {
    assert.ok(authCss.includes(selector), selector);
  }
});

test("below-the-fold homepage sections use content visibility containment", () => {
  const marketing = read("app/marketing-base.css");

  assert.ok(marketing.includes("content-visibility:auto"));
  assert.ok(marketing.includes("contain-intrinsic-size:auto 720px"));
  for (const selector of [".mk-home-pricing", ".mk-product-showcase", ".mk-flow", ".mk-solution-links", ".mk-faq", ".mk-closing", ".mk-public-footer"]) {
    assert.ok(marketing.includes(selector), selector);
  }
});

test("mobile hero keeps the visual redesign without mounting an offscreen authentication card", () => {
  const marketing = read("app/marketing-base.css");
  const landing = read("components/Landing.jsx");
  const modal = read("components/LandingAuth.jsx");
  assert.ok(marketing.includes(".mk-hero{min-height:520px"));
  assert.ok(landing.includes("<LandingAuthModal/>"));
  assert.ok(modal.includes("if (!open) return null"));
  assert.equal(landing.includes("<LandingSignInCard"), false);
});


test("PWA service worker uses a non-hydrated deferred bootstrap", () => {
  const root = read("app/layout.jsx");

  assert.ok(root.includes('id="metrixiq-pwa-bootstrap"'));
  assert.ok(root.includes("requestIdleCallback"));
  assert.ok(root.includes('window.addEventListener("load", deferServiceWorker'));
  assert.ok(root.includes('navigator.serviceWorker.register("/sw.js"'));
  assert.equal(root.includes('import PwaBootstrap'), false);
});

test("homepage auth modal is absent until opened and cannot render before LCP", () => {
  const modal = read("components/LandingAuth.jsx");
  assert.ok(modal.includes("const [open, setOpen] = useState(false)"));
  assert.ok(modal.includes("if (!open) return null"));
  assert.ok(modal.includes("setOpen(true)"));
});


test("homepage authentication defers SDK loading until an authentication action", () => {
  const landing = read("components/Landing.jsx");
  const modal = read("components/LandingAuth.jsx");
  assert.ok(landing.includes("<LandingAuthModal/>"));
  assert.ok(modal.includes("if (!open) return null"));
  assert.ok(modal.includes('await import("../lib/supabase/client")'));
  assert.equal(modal.includes('from "../lib/supabase/client"'), false);
  assert.equal(landing.includes('import LandingSignInCard from "./LandingSignInCard"'), false);
  assert.ok(modal.includes("const supabase = await loadSupabase()"));
});

test("mobile hero removes decorative radial layers before LCP", () => {
  const marketing = read("app/marketing-base.css");

  assert.ok(marketing.includes("background:#071725"));
  assert.ok(marketing.includes(".mk-hero-bg{display:none}"));
  assert.ok(marketing.includes("content-visibility:auto"));
});


test("secondary public-page CSS is route-scoped away from the homepage", () => {
  const root = read("app/layout.jsx");
  const shell = read("components/PublicPageShell.jsx");
  const notFound = read("app/not-found.jsx");

  assert.equal(root.includes('import "./public-pages.css"'), false);
  assert.ok(shell.includes('import "../app/public-pages.css"'));
  // The root 404 page is bundled with every route, so it must not pull in the
  // whole public-page stylesheet; it has its own small one.
  assert.equal(notFound.includes("public-pages.css"), false);
  assert.ok(notFound.includes('import "./not-found.css"'));
});


test("homepage auth modal keeps complete lightweight form styling", () => {
  const marketing = read("app/marketing-base.css");

  for (const selector of [
    ".mk-auth-form",
    ".mk-auth-form input",
    ".mk-auth-password>button",
    ".mk-auth-forgot",
    ".mk-auth-submit",
    ".mk-auth-google",
    ".mk-auth-status",
  ]) {
    assert.ok(marketing.includes(selector), selector + " missing from marketing CSS");
  }

  assert.ok(marketing.includes(".mk-auth-form input:focus"));
  assert.ok(marketing.includes("border-color:#4b9eff"));
  assert.ok(marketing.includes(".mk-auth-status.error"));
});


test("homepage visual redesign replaces long text walls with operational visuals", () => {
  const landing = read("components/Landing.jsx");

  assert.ok(landing.includes("<HeroDashboardPreview/>"));
  assert.ok(landing.includes("mk-live-kpis"));
  assert.ok(landing.includes("mk-live-priorities"));
  assert.ok(landing.includes("mk-flow-grid"));
  assert.ok(landing.includes("mk-qa-resources"));
  assert.ok(landing.includes('href="/resources"'));
  assert.ok(landing.includes("<details"));
  assert.equal(landing.includes("mk-seo-story"), false);
});

test("homepage shows no third-party carrier logos or unproven claims", () => {
  const landing = read("components/Landing.jsx");
  const pricing = read("components/LandingPricing.jsx");

  for (const text of ["CarrierLogo", "mk-hero-amazon-sign", "all your delivery partners", "LIVE DASHBOARD"]) {
    assert.equal(landing.includes(text), false, text);
  }
  assert.ok(landing.includes("SAMPLE DATA"));
  assert.ok(landing.includes("{priorities.length}"));
  assert.equal(pricing.includes("MOST POPULAR"), false);
});

test("phones and tablets can reach sign in from every public menu", () => {
  assert.ok(read("components/Landing.jsx").includes("<LandingMobileMenu"));
  assert.match(read("components/LandingMobileMenu.jsx"), /mode="signin" fallbackHref="\/login"/);
  assert.ok(read("app/marketing-polish.css").includes(".mk-mobile-menu{display:block}"));

  const shell = read("components/PublicPageShell.jsx");
  const menu = shell.slice(shell.indexOf("<MobileMenu"), shell.indexOf("</MobileMenu>"));
  assert.ok(menu.includes('href="/login">Sign in'));
  assert.ok(read("app/public-pages.css").includes(".public-mobile-menu{display:block}"));
});


test("Global stylesheet contains only shared reset, brand and consent UI", () => {
  const shared = read("app/shared-base.css");
  const root = read("app/layout.jsx");
  const home = read("app/page.jsx");
  assert.ok(shared.length < 4000, "Shared CSS budget exceeded");
  assert.ok(shared.includes(":root"));
  assert.ok(shared.includes(".brand-word"));
  assert.ok(shared.includes(".analytics-consent"));
  assert.ok(shared.includes(".cookie-settings-button"));
  assert.ok(shared.includes("@media(max-width:720px)"));
  assert.equal(shared.includes(".mk-hero"), false);
  assert.equal(root.includes('import "./marketing-base.css"'), false);
  assert.ok(home.includes('import "./marketing-base.css"'));
  assert.equal(read("app/marketing-base.css").includes(".analytics-consent"), false);
});


test("Driver Scorecards and Feedback CSS follow their on-demand modules", () => {
  const layout = read("app/app/layout.jsx");
  const dashboard = read("components/DashboardClient.jsx");
  for (const [view, css, lazy] of [
    ["components/scorecards/DriverScorecardsV22.jsx", "scorecards-v22.css", "DriverScorecardsView"],
    ["components/feedback/DriverFeedbackView.jsx", "driver-feedback.css", "DriverFeedbackView"],
  ]) {
    assert.equal(layout.includes('import "../' + css + '"'), false);
    assert.ok(read(view).includes('import "../../app/' + css + '"'));
    assert.ok(dashboard.includes("const " + lazy + " = dynamic("));
    assert.ok(read("app/" + css).length > 1000);
  }
});
