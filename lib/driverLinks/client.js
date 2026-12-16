import { getSupabaseBrowserClient } from "../supabase/client";

// Browser helpers for /api/driver-links. Every call sends the manager's
// Supabase session so the server can check workspace and site access.

async function call(method, params, body) {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("Please sign in again.");
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value != null && value !== "")).toString();
  const response = await fetch("/api/driver-links" + (query ? "?" + query : ""), {
    method,
    headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Driver link could not be updated.");
  return payload;
}

export const fetchDriverLink = (organizationId, driverId) =>
  call("GET", { organization_id: organizationId, driver_id: driverId }).then((payload) => payload.link);

export const fetchDriverLinkStatuses = (organizationId) =>
  call("GET", { organization_id: organizationId }).then((payload) => payload.links || {});

export const createDriverLink = (organizationId, driverId, renew = false, site = "") =>
  call("POST", {}, { organization_id: organizationId, driver_id: driverId, renew, site: site || undefined }).then((payload) => payload.link);

export const createDriverLinks = (organizationId, driverIds, site = "") =>
  call("POST", {}, { organization_id: organizationId, driver_ids: driverIds, site: site || undefined });

export const turnOffDriverLink = (organizationId, driverId) =>
  call("DELETE", { organization_id: organizationId, driver_id: driverId }).then((payload) => payload.link);

export function driverLinkUrl(link) {
  if (!link?.path || typeof window === "undefined") return "";
  return window.location.origin + link.path;
}

export function seenLabel(status) {
  if (!status?.active && !status?.lastViewedAt && !status?.createdAt) return "No link yet";
  if (!status.lastViewedAt) return "Not opened yet";
  const when = new Date(status.lastViewedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return "Seen " + when + (status.viewCount > 1 ? " · opened " + status.viewCount + " times" : "");
}

export { driverLinkMessage } from "./message.js";

export function expiryLabel(status) {
  if (!status?.expiresAt) return "";
  const when = new Date(status.expiresAt);
  if (status.expired || when.getTime() <= Date.now()) return "Expired";
  return "Works until " + when.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });
}
