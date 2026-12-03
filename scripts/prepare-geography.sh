#!/usr/bin/env bash
set -euo pipefail
# Only hosted Vercel builds install the public reference. Local QA uses synthetic fixtures.
if [[ "${VERCEL:-}" != "1" ]]; then exit 0; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Pin the independently validated national archive. Fail closed on unexpected changes.
export CODEPOINT_EXPECTED_RELEASE=2026-11
export CODEPOINT_EXPECTED_SHA256=2b1718d5f63d4eabb44c61c7b801586908f0cc7cf820844affa97ed2ce4c439a
bash scripts/import-codepoint-open.sh "$work" public/geo/codepoint

# Install the validated, compressed public street tiles into the same-origin static directory.
bash scripts/install-street-reference.sh public/geo/streets .next/cache/metrixiq-street-reference
