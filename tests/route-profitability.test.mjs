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
