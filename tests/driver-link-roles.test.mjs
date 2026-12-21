import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { authoriseManager, canManageDriverLinks } from "../lib/driverLinks/server.js";

const ORG = "3f2c8a10-5b7e-4c1d-9a2b-6e8f0d1c2b3a";
const DRIVER = "3f2c8a10-5b7e-4c1d-9a2b-6e8f0d1c2b3b";
const USER = "3f2c8a10-5b7e-4c1d-9a2b-6e8f0d1c2b3c";

// Runs the real check against a stand-in for Supabase's HTTP API.
async function attempt(role, manage, staff = false) {
  const env = { ...process.env };
  const realFetch = globalThis.fetch;
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://stub.example", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public", SUPABASE_SERVICE_ROLE_KEY: "server" });
  globalThis.fetch = async (input) => {
    const url = String(input?.url || input);
    let body = [];
    if (url.includes("/auth/v1/user")) body = { id: USER, aud: "authenticated" };
    else if (url.includes("/organization_members")) body = role ? [{ role }] : [];
    else if (url.includes("/platform_admins")) body = staff ? [{ user_id: USER }] : [];
    else if (url.includes("/drivers")) body = [{ id: DRIVER, trid: "T1", full_name: "Test Driver", site: "TST1" }];
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const request = new Request("https://app.example/api/driver-links", { headers: { authorization: "Bearer test" } });
    const result = await authoriseManager(request, ORG, DRIVER, { manage });
    return result.driver.id === DRIVER ? 200 : 0;
  } catch (error) {
    return error.status || error;
  } finally {
    globalThis.fetch = realFetch;
    process.env = env;
  }
}

test("only roles that run operations can change driver links", async () => {
  for (const role of ["owner", "admin", "manager", "dispatcher"]) {
    assert.equal(canManageDriverLinks(role), true, role);
    assert.equal(await attempt(role, true), 200, role);
  }
  assert.equal(canManageDriverLinks("viewer"), false);
  assert.equal(canManageDriverLinks(undefined), false);
  assert.equal(await attempt("viewer", true), 403);
});

test("viewers can still see link status, and platform staff keep full access", async () => {
  assert.equal(await attempt("viewer", false), 200);
  assert.equal(await attempt("viewer", true, true), 200);
  assert.equal(await attempt(null, true, true), 200);
  assert.equal(await attempt(null, false), 403);
});

test("every change to a driver link asks for the manage check", () => {
  const route = fs.readFileSync("app/api/driver-links/route.js", "utf8");
  assert.equal((route.match(/authoriseManager\(request/g) || []).length, 4);
  assert.equal((route.match(/\{ manage: true \}/g) || []).length, 3);
});
