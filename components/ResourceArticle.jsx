import Link from "next/link";
import PublicPageShell from "./PublicPageShell";
import TrackedLink from "./TrackedLink";
import StructuredData from "./StructuredData";
import { buildArticleSchemas, RESOURCE_LIST } from "../lib/seo/resources";
import { RESOURCE_EXTRA_SECTIONS, RESOURCE_FAQS } from "../lib/seo/resourceFaqs";

export default function ResourceArticle({ article }) {
  const others = RESOURCE_LIST.filter((item) => item.slug !== article.slug);
  // Prefer guides of the same kind (import guides next to import guides).
  const sections = [...article.sections, ...(RESOURCE_EXTRA_SECTIONS[article.slug] || [])];
  const faqs = RESOURCE_FAQS[article.slug] || [];
  const related = [...others.filter((item) => item.kind === article.kind), ...others.filter((item) => item.kind !== article.kind)].slice(0, 3);

  return (
    <>
      <StructuredData data={buildArticleSchemas(article)} />
      <PublicPageShell
        eyebrow={article.eyebrow}
        title={article.h1}
        intro={article.intro}
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Resources", href: "/resources" },
          { label: article.title },
        ]}
      >
        <article className="resource-article">
          <div className="resource-meta">
            <span>{article.readingTime}</span>
            <span>Updated {article.updated}</span>
          </div>

          {sections.map((section) => (
            <section key={section.title}>
              <h2>{section.title}</h2>
              {(section.paragraphs || []).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {section.steps?.length ? (
                <ol className="resource-steps">{section.steps.map((item) => <li key={item}>{item}</li>)}</ol>
              ) : null}
              {section.bullets?.length ? (
                <ul>{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>
              ) : null}
            </section>
          ))}

          {faqs.length ? (
            <section className="resource-faq">
              <h2>Frequently asked questions</h2>
              {faqs.map(([question, answer]) => (
                <div key={question}>
                  <h3>{question}</h3>
                  <p>{answer}</p>
                </div>
              ))}
            </section>
          ) : null}

          <section className="resource-product-link resource-trial">
            <span>TRY IT WITH YOUR OWN REPORTS</span>
            <h2>See every driver&apos;s scorecard in minutes</h2>
            <p>Import this week&apos;s Amazon reports and see who needs coaching, which metrics cost you points and how each station is trending. 30-day free trial, no card needed to start.</p>
            <TrackedLink href="/login?mode=register&start=trial" eventParams={{ cta_label: "Start 30-day free trial", cta_location: "resource_article", resource: article.path }}>Start your 30-day free trial →</TrackedLink>
          </section>

          <section className="resource-product-link">
            <span>RELATED METRIXIQ SOLUTION</span>
            <h2>{article.relatedSolutionLabel}</h2>
            <p>See how the ideas in this guide connect to the product workflow inside MetrixIQ.</p>
            <TrackedLink href={article.relatedSolution} eventParams={{ cta_label: "Explore related solution", cta_location: "resource_article", resource: article.path }}>Explore {article.relatedSolutionLabel} →</TrackedLink>
          </section>

          <section className="resource-related">
            <h2>Continue reading</h2>
            <div>
              {related.map((item) => (
                <Link href={item.path} key={item.slug}>
                  <span>{item.eyebrow}</span>
                  <b>{item.title}</b>
                  <small>{item.readingTime}</small>
                </Link>
              ))}
            </div>
          </section>
        </article>
      </PublicPageShell>
    </>
  );
}
