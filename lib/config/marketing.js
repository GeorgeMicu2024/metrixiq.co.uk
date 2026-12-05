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

// Offers for new customers. A code must exist as a Stripe promotion code
// (Stripe > Product catalogue > Coupons) before it is put here; the offer
// stays hidden on the website while its code is empty.
export const FOUNDING_OFFER = Object.freeze({
  code: "FOUNDING20",
  spots: 20,
  percentOff: 50,
  months: 3,
});

export const SWITCH_OFFER = Object.freeze({
  code: "SWITCH2",
  freeMonths: 2,
});

// Money-back guarantee on the first payment (refunded by hand in Stripe).
export const MONEY_BACK_DAYS = 30;

export function offerLive(offer) {
  return /^[A-Z0-9]{4,20}$/.test(String(offer?.code || ""));
}

// What per-station tools cost, from competitors' published UK prices
// (checked December 2026): about $25/week (~£85/month) to £78/week
// (~£340/month) for each station.
export const PER_STATION_MONTHLY = Object.freeze({ low: 85, high: 340 });

export function stationCostComparison(stations, { low = PER_STATION_MONTHLY.low, high = PER_STATION_MONTHLY.high, flat = 149 } = {}) {
  const count = Math.min(50, Math.max(1, Math.round(Number(stations) || 1)));
  const perStationLow = count * low;
  const perStationHigh = count * high;
  return {
    stations: count,
    perStationLow,
    perStationHigh,
    flat,
    saveLow: Math.max(0, perStationLow - flat),
    saveHigh: Math.max(0, perStationHigh - flat),
  };
}
