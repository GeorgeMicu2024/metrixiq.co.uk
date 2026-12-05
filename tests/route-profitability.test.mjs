import test from "node:test";
import assert from "node:assert/strict";
import { toPence, calculateRoute, summarizeRoutes, formatGBP } from "../lib/finance/routeProfitability.mjs";
const route = { revenue:"165.00", driverPay:"100", fuel:"9", vehicle:"20", rescue:"0", other:"0" };
test("currency parses exactly to integer pence", () => {
  assert.equal(toPence("0.01"),1); assert.equal(toPence("12.9"),1290);
  assert.equal(toPence("0"),0); assert.equal(toPence("9999999.99"),999999999);
});
test("unknown and invalid costs are not zero", () => {
  for(const value of ["",null,undefined,false,"-1","1e3","1.001","1,000","Infinity","10000000"]) assert.equal(toPence(value),null);
  assert.deepEqual(calculateRoute({...route,fuel:""}),{complete:false,missing:["fuel"]});
});
test("complete route calculates contribution and margin", () => {
  const r=calculateRoute(route);assert.equal(r.revenue,16500);assert.equal(r.cost,12900);assert.equal(r.profit,3600);assert.equal(r.margin,3600/16500*100);
});
test("loss and zero revenue handled without division by zero", () => {
  const r=calculateRoute({...route,revenue:"0"});assert.equal(r.profit,-12900);assert.equal(r.margin,null);
});
test("aggregate excludes incomplete routes and uses weighted margin", () => {
  const r=summarizeRoutes([route,{...route,revenue:"100"},{...route,vehicle:""}]);
  assert.equal(r.included,2);assert.equal(r.excluded,1);assert.equal(r.lossRoutes,1);assert.equal(r.revenue,26500);assert.equal(r.cost,25800);assert.equal(r.profit,700);assert.equal(r.margin,700/26500*100);
});
test("empty scenarios never return a fabricated margin", () => {
  assert.deepEqual(summarizeRoutes([]),{included:0,excluded:0,revenue:0,cost:0,profit:0,lossRoutes:0,margin:null});
  assert.equal(formatGBP(-1234),"-£12.34");
});

import { financialPayload, fromFinancialRecord, isRouteDate } from "../lib/finance/routeProfitability.mjs";
const dated = {...route,site:"DLS4",routeDate:"2026-12-05",routeCode:"ca_a12"};
test("saved financial payload normalizes route and stores integer pence",()=>{
 const [p]=financialPayload([dated],"org1",["DLS4"]);
 assert.equal(p.organization_id,"org1");assert.equal(p.route_code,"CA_A12");assert.equal(p.revenue_pence,16500);assert.equal(p.driver_pay_pence,10000);assert.equal(p.rescue_pence,0);
 assert.equal("created_by" in p,false);assert.equal(calculateRoute(fromFinancialRecord(p)).profit,3600);
});
test("financial payload rejects unscoped sites and missing fields",()=>{
 assert.throws(()=>financialPayload([dated],"org1",["DZM1"]),/station/);
 assert.throws(()=>financialPayload([{...dated,fuel:""}],"org1",["DLS4"]),/every financial field/);
 assert.throws(()=>financialPayload([dated],"",["DLS4"]),/workspace/);
});
test("financial payload rejects normalized duplicate route keys",()=>{
 assert.throws(()=>financialPayload([dated,{...dated,routeCode:" CA_A12 "}],"org1",["DLS4"]),/Duplicate/);
 assert.equal(financialPayload([dated,{...dated,routeDate:"2026-12-06"}],"org1",["DLS4"]).length,2);
});
test("date validation rejects calendar rollovers",()=>{
 for(const x of ["2026-02-29","2026-04-31","0000-01-01","2026-1-01",""])assert.equal(isRouteDate(x),false);
 assert.equal(isRouteDate("2028-02-29"),true);
});
test("invalid returned monetary values remain unknown",()=>{
 assert.equal(fromFinancialRecord({revenue_pence:null}).revenue,"");
 assert.equal(fromFinancialRecord({revenue_pence:0}).revenue,"0.00");
});

