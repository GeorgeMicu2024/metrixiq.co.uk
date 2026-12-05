"use client";

import { useEffect } from "react";

// Tells the manager the driver opened the link. Runs only in a real browser,
// once per page load.
export default function SeenBeacon({ token }) {
  useEffect(() => {
    const key = "mx-seen-" + token;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch {}
    fetch("/api/driver-links/seen", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
      keepalive: true,
    }).catch(() => {});
  }, [token]);
  return null;
}
