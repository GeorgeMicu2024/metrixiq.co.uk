import test from "node:test";
import assert from "node:assert/strict";
import {buildWeeklyConcessionCoverage,fetchWeeklyConcessionCoverage} from "../lib/analytics/weeklyConcessionCoverage.js";

const row=(site,year,week,driver,dnr,extra={})=>({organization_id:"org-a",site,week_label:"W"+week,driver_trid:driver,dnr,source_file:"DSP_Associates_Concessions_"+site+"_"+year+"-W"+week+".csv",updated_at:"2026-12-01",...extra});
const scope={organizationId:"org-a",site:"all",start:"2026-11-09",end:"2026-12-06"};
test("all sites include verified complete weeks; DZM1 overlap is reconciled, not added",()=>{
 const rows=[row("DLS4",2026,"46","A",4),row("DLS4",2026,"47","A",68),row("DLS4",2026,"48","B",153),row("DDD2",2026,"46","C",239),row("DZM1",2026,"46","D",20),row("DZM1",2026,"47","E",52),row("DZM1",2026,"48","F",70),row("DLS4",2025,"46","X",1000),row("DLS2",2026,"45","X",1000),row("DLS2",2026,"46","X",1000,{organization_id:"org-b"})];
 const delivery=[{organization_id:"org-a",week_label:"W46",driver_trid:"D",concessions_count:51,source_file:"DSP_Delivery_Concessions_DZM1_2026-W46.csv"}];
 const r=buildWeeklyConcessionCoverage(rows,delivery,scope);
 assert.equal(r.total,637);
 assert.deepEqual(r.sites,[{site:"DDD2",count:239},{site:"DLS4",count:225},{site:"DZM1",count:173}]);
 assert.equal(r.reportCount,7);
 assert.equal(buildWeeklyConcessionCoverage(rows,delivery,{...scope,site:"DZM1"}).total,173);
 assert.equal(buildWeeklyConcessionCoverage(rows,delivery,{...scope,allowedSites:["DLS4"]}).total,225);
});
test("reimports use latest count, partial weeks and unverified years are not invented",()=>{
 const rows=[row("DLS4",2026,"46","A",9),row("DLS4",2026,"46","A",3,{updated_at:"2026-12-02"}),row("DLS4",2026,"47","B",7),row("DLS4",2026,"48","C",99,{source_file:"unknown.csv"})];
 const r=buildWeeklyConcessionCoverage(rows,[],{...scope,start:"2026-11-10"});
 assert.equal(r.total,7);
 assert.equal(r.partialReports,1);
 assert.equal(r.unverifiedReports,1);
 assert.equal(buildWeeklyConcessionCoverage(rows,[],scope).total,10);
});
test("source fetch enforces station filter, supports abort and excludes supplemental source out of scope",async()=>{
 const calls=[];
 const mock={from(table){calls.push(["table",table]);const q={select(){return q;},eq(k,v){calls.push(["eq",k,v]);return q;},in(k,v){calls.push(["in",k,v]);return q;},abortSignal(){return q;},order(){return q;},async range(){return {data:[row("DLS4",2026,"46","A",4)],error:null};}};return q;}};
 const r=await fetchWeeklyConcessionCoverage(mock,{...scope,site:"DLS4",allowedSites:["DLS4"],includeSupplemental:true});
 assert.equal(r.total,4);
 assert.deepEqual(calls,[["table","concessions_weekly_snapshots"],["eq","organization_id","org-a"],["eq","site","DLS4"]]);
 await assert.rejects(fetchWeeklyConcessionCoverage(mock,{...scope,site:"DZM1",allowedSites:["DLS4"]}),/scope/);
});
