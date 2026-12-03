import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyBriefing } from "../lib/dashboard/dailyBriefing.js";
const base={period_label:"2026 W48",generated_at:"2026-12-03T09:00:00Z",alerts:{repeat_concessions:3,iadc:2,fico:0,dcr_drop:1},coaching:{overdue:4}};
test("briefing shows real positive categories with their reporting period",()=>{
 const b=buildDailyBriefing(base);
 assert.equal(b.period,"2026 W48");
 assert.deepEqual(b.issues.map(x=>[x.id,x.count]),[["concessions",3],["iadc",2],["dcr",1],["coaching",4]]);
 assert.equal(b.unknown.length,0);
 assert.equal(b.allClear,false);
});
test("briefing omits categories outside module permissions",()=>{
 const b=buildDailyBriefing(base,id=>id==="iadc");
 assert.deepEqual(b.issues.map(x=>x.id),["iadc"]);
 assert.equal(b.available,1);
});
test("missing reporting evidence never becomes an all-clear",()=>{
 for(const summary of [null,{alerts:base.alerts},{...base,generated_at:"invalid"},{...base,period_label:""}]){
  const b=buildDailyBriefing(summary);
  assert.equal(b.issues.length,0);assert.equal(b.unknown.length,5);assert.equal(b.allClear,false);
 }
 const b=buildDailyBriefing({...base,alerts:{repeat_concessions:0,iadc:0,fico:0,dcr_drop:0},coaching:{}});
 assert.equal(b.unknown.length,1);assert.equal(b.allClear,false);
});
test("explicit zero counts are distinguished from missing and invalid counts",()=>{
 const zero={...base,alerts:{repeat_concessions:0,iadc:0,fico:0,dcr_drop:0},coaching:{overdue:0}};
 assert.equal(buildDailyBriefing(zero).allClear,true);
 assert.equal(buildDailyBriefing(zero,()=>false).allClear,false);
 assert.equal(buildDailyBriefing({...zero,alerts:{...zero.alerts,iadc:-1}}).allClear,false);
});
