import { createHmac, timingSafeEqual } from "node:crypto";

// A driver link token is "<link id>.<signature>". The link id is the saved
// row's UUID written as base64url; the signature is an HMAC of that id made
// with a server-only secret. Nothing secret is stored in the database: a link
// is valid only while its row exists and the signature matches.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function secret() {
  const value = process.env.DRIVER_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!value) throw new Error("Driver links are not configured on the server.");
  return value;
}

function uuidToBase64Url(id) {
  return Buffer.from(String(id).replaceAll("-", ""), "hex").toString("base64url");
}

function base64UrlToUuid(value) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(value)) return null;
  const hex = Buffer.from(value, "base64url").toString("hex");
  if (hex.length !== 32) return null;
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return UUID.test(id) ? id : null;
}

function signature(id, key) {
  return createHmac("sha256", key).update("metrixiq-driver-link:v1:" + String(id).toLowerCase()).digest().subarray(0, 18).toString("base64url");
}

export function signDriverLink(id, key = secret()) {
  if (!UUID.test(String(id || ""))) throw new Error("Invalid driver link id.");
  return `${uuidToBase64Url(id)}.${signature(id, key)}`;
}

export function verifyDriverLink(token, key = secret()) {
  const [encodedId, sig, extra] = String(token || "").split(".");
  if (!encodedId || !sig || extra !== undefined) return null;
  const id = base64UrlToUuid(encodedId);
  if (!id) return null;
  const expected = Buffer.from(signature(id, key));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return id;
}

export function driverLinkPath(id, key) {
  return "/d/" + signDriverLink(id, key);
}
