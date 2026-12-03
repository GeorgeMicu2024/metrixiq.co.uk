# Geographic storage budget and release gate

Verified 2026-12-03: Supabase production and staging storage.objects both empty; organization plan Free. Published plan limits: 1 GB file storage, 5 GB uncached and 5 GB cached monthly egress (shared across organization and service usage). No billing upgrade is authorized.

- Keep only public official geography in a future dedicated geographic-data bucket. Never store concession datasets, shipment references or customer address associations there.
- Generate national roads as compressed 10 km cells, hard cap 250 MB total and 2 MB per cell; fail closed if the cap is exceeded. The previous two-cell pilot was 181 KB compressed; that alone does not establish national size.
- Code-Point national reference artifact is 14.8 MB compressed; deployed raw JSON size is distinct. Compress and version reference objects before migrating.
- No storage.objects direct SQL inserts: file bytes must be uploaded via the supported Storage API. The currently connected Supabase tools expose SQL but no object upload operation. Do not provision broad public write access or expose service credentials. Before moving the static data, validate an authorized scoped upload workflow in staging, verify object checksums and read-only access, then cut over after QA.
- Keep current Vercel reference deployment unchanged until replacement is verified. No paid services or production mutation in this stage.

## Verified national build and preview integration

The national CI import (run 47176725531) produced 2,739 cells, 4,067,118 road segments, 2,777,266 named segments, 71,029,424 compressed bytes and a maximum tile of 310,672 bytes for release 2026-10. The preview build installs the pinned OS release into same-origin static assets, reusing the local build cache when available. Each build checks the archive metadata, license, coverage, storage bounds and tile checksums. No Supabase storage changes or paid provider were introduced. Actual Vercel build and served street tile verification remain required before release. Do not retain customer-derived geographic associations in this cache.
