import PublicPageShell from "../../components/PublicPageShell";
import { buildPageMetadata } from "../../lib/seo/site";
import { COMPANY, companyLegalLine } from "../../lib/config/company";

export const metadata = buildPageMetadata({
  title: "Terms of Service",
  description: "Read the terms governing access to and use of the MetrixIQ fleet and driver performance intelligence platform.",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <PublicPageShell
      eyebrow="TERMS"
      title="Terms of Service"
      intro="These terms set out the general conditions for access to and use of the MetrixIQ website and software service."
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Terms" }]}
    >
      <section>
        <p><b>Last updated:</b> 30 December 2026</p>
        <h2>Who provides the service</h2>
        <p>{companyLegalLine()} In these terms, &quot;we&quot; and &quot;us&quot; means {COMPANY.operator}.</p>
        <h2>Use of the service</h2>
        <p>
          You must use MetrixIQ lawfully and only for purposes you are authorised to carry out. You are responsible for the accuracy and legitimacy of information uploaded to your workspace and for managing access granted to members of your organisation.
        </p>
      </section>

      <section>
        <h2>Accounts and access</h2>
        <p>
          Account credentials must be kept secure. Workspace owners and administrators are responsible for assigning appropriate roles, permissions and site access. Access may be restricted or suspended where necessary to protect the service, other users or platform security.
        </p>
      </section>

      <section>
        <h2>Operational data and outputs</h2>
        <p>
          MetrixIQ helps organise and analyse operational information provided by users or connected services. Customers remain responsible for validating important operational decisions and for checking source data where accuracy is critical.
        </p>
      </section>

      <section>
        <h2>Prices and payment</h2>
        <p>
          Plan prices are shown in pounds sterling (GBP). We’re not VAT registered, so no VAT is added. Paid plans are billed in advance, monthly or annually, through our payment provider Stripe, and renew automatically until cancelled from Plans &amp; Billing.
        </p>
        <p>
          New workspaces get a 30-day free trial with no card. Money-back guarantee: if MetrixIQ is not right for you, ask us within 30 days of your first payment for a paid plan and we will refund that payment in full. The guarantee applies once per company. Promotional codes are applied at checkout, cannot be combined and follow the terms shown with the offer.
        </p>
      </section>

      <section>
        <h2>Service availability</h2>
        <p>
          We work to keep MetrixIQ reliable, but uninterrupted availability cannot be guaranteed. Features may evolve as the service is improved, secured or adapted to changes in operational data sources.
        </p>
      </section>

      <section>
        <h2>Acceptable use</h2>
        <p>
          You must not attempt to bypass access controls, interfere with platform security, misuse another organisation's data, reverse engineer protected service components where prohibited by law, or use the platform for unlawful activity.
        </p>
      </section>
    </PublicPageShell>
  );
}
