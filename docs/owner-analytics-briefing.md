# Owner Analytics Briefing

This is an owner-only feature. It is disabled until the server-only `OWNER_ANALYTICS_USER_ID` variable is configured to the verified Supabase Auth UUID of the intended owner for that environment. Do not set it from a public environment variable or assign production access to a preview account. The API verifies the bearer token using Supabase Auth and checks the platform-admin RPC before reading counts or reporting traffic. Responses are private and non-cacheable.

Registration counts are exact counts of created profiles using the existing server-side Supabase service role, if configured. There is no migration. Website analytics use the existing consent-based GA4 tracking; no new cookies or trackers are introduced. Configure a dedicated Google Cloud service account with read-only access (Viewer) on the existing GA4 property, enable the Analytics Data API, and set server-only `GA4_PROPERTY_ID`, `GA4_SERVICE_ACCOUNT_EMAIL`, and `GA4_PRIVATE_KEY` in the intended Vercel environment. Do not commit credentials. Set the GA4 property timezone to Europe/London if reporting periods need to align. GA4 reporting can lag and excludes users who decline analytics consent. The API displays unavailable values as unavailable rather than invented traffic.

Preview QA: check owner (popup once per login, close, reopen, sign out/in), regular user (403 and no UI), anonymous request (401), missing GA credentials (registration counts only), populated GA credentials (compare with GA4 reports), mobile viewport, and login regressions. Do not promote until owner configuration and isolated staging tests are complete.

## Public marketing scope

The client allowlists marketing paths on the production hostname, requires analytics cookie consent, sends explicit page views with sanitized URLs and excludes private/auth/driver routes. Reports also filter to the same public paths. Before production activation, turn off GA4 Enhanced measurement on the web stream to avoid automatic history/form/outbound event collection outside the explicit instrumentation. Test public-to-private and back navigation plus consent rejection and revocation with network inspection. Existing analytics may be enabled on the previous production build; do not accept analytics cookies in private areas until the scoped build is released.

## Expanded owner briefing

Lifetime GA4 totals are queried directly from 2026-12-06 (tracking setup date), never summed across daily unique-user counts. The five date windows fit in a single core batch. Realtime counts are property-wide and labelled separately; public page and channel summaries for the last 30 days are optional independent reports. Missing/thresholded reports remain unavailable. Registration/visitor ratio is descriptive and is not attributed conversion. No credentials or private paths are added to the browser response. Refresh runs through the existing owner-only API.
