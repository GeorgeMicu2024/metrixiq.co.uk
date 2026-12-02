import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("V2 keeps existing workspace routing and restricts quick actions to allowed modules",()=>{const dash=source("components/DashboardClient.jsx"),overview=source("components/dashboard/OperationsOverviewV2.jsx");assert.match(dash,/canOpen=\{id=>canAccessNav/);assert.match(overview,/canOpen\(id\)/);assert.match(dash,/case "daily-dispatch"/);assert.match(dash,/case "performance"/);assert.match(dash,/toggleFavorite\(id\)/);assert.match(overview,/fetchImportHistoryV2/);});
test("release build allows only the correct database for each Vercel environment",()=>{const cfg=source("next.config.mjs");assert.match(cfg,/VERCEL_ENV === "production"/);assert.match(cfg,/VERCEL_ENV === "preview"/);assert.match(cfg,/bbljkuwfejslsqoqqwzh\.supabase\.co/);assert.match(cfg,/hsbxqiuvciwalxogqceb\.supabase\.co/);assert.match(cfg,/NEXT_PUBLIC_SUPABASE_URL !== expected/);assert.match(cfg,/throw new Error/);});
test("release excludes synthetic dashboard route and demo import injection",()=>{assert.doesNotMatch(source("components/dashboard/OperationsOverviewV2.jsx"),/demoImports|<em>STAGING<\/em>/);assert.throws(()=>source("app/app/staging-preview/page.jsx"),{code:"ENOENT"});});

test("Vercel database isolation is enforced when loading the actual Next config",()=>{
 const config=new URL("../next.config.mjs",import.meta.url).href;
 const staging="https://hsbxqiuvciwalxogqceb.supabase.co";
 const production="https://bbljkuwfejslsqoqqwzh.supabase.co";
 const cases=[
   ["preview",staging,true],["production",production,true],
   ["preview",production,false],["production",staging,false],
   ["preview","",false],["production","",false],["development",staging,false]
 ];
 for(const [environment,url,allowed] of cases){
   const result=spawnSync(process.execPath,["--input-type=module","-e","await import("+JSON.stringify(config)+")"],{encoding:"utf8",env:{...process.env,VERCEL:"1",VERCEL_ENV:environment,NEXT_PUBLIC_SUPABASE_URL:url}});
   assert.equal(result.error,undefined);
   assert.equal(result.status===0,allowed,environment+" / "+url+" must "+(allowed?"pass":"fail"));
   if(!allowed)assert.match(result.stderr,/database assigned to its environment/);
 }
});
