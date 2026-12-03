// Browser side: send one crash report to /api/client-error. Never throws.
const sent = new Set();
// Lost connection or a cancelled request is not a bug in MetrixIQ.
const IGNORED = /Failed to fetch|Load failed|NetworkError|network error|AbortError|aborted|ResizeObserver loop|ChunkLoadError|Loading chunk/i;

export function sendClientError(error, extra = {}) {
  try {
    if (typeof window === "undefined") return;
    const message = String(error?.message || error || "Unknown error").slice(0, 1000);
    if (IGNORED.test(message) || IGNORED.test(String(error?.name || ""))) return;
    const key = message + "|" + window.location.pathname;
    if (sent.has(key) || sent.size > 20) return;
    sent.add(key);
    const body = JSON.stringify({
      name: String(error?.name || "Error").slice(0, 120),
      message,
      stack: String(error?.stack || "").slice(0, 4000),
      digest: error?.digest ? String(error.digest).slice(0, 80) : undefined,
      path: window.location.pathname + window.location.search,
      ...extra,
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/client-error", new Blob([body], { type: "application/json" }));
    } else {
      fetch("/api/client-error", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
    }
  } catch {}
}
