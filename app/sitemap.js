import { PUBLIC_PAGES, SITE_URL } from "../lib/seo/site";
import { RESOURCE_LIST } from "../lib/seo/resources";
import { USE_CASE_LIST } from "../lib/seo/useCasePages";

// Date of the last real change to the main public pages (titles and headings 01.01.2027).
// Guides use their own isoDate. Update this when page content changes.
const PAGES_UPDATED = "2027-01-01";

export default function sitemap() {
  const pages = PUBLIC_PAGES.map((page) => ({
    url: `${SITE_URL}${page.path === "/" ? "" : page.path}`,
    lastModified: page.updated || PAGES_UPDATED,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));

  const resources = RESOURCE_LIST.map((article) => ({
    url: `${SITE_URL}${article.path}`,
    lastModified: article.isoDate || PAGES_UPDATED,
    changeFrequency: "monthly",
    priority: 0.75,
  }));

  const useCases = USE_CASE_LIST.map((page) => ({
    url: `${SITE_URL}${page.path}`,
    lastModified: PAGES_UPDATED,
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  return [...pages, ...resources, ...useCases];
}
