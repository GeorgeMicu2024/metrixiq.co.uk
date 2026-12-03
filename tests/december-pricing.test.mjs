import test from "node:test";
import assert from "node:assert/strict";
import {PLAN_CATALOG,formatPlanPrice} from "../lib/config/plans.js";
import {readFileSync} from "node:fs";
test("December pricing catalog and legacy Stripe webhook compatibility",()=>{
 assert.deepEqual(PLAN_CATALOG.map(p=>[p.key,p.monthlyPence,p.annualPence]),[["free",0,0],["pro",7900,59000],["business",14900,129900],["full",29900,279900]]);
 assert.equal(formatPlanPrice(PLAN_CATALOG[2],"year"),"£1,299");
 assert.equal(formatPlanPrice(PLAN_CATALOG[3],"year"),"£2,799");
 const stripe=readFileSync(new URL("../lib/billing/stripeServer.js",import.meta.url),"utf8");
 for(const id of ["price_1UiiBcB0v0SQ0vlQApmWUNaj","price_1UiiBkB0v0SQ0vlQDHHFIKhN","price_1UiiBmB0v0SQ0vlQVdCo1Q1x","price_1UiiBnB0v0SQ0vlQitvNG1wo","price_1UiiBpB0v0SQ0vlQIijkZbB2","price_1UiiBrB0v0SQ0vlQPqjiP5Ij"])assert.ok(stripe.includes(id));
 assert.ok(stripe.includes("...Object.entries(LEGACY_PRICE_MAP)"));
});
