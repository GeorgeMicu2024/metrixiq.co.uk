"use client";

import { useEffect } from "react";

// Tells the manager the driver opened the link, which tab they read and for
// how long. Runs only in a real browser: link previews do not run scripts.
export default function SeenBeacon({ token, view = "week" }) {
  useEffect(() => {
    let first = false;
    const key = "mx-seen-" + token;
    try { first = !sessionStorage.getItem(key); sessionStorage.setItem(key, "1"); } catch { first = true; }
    const send = (body, beacon = false) => {
      const payload = JSON.stringify({ token, view, ...body });
      if (beacon && navigator.sendBeacon) {
        navigator.sendBeacon("/api/driver-links/seen", new Blob([payload], { type: "application/json" }));
        return;
      }
      fetch("/api/driver-links/seen", { method: "POST", headers: { "content-type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
    };
    send({ first });

    // Time on the page counts only while it is on screen.
    let shownAt = document.visibilityState === "visible" ? Date.now() : 0;
    let seconds = 0;
    const flush = () => {
      if (shownAt) { seconds += (Date.now() - shownAt) / 1000; shownAt = 0; }
      if (seconds >= 2) send({ seconds: Math.round(seconds) }, true);
      seconds = 0;
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") shownAt = Date.now();
      else flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [token, view]);
  return null;
}
