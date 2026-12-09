// Custom solution enquiries from the public website. Pure helpers: the API
// route (app/api/custom-request) does the sending through Resend.

export const CUSTOM_REQUEST_TYPES = Object.freeze([
  "General enquiry",
  "Book a demo",
  "Free setup / moving from another tool",
  "Custom reports",
  "Wave plan automation",
  "Custom dashboards",
  "Rota planning",
  "Workflow automation",
  "Excel / CSV / PDF processing",
  "Other requirements",
]);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (value, max) => String(value ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);

export function customRequestConfig(env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  const from = String(env.CUSTOM_REQUEST_FROM || env.LIFECYCLE_EMAIL_FROM || "").trim();
  // CUSTOM_REQUEST_TO is a private inbox (never shown on the site); otherwise
  // enquiries go to the public contact email.
  const to = String(env.CUSTOM_REQUEST_TO || env.CONTACT_EMAIL || env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();
  return { enabled: Boolean(apiKey && from && EMAIL.test(to)), apiKey, from, to };
}

// Returns { ok: true, value } or { ok: false, error } with a message a visitor can act on.
export function validateCustomRequest(input) {
  if (!input || typeof input !== "object") return { ok: false, error: "Please fill in the form." };
  // Hidden "website" field: people never see it, simple bots fill it in.
  if (clean(input.website, 200)) return { ok: false, error: "spam" };
  const value = {
    company: clean(input.company, 120),
    email: clean(input.email, 160),
    type: clean(input.type, 60),
    sites: clean(input.sites, 6),
    requirements: clean(input.requirements, 1400),
  };
  if (!value.company) return { ok: false, error: "Please enter your company name." };
  if (!EMAIL.test(value.email)) return { ok: false, error: "Please enter a valid work email." };
  if (!CUSTOM_REQUEST_TYPES.includes(value.type)) return { ok: false, error: "Please choose a type of solution." };
  if (value.sites && !/^\d{1,5}$/.test(value.sites)) return { ok: false, error: "Number of sites must be a whole number." };
  if (value.requirements.length < 10) return { ok: false, error: "Please write a little more in your message." };
  return { ok: true, value };
}

export function customRequestText(value) {
  return [
    "Hello MetrixIQ,",
    "",
    value.type === "General enquiry" ? "I have a question about MetrixIQ." : value.type === "Book a demo" ? "I would like to book a demo." : value.type.startsWith("Free setup") ? "I would like free setup for my workspace." : "I would like to discuss a custom solution.",
    "",
    "Company: " + value.company,
    "Contact email: " + value.email,
    "Solution type: " + value.type,
    "Number of sites: " + (value.sites || "Not specified"),
    "",
    "Message:",
    value.requirements,
    "",
  ].join("\n");
}

export function buildCustomRequestEmail(value) {
  return {
    subject: "MetrixIQ " + value.type.toLowerCase() + ": " + value.company.replace(/[\r\n]+/g, " "),
    text: customRequestText(value),
  };
}
