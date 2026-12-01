import test from "node:test";
import assert from "node:assert/strict";
import { DASHBOARD_METRIC_SELECT, DRIVER_METRIC_SELECT, restoreDashboardMetricRow, fetchAllDriverMetricRows } from "../lib/data/driverMetrics.js";

test("Compact dashboard retains site evidence and exact scorecard fallback semantics",()=>{
  const projected={driver_id:"a",site:null,week_label:"W47",dcr:99.1,drivers:{site:"DZM1"},activity_site:"DLS4",mentor_station:"DLS2",raw_dcr:98.8,raw_lor:null,raw_cc:97.4,scorecard_payload:{dsc_dpmo:140,lor:null}};
  const restored=restoreDashboardMetricRow(projected);
  assert.equal(restored.dcr,99.1);
  assert.equal(restored.drivers.site,"DZM1");
  assert.equal(restored.raw_data.activity_site,"DLS4");
  assert.equal(restored.raw_data.mentor.station,"DLS2");
  assert.equal(restored.raw_data.dcr,98.8);
  assert.equal(restored.raw_data.cc,97.4);
  assert.equal(restored.raw_data.scorecard.dsc_dpmo,140);
  assert.equal(restored.raw_data.scorecard.lor,null);
  assert.equal(restored.raw_data.scorecard.cc,undefined);
  assert.equal(restored.raw_dcr,undefined);
  assert.ok(DASHBOARD_METRIC_SELECT.includes("scorecard_payload:raw_data->scorecard"));
  assert.ok(!DASHBOARD_METRIC_SELECT.split(",").includes("raw_data"));
});

test("Compact history retains pagination, organization filter and full-data fallback",async()=>{
  const requests=[];
  const db={from(table){
    const req={table};
    const builder={
      select(value){req.select=value;return this},
      eq(key,value){req.filter=[key,value];return this},
      order(){return this},
      range(start,end){req.range=[start,end];requests.push(req);return this},
      then(resolve){
        return Promise.resolve(req.select===DASHBOARD_METRIC_SELECT
          ? {error:{code:"PGRST100",message:"Unsupported projection"}}
          : {data:[{driver_id:"x",raw_data:{custom:"preserved"}}],error:null}).then(resolve);
      }
    };
    return builder;
  }};
  const rows=await fetchAllDriverMetricRows(db,"org-a",{compact:true});
  assert.equal(requests.length,2);
  assert.equal(requests[0].select,DASHBOARD_METRIC_SELECT);
  assert.equal(requests[1].select,DRIVER_METRIC_SELECT);
  assert.deepEqual(requests[0].filter,["organization_id","org-a"]);
  assert.deepEqual(requests[1].range,[0,999]);
  assert.equal(rows[0].raw_data.custom,"preserved");
});
