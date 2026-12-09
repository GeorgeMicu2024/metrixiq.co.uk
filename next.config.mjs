// Enforce environment separation for every Vercel build, including release previews.
if (process.env.VERCEL) {
  const expected = process.env.VERCEL_ENV === "production"
    ? "https://bbljkuwfejslsqoqqwzh.supabase.co"
    : process.env.VERCEL_ENV === "preview"
      ? "https://hsbxqiuvciwalxogqceb.supabase.co"
      : null;
  if (!expected || process.env.NEXT_PUBLIC_SUPABASE_URL !== expected) {
    throw new Error("MetrixIQ deployment requires the database assigned to its environment.");
  }
}
// Content-Security-Policy, enforced: the full allow-list of outside services
// MetrixIQ uses. It ran report-only from 4 to 9 December 2026; the only report
// was data: fetches (Daily Dispatch, /blob), now allowed in connect-src.
// Anything blocked is still reported to /api/csp-report (Vercel logs).
// Inline scripts stay allowed because Next.js and the JSON-LD/analytics snippets
// are inline on statically generated pages.
const enforcedContentSecurityPolicy = [
  "default-src 'self'",
  // Google Analytics (after consent) and Tesseract OCR worker/core from jsDelivr.
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.googletagmanager.com https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // Supabase (database, auth, realtime), Analytics, OCR language data.
  "connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self' blob: data:",
  "frame-src 'self' https://www.youtube-nocookie.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "report-uri /api/csp-report",
].join("; ");

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "Content-Security-Policy", value: enforcedContentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const noIndexHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
];

const nextConfig = {
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  // The homepage hero photo is Amazon's own picture. Next.js resizes it and
  // serves it as AVIF/WebP from our domain (cached), instead of the browser
  // downloading the full-size original from assets.aboutamazon.com.
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [{ protocol: "https", hostname: "assets.aboutamazon.com", pathname: "/**" }],
    minimumCacheTTL: 2678400,
  },
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.68.111"],

  async redirects() {
    return [
      { source: "/security.txt", destination: "/.well-known/security.txt", permanent: true },
      { source: "/guides", destination: "/resources", permanent: true },
      { source: "/blog", destination: "/resources", permanent: true },
      { source: "/driver-scorecards", destination: "/driver-performance-scorecards", permanent: true },
      { source: "/fleet-management-software", destination: "/fleet-performance-management", permanent: true },
      { source: "/fleet-compliance-software", destination: "/fleet-compliance-monitoring", permanent: true },
      { source: "/driver-coaching", destination: "/driver-coaching-software", permanent: true },
      { source: "/fleet-analytics", destination: "/fleet-data-analytics", permanent: true },
    ];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/app/:path*",
        headers: noIndexHeaders,
      },
      {
        source: "/auth/:path*",
        headers: noIndexHeaders,
      },
      {
        source: "/login",
        headers: noIndexHeaders,
      },
      {
        // Personal driver scorecard links: never indexed, token never sent on.
        source: "/d/:path*",
        headers: [...noIndexHeaders, { key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/api/:path*",
        headers: noIndexHeaders,
      },
    ];
  },
};

export default nextConfig;
