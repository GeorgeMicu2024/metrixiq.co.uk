"use client";

import { useReportWebVitals } from "next/web-vitals";
import { canTrackPublicPage,analyticsLocation,analyticsReferrer } from "../lib/analytics/publicAnalyticsScope";

function metricValue(metric) {
  if (metric.name === "CLS") return Math.round(metric.value * 1000);
  return Math.round(metric.value);
}

export default function WebVitalsReporter() {
  useReportWebVitals((metric) => {
    if (typeof window === "undefined" || typeof window.gtag !== "function" || !canTrackPublicPage(window.location,document.cookie)) return;

    window.gtag("event", "web_vital", {
      metric_name: metric.name,
      metric_id: metric.id,
      metric_value: metricValue(metric),
      metric_delta: Math.round(metric.delta || 0),
      metric_rating: metric.rating || "",
      non_interaction: true,
      page_location:analyticsLocation(window.location.origin,window.location.pathname),
      page_referrer:analyticsReferrer(document.referrer,window.location.origin),
    });
  });

  return null;
}
