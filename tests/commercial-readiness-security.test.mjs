import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=path=>fs.readFileSync(path,"utf8");

test("Scorecard reads enforce underlying caller row-level security",()=>{
 const sql=read("supabase/migrations/20261202014500_scorecard_tenant_isolation.sql");
 assert.match(sql,/alter view public\.driver_scorecards set \(security_invoker = true\)/);
 assert.match(sql,/revoke all on public\.driver_scorecards from anon/);
});
test("Billing fields cannot be set by ordinary workspace insert or update",()=>{
 const sql=read("supabase/migrations/20261202014600_billing_entitlement_guards.sql");
 assert.match(sql,/revoke insert, update, truncate, trigger on public\.organizations from public, anon, authenticated/);
 assert.match(sql,/grant insert \(name,created_by\) on public\.organizations to authenticated/);
 assert.match(sql,/grant update \(name\) on public\.organizations to authenticated/);
 assert.doesNotMatch(sql,/trial_started_at = null/);
 assert.match(sql,/and public\.organizations\.trial_started_at is null/);
 assert.match(sql,/and stripe_subscription_id is null/);
 assert.match(sql,/if not found then raise exception/);
 assert.match(sql,/m\.role='manager' and exists\(select 1 from public\.organizations org where org\.id=m\.organization_id and org\.created_by=m\.user_id\)/);
 assert.match(sql,/jsonb_build_object\('view_billing',true\) else '\{\}'::jsonb end \|\| coalesce\(o\.permissions/);
});
test("Stripe entitlements follow the actual price rather than stale checkout metadata",()=>{
 const webhook=read("app/api/billing/webhook/route.js");
 const price=webhook.slice(webhook.indexOf("const priceId"),webhook.indexOf("const status = stripeStatusToDatabase"));
 assert.match(price,/const plan = priceInfo\?\.plan \|\| "free"/);
 assert.doesNotMatch(price,/metadataPlan/);
 assert.match(webhook,/stripe\.subscriptions\.retrieve\(event\.data\.object\.id\)/);
 assert.match(webhook,/stripe_subscription_id\.is\.null,stripe_subscription_id\.eq\./);
 assert.doesNotMatch(webhook,/patch\.trial_started_at = null/);
});
test("Billing endpoint checks effective permission using the verified caller token",()=>{
 const server=read("lib/billing/stripeServer.js");
 assert.match(server,/getSupabaseVerifier\(token\)/);
 assert.match(server,/Authorization: `Bearer \$\{token\}`/);
 assert.match(server,/verifier\.rpc\("get_my_effective_permissions"/);
 assert.match(server,/permissions\?\.view_billing !== true/);
 assert.match(server,/error\.statusCode = 403/);
});
