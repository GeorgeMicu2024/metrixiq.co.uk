import test from "node:test";
import assert from "node:assert/strict";
import { forecastWeekly, historyForecastBaseline, forecastVolumeSensitivity } from "../lib/finance/financialForecast.mjs";
const assumptions={routes:"140",revenuePerRoute:"165.00",costPerRoute:"129.00",fixedWeeklyCost:"1200"};
test("weekly forecast calculates exact pence and break-even volume",()=>{
 const r=forecastWeekly(assumptions);
 assert.equal(r.available,true);assert.equal(r.revenue,2310000);assert.equal(r.variableCost,1806000);assert.equal(r.totalCost,1926000);assert.equal(r.contribution,384000);assert.equal(r.breakEvenRoutes,34);assert.equal(r.breakEvenRevenuePerRoute,13758);
});
test("missing, invalid and fractional volumes fail without invented assumptions",()=>{
 for(const patch of [{routes:""},{routes:"1.5"},{routes:"10001"},{costPerRoute:""},{fixedWeeklyCost:"-10"},{revenuePerRoute:"Infinity"}])assert.equal(forecastWeekly({...assumptions,...patch}).available,false);
});
test("zero volume and negative unit contribution are handled explicitly",()=>{
 const zero=forecastWeekly({...assumptions,routes:"0"});
 assert.equal(zero.contribution,-120000);assert.equal(zero.margin,null);assert.equal(zero.breakEvenRevenuePerRoute,null);
 const negative=forecastWeekly({...assumptions,revenuePerRoute:"100"});
 assert.equal(negative.breakEvenRoutes,null);assert.ok(negative.contribution<0);
});
test("volume sensitivity preserves rates and overhead with bounded route volume",()=>{
 const r=forecastVolumeSensitivity(assumptions);
 assert.deepEqual(r.map(x=>x.volume),[112,140,168]);
 assert.deepEqual(r.map(x=>x.contribution),[283200,384000,484800]);
 assert.equal(forecastVolumeSensitivity({...assumptions,routes:"10000"})[2].volume,10000);
 assert.deepEqual(forecastVolumeSensitivity({...assumptions,routes:""}),[]);
});
const route={site:"DLS4",routeDate:"2026-12-05",routeCode:"CA_A12",revenue:"165",driverPay:"100",fuel:"9",vehicle:"20",rescue:"0",other:"0"};
const history={rows:[route,{...route,routeCode:"CA_A13",revenue:"170"}],count:2,from:"2026-12-01",to:"2026-12-07",site:"DLS4"};
test("historical baseline uses only complete selected saved records",()=>{
 const b=historyForecastBaseline(history);
 assert.equal(b.revenuePerRoute,"167.50");assert.equal(b.costPerRoute,"129.00");assert.equal(b.count,2);
 for(const invalid of [{...history,count:3},{...history,rows:[route,route]},{...history,from:"2026-12-06"},{...history,rows:[{...route,fuel:""}],count:1}])assert.equal(historyForecastBaseline(invalid),null);
});
