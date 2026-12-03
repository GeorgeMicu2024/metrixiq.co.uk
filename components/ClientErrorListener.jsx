"use client";
import { useEffect } from "react";
import { sendClientError } from "../lib/monitoring/clientReport";

// Catches crashes that happen outside React (button handlers, uploads, timers).
export default function ClientErrorListener() {
  useEffect(() => {
    const onError = (event) => {
      // Ignore errors from browser extensions and other sites' scripts.
      if (event?.filename && !String(event.filename).startsWith(window.location.origin)) return;
      if (event?.error) sendClientError(event.error);
    };
    const onRejection = (event) => {
      const reason = event?.reason;
      if (reason instanceof Error) sendClientError(reason, { name: reason.name || "UnhandledRejection" });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
