import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("V2 keeps existing workspace routing and restricts quick actions to allowed modules",()=>{const dash=source("components/DashboardClient.jsx"),overview=source("components/dashboard/OperationsOverviewV2.jsx");assert.match(dash,/canOpen=\{id=>canAccessNav/);assert.match(overview,/canOpen\(id\)/);assert.match(dash,/case "daily-dispatch"/);assert.match(dash,/case "performance"/);assert.match(dash,/toggleFavorite\(id\)/);assert.match(overview,/fetchImportHistoryV2/);});
test("V2 staging build cannot use the production backend",()=>{const cfg=source("next.config.mjs");assert.match(cfg,/VERCEL_ENV !== "preview"/);assert.match(cfg,/hsbxqiuvciwalxogqceb\.supabase\.co/);});
