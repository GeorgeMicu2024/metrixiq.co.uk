import Link from "next/link";
import PublicPageShell from "../../components/PublicPageShell";
import StructuredData from "../../components/StructuredData";
import TrackedLink from "../../components/TrackedLink";
import PricingOffers from "../../components/offers/PricingOffers";
import { PLAN_CATALOG, PLAN_INCLUDES, TRIAL_DAYS, formatPlanPrice, planIncludes, planIncludesLabel } from "../../lib/config/plans";
import { MONEY_BACK_DAYS } from "../../lib/config/marketing";
import { buildPageMetadata, SITE_NAME, SITE_URL } from "../../lib/seo/site";

export const metadata = buildPageMetadata({
  title: "Pricing for Amazon DSP Scorecard Software",
  description:
    "Compare MetrixIQ fleet performance software plans for delivery operations, from free core visibility to full multi-site operational intelligence.",
  path: "/pricing",
});

const pricingSchema = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": `${SITE_URL}/pricing#webpage`,
  url: `${SITE_URL}/pricing`,
  name: `Pricing | ${SITE_NAME}`,
  description:
    "MetrixIQ pricing for fleet and driver performance software, including Free, Starter, Professional and Business plans.",
  isPartOf: { "@id": `${SITE_URL}/#website` },
  about: { "@id": `${SITE_URL}/#software` },
  inLanguage: "en-GB",
};

const pricingFaqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/pricing#faq`,
  mainEntity: [
    {
      "@type": "Question",
      name: "Is there a free MetrixIQ plan?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. The Free plan lets you upload your weekly DSP scorecard and get site and driver scorecards as PDF, at no monthly cost. New accounts also get a 30-day free trial of every feature, with no card.",
      },
    },
    {
      "@type": "Question",
      name: "Is there a money-back guarantee?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. If MetrixIQ is not right for you, ask within 30 days of your first payment and we refund it in full.",
      },
    },
    {
      "@type": "Question",
      name: "Can MetrixIQ be billed annually?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. Paid plans have monthly and annual pricing options shown on this page.",
      },
    },
    {
      "@type": "Question",
      name: "What does the Business plan add?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Business includes everything in Professional, plus a multi-company portfolio view with cross-site benchmarking, enterprise settings for KPI policies and branding, and developer access.",
      },
    },
  ],
};

export default function PricingPage() {
  return (
    <>
      <StructuredData data={[pricingSchema, pricingFaqSchema]} />
      <PublicPageShell
        eyebrow="PRICING"
        title="Choose the MetrixIQ plan that fits your operation."
        intro="Start with core fleet visibility, then scale into scorecards, operational intelligence, team management and full platform access as your delivery operation grows."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Pricing" }]}
      >
        <section>
          <h2>Simple plans for different levels of operational complexity</h2>
          <p>
            MetrixIQ pricing is structured around the depth of workflow your team needs.
            Monthly and annual prices are shown in GBP and include VAT.
          </p>
          <div className="pricing-grid">
            {PLAN_CATALOG.map((plan, index) => (
              <article className={index === 2 ? "pricing-card featured" : "pricing-card"} key={plan.key}>
                <div>
                  <span>{index === 2 ? "MOST POPULAR" : "PLAN"}</span>
                  <h3>{plan.name}</h3>
                  <p>{plan.description}</p>
                </div>
                <div className="pricing-price">
                  <strong>{formatPlanPrice(plan, "month")}</strong>
                  <small>/ month incl. VAT</small>
                </div>
                <div className="pricing-annual">
                  {plan.annualPence ? <span>{formatPlanPrice(plan, "year")} / year</span> : <span>No annual charge</span>}
                </div>
                <ul>
                  {plan.features.map((feature) => <li key={feature}>{feature}</li>)}
                </ul>
                <TrackedLink
                  className="pricing-cta"
                  href="/login?mode=register"
                  eventParams={{
                    cta_label: `Choose ${plan.name}`,
                    cta_location: "pricing_page",
                    plan: plan.key,
                  }}
                >
                  {plan.monthlyPence ? `Choose ${plan.name}` : "Start free"}
                </TrackedLink>
              </article>
            ))}
          </div>
        </section>

        <PricingOffers />

        <section className="pricing-notes" id="whats-included">
          <h2>What each plan includes</h2>
          <p>Every plan has unlimited drivers and stations. The price is per company workspace, not per driver.</p>
          <div className="comparison-table-wrap" role="region" aria-label="What each plan includes" tabIndex={0}>
            <table className="comparison-table plan-includes-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  {PLAN_CATALOG.map((plan) => <th key={plan.key}>{plan.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {PLAN_INCLUDES.map((row) => (
                  <tr key={row.label}>
                    <th>{row.label}</th>
                    {PLAN_CATALOG.map((plan) => (
                      <td key={plan.key} aria-label={planIncludes(plan.key, row) ? "Included" : "Not included"}>
                        {planIncludesLabel(plan.key, row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pricing-notes">
          <h2>Plan comparison</h2>
          <div className="comparison-table-wrap" role="region" aria-label="Plan comparison" tabIndex={0}>
            <table className="comparison-table">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Monthly (incl. VAT)</th>
                  <th>Annual (incl. VAT)</th>
                  <th>Best suited to</th>
                </tr>
              </thead>
              <tbody>
                {PLAN_CATALOG.map((plan) => (
                  <tr key={plan.key}>
                    <th>{plan.name}</th>
                    <td>{formatPlanPrice(plan, "month")}</td>
                    <td>{plan.annualPence ? formatPlanPrice(plan, "year") : "£0"}</td>
                    <td>{plan.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="solution-faq">
          <h2>Pricing questions</h2>
          <div>
            <article>
              <h3>Can I start without paying?</h3>
              <p>Yes. Every new account gets {TRIAL_DAYS} days of full access with no card required. After the trial you can stay on the Free plan for as long as you like: upload your weekly DSP scorecard and get site and driver scorecards as PDF.</p>
            </article>
            <article>
              <h3>What if it is not right for us?</h3>
              <p>Ask within {MONEY_BACK_DAYS} days of your first payment and we refund it in full. No questions, no contract.</p>
            </article>
            <article>
              <h3>Will you help us set it up?</h3>
              <p>Yes, for free. Send us your last 4 weeks of Amazon reports and we load them for you, so your scorecards and trends are ready on day one. <Link href="/contact#setup">Ask for free setup</Link>.</p>
            </article>
            <article>
              <h3>Can I move between plans?</h3>
              <p>Yes. Upgrade, downgrade or cancel at any time from Plans &amp; Billing inside the app. Payments are handled securely by Stripe.</p>
            </article>
            <article>
              <h3>What does annual billing cost?</h3>
              <p>Annual prices are shown directly alongside each plan so the billing commitment is clear before signup.</p>
            </article>
            <article>
              <h3>Do you charge per driver or per station?</h3>
              <p>No. Every plan has unlimited drivers and stations. You pay one price for your company workspace.</p>
            </article>
            <article>
              <h3>Need help choosing?</h3>
              <p><Link href="/contact">Contact MetrixIQ</Link> with your site count and current reporting workflow and we can focus on the relevant capability level.</p>
            </article>
          </div>
        </section>
      </PublicPageShell>
    </>
  );
}
