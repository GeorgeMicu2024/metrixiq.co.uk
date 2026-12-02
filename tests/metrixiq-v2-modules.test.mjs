import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("V2 applies module styles inside the authenticated shell",()=>{
 const dashboard=read("components/DashboardClient.jsx"),css=read("app/metrixiq-v2-modules.css");
 assert.match(dashboard,/import "\.\.\/app\/metrixiq-v2-modules\.css"/);
 assert.match(dashboard,/data-mx-module=\{routedActive\}/);
 assert.match(dashboard,/toggleFavorite\(routedActive\)/);
 for(const selector of [".cx5-summary",".scorex3-kpi-cards",".sitecmd-kpis",".iadcv3-kpis",".podv2-kpis",".ccv2-kpis",".dispatch-tabs",".feedback-hero",".importv2-tabs",".lor-card",".ndnr-card",".cm-toolbar",".mentor-daily-kpis",".reportv5-tabs"])assert.ok(css.includes(selector),selector);
 assert.doesNotMatch(css,/\.cx5-export-|\.scorex3-share-table|\.dls4-route-table|\.dzm-pad-row/);
});
test("Daily views retain their existing input and report rendering",()=>{
 assert.match(read("components/operations/DailyConcessionsView.jsx"),/className="mx2-daily-concessions"/);
 assert.match(read("components/operations/Dls4PodYesterday.jsx"),/className="mx2-daily-quality"/);
});
