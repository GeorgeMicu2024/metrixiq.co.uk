import "./marketing-base.css";
import "./marketing-trust.css";
import "./marketing-polish.css";
import Landing from "../components/Landing";
import StructuredData from "../components/StructuredData";
import { buildPageMetadata, SITE_URL } from "../lib/seo/site";
import { HOME_FAQS } from "../lib/seo/homeFaqs";

export const metadata = buildPageMetadata({
  title: "Amazon DSP Scorecard Software for UK Delivery Partners",
  description:
    "Driver scorecard, compliance and coaching software for UK Amazon DSPs. Import scorecard, CDF, POD and eMentor reports and see who needs coaching.",
  path: "/",
});

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/#faq`,
  mainEntity: HOME_FAQS.map(([question, answer]) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
};

export default function HomePage() {
  return (
    <>
      <StructuredData data={faqSchema} />
      <Landing />
    </>
  );
}
