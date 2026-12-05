// Marketing content George fills in later. Sections that use these stay
// hidden on the website while they are empty, so nothing half-finished shows.

// Where "Book a demo" buttons go. Put a Calendly (or similar) https link here
// to let people pick a time; leave empty to send them to the Contact page.
export const DEMO_BOOKING_URL = "";

// A short product video (1-2 minutes). Either a YouTube link or a file in
// public/ such as "/videos/metrixiq-tour.mp4". Empty = no video section.
export const DEMO_VIDEO_URL = "/videos/metrixiq-tour.mp4";

// Customer quotes. Only add real quotes, with the customer's permission.
// Example: { quote: "We stopped rebuilding the scorecard spreadsheet every Monday.", name: "Jane Smith", role: "Operations Manager", company: "Example Logistics Ltd" }
export const TESTIMONIALS = [];

export function demoHref() {
  return /^https:\/\//.test(DEMO_BOOKING_URL) ? DEMO_BOOKING_URL : "/contact#demo";
}

// A video file served by this site (public/videos). Returns "" for anything else.
export function videoFileUrl(value = DEMO_VIDEO_URL) {
  const path = String(value || "").trim();
  return /^\/videos\/[A-Za-z0-9_-]+\.mp4$/.test(path) ? path : "";
}

// Turns a normal YouTube link into a privacy-friendly embed link (no cookies until play).
export function videoEmbedUrl(value = DEMO_VIDEO_URL) {
  try {
    const url = new URL(String(value || "").trim());
    let id = "";
    if (url.hostname === "youtu.be") id = url.pathname.slice(1);
    else if (/(^|\.)youtube\.com$/.test(url.hostname)) {
      id = url.searchParams.get("v") || (url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/) || [])[1] || "";
    }
    return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : "";
  } catch {
    return "";
  }
}

export function publishedTestimonials(list = TESTIMONIALS) {
  return (Array.isArray(list) ? list : []).filter(
    (item) => item && String(item.quote || "").trim() && String(item.name || "").trim()
  );
}