import { financialPeriodKey, analyzeFinancialHistory } from "../lib/finance/routeProfitability.mjs";
test("financial reporting periods use UTC calendar dates and Monday weeks",()=>{
 assert.equal(financialPeriodKey("2026-12-06","week"),"2026-11-30");
 assert.equal(financialPeriodKey("2026-12-07","week"),"2026-12-07");
 assert.equal(financialPeriodKey("2027-01-01","week"),"2026-12-28");
 assert.equal(financialPeriodKey("2026-12-05","month"),"2026-12");
 assert.equal(financialPeriodKey("2026-12-05","day"),"2026-12-05");
 assert.equal(financialPeriodKey("2026-02-30","week"),null);
});
test("financial analytics reconciles station, period and cost breakdown totals",()=>{
 const rows=[dated,{...dated,site:"DZM1",routeDate:"2026-12-07",revenue:"100"}];
 const a=analyzeFinancialHistory(rows,2,"week");
 assert.equal(a.available,true);
 assert.deepEqual(a.byPeriod.map(x=>x.key),["2026-11-30","2026-12-07"]);
 assert.deepEqual(a.bySite.map(x=>x.key),["DLS4","DZM1"]);
 assert.equal(a.summary.profit,700);
 assert.equal(a.byPeriod.reduce((sum,x)=>sum+x.profit,0),700);
 assert.equal(a.bySite.reduce((sum,x)=>sum+x.revenue,0),26500);
 assert.equal(a.costs.reduce((sum,x)=>sum+x.pence,0),25800);
 assert.equal(a.losses[0].profit,-2900);
});
test("financial analytics refuses truncated or corrupt history",()=>{
 assert.equal(analyzeFinancialHistory([dated],2).available,false);
 assert.equal(analyzeFinancialHistory([{...dated,fuel:""}],1).available,false);
 assert.equal(analyzeFinancialHistory([{...dated,site:""}],1).available,false);
 assert.equal(analyzeFinancialHistory([dated],1,"invalid").available,false);
});
test("loss ranking is capped and most negative first",()=>{
 const rows=Array.from({length:12},(_,i)=>({...dated,routeCode:"CA_A"+i,revenue:String(i)}));
 const a=analyzeFinancialHistory(rows,rows.length);
 assert.equal(a.losses.length,10);assert.equal(a.losses[0].profit,-12900);
 assert.equal(a.summary.lossRoutes,12);
});

const driverA="11111111-1111-4111-8111-111111111111";
const driverB="22222222-2222-4222-8222-222222222222";
test("optional driver attribution validates UUID and preserves unassigned records",()=>{
 const [p]=financialPayload([{...dated,driverId:driverA}],"org1",["DLS4"]);
 assert.equal(p.driver_id,driverA);assert.equal(fromFinancialRecord(p).driverId,driverA);
 assert.equal(financialPayload([dated],"org1",["DLS4"])[0].driver_id,null);
 assert.throws(()=>financialPayload([{...dated,driverId:"invalid"}],"org1",["DLS4"]),/driver identity/);
});
test("financial analytics groups by stable driver ID, not names, and includes unassigned",()=>{
 const rows=[{...dated,driverId:driverA},{...dated,routeDate:"2026-12-06",driverId:driverA},{...dated,site:"DZM1",driverId:driverB},{...dated,routeCode:"CA_A13"}];
 const a=analyzeFinancialHistory(rows,rows.length);
 assert.equal(a.available,true);
 assert.equal(a.byDriver.find(r=>r.key===driverA).included,2);
 assert.equal(a.byDriver.find(r=>r.key==="unassigned").included,1);
 assert.equal(a.byDriver.reduce((sum,r)=>sum+r.profit,0),a.summary.profit);
 assert.equal(a.byRoute.length,3);
 assert.equal(a.byRoute.find(r=>r.site==="DLS4"&&r.routeCode===dated.routeCode).included,2);
 assert.equal(a.byRoute.reduce((sum,r)=>sum+r.cost,0),a.summary.cost);
});
