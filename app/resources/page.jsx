import Link from "next/link";
import PublicPageShell from "../../components/PublicPageShell";
import TrackedLink from "../../components/TrackedLink";
import StructuredData from "../../components/StructuredData";
import { buildPageMetadata } from "../../lib/seo/site";
import { DSP_ARTICLE_LIST, GENERAL_RESOURCE_LIST, IMPORT_GUIDE_LIST, resourceHubSchema } from "../../lib/seo/resources";

export const metadata = buildPageMetadata({
  title: "Delivery Operations Performance Resources",
  description:
    "Guides for UK Amazon DSPs: the DSP scorecard explained, cutting CDF and DNR concessions, eMentor coaching, and step-by-step report import guides.",
  path: "/resources",
});

export default function ResourcesPage() {
  return (
    <>
      <StructuredData data={resourceHubSchema()} />
      <PublicPageShell
        eyebrow="RESOURCES"
        title="Practical guides for better delivery operations."
        intro="Clear, operational guidance on driver performance, scorecards, compliance, coaching, fleet KPIs and data quality."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Resources" }]}
      >
        <section>
          <h2>Guides for Amazon Delivery Service Partners</h2>
          <p>
            Practical advice for UK DSP owners and managers on the weekly scorecard, customer feedback, concessions and driver safety.
          </p>
          <div className="resource-grid">
            {DSP_ARTICLE_LIST.map((article) => (
              <Link href={article.path} key={article.slug}>
                <span>{article.eyebrow}</span>
                <h3>{article.title}</h3>
                <p>{article.description}</p>
                <div><small>{article.readingTime}</small><b>Read guide →</b></div>
              </Link>
            ))}
          </div>
        </section>

        <section id="import-guides">
          <h2>Step-by-step import guides</h2>
          <p>
            How to download each Amazon and eDriving report and import it into MetrixIQ, and where you will see the results.
          </p>
          <div className="resource-grid">
            {IMPORT_GUIDE_LIST.map((article) => (
              <Link href={article.path} key={article.slug}>
                <span>{article.eyebrow}</span>
                <h3>{article.title}</h3>
                <p>{article.description}</p>
                <div><small>{article.readingTime}</small><b>Read guide →</b></div>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <h2>Performance and operations guides</h2>
          <p>
            These guides focus on the management work behind the metrics: choosing useful KPIs, separating performance from data-quality problems, reviewing trends across reporting periods and turning operational evidence into consistent follow-up.
          </p>
          <div className="resource-grid">
            {GENERAL_RESOURCE_LIST.map((article) => (
              <Link href={article.path} key={article.slug}>
                <span>{article.eyebrow}</span>
                <h3>{article.title}</h3>
                <p>{article.description}</p>
                <div><small>{article.readingTime}</small><b>Read guide →</b></div>
              </Link>
            ))}
          </div>
        </section>

        <section className="public-callout">
          <h2>Turn the guidance into a repeatable workflow</h2>
          <p>MetrixIQ connects driver performance, compliance, coaching and reporting so the same operational evidence can move from analysis into action.</p>
          <div className="public-actions">
            <TrackedLink className="primary" href="/solutions" eventParams={{ cta_label: "Explore solutions", cta_location: "resources_hub" }}>Explore solutions</TrackedLink>
            <TrackedLink href="/login?mode=register" eventParams={{ cta_label: "Get started", cta_location: "resources_hub" }}>Get started</TrackedLink>
          </div>
        </section>
      </PublicPageShell>
    </>
  );
}
