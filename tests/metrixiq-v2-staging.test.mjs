import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("V2 keeps existing workspace routing and restricts quick actions to allowed modules",()=>{const dash=source("components/DashboardClient.jsx"),overview=source("components/dashboard/OperationsOverviewV2.jsx");assert.match(dash,/canOpen=\{id=>canAccessNav/);assert.match(overview,/canOpen\(id\)/);assert.match(dash,/case "daily-dispatch"/);assert.match(dash,/case "performance"/);assert.match(dash,/toggleFavorite\(id\)/);assert.match(overview,/fetchImportHistoryV2/);});
test("release build allows only the correct database for each Vercel environment",()=>{const cfg=source("next.config.mjs");assert.match(cfg,/VERCEL_ENV === "production"/);assert.match(cfg,/VERCEL_ENV === "preview"/);assert.match(cfg,/bbljkuwfejslsqoqqwzh\.supabase\.co/);assert.match(cfg,/hsbxqiuvciwalxogqceb\.supabase\.co/);assert.match(cfg,/NEXT_PUBLIC_SUPABASE_URL !== expected/);assert.match(cfg,/throw new Error/);});
test("release excludes synthetic dashboard route and demo import injection",()=>{assert.doesNotMatch(source("components/dashboard/OperationsOverviewV2.jsx"),/demoImports|<em>STAGING<\/em>/);assert.throws(()=>source("app/app/staging-preview/page.jsx"),{code:"ENOENT"});});
