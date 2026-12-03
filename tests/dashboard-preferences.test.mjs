import test from "node:test";
import assert from "node:assert/strict";
import {DASHBOARD_SECTIONS,dashboardPreferencesKey,normalizeDashboardPreferences,readDashboardPreferences,writeDashboardPreferences} from "../lib/dashboard/preferences.js";
const makeStorage=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)}};
test("dashboard defaults preserve existing layout and ignore unknown properties",()=>{
 const defaults=normalizeDashboardPreferences(null);
 assert.equal(Object.keys(defaults).length,DASHBOARD_SECTIONS.length);
 assert.ok(Object.values(defaults).every(Boolean));
 assert.equal(normalizeDashboardPreferences({trend:false,sites:0,extra:true}).trend,false);
 assert.equal(normalizeDashboardPreferences({sites:0}).sites,true);
 assert.equal(Object.hasOwn(normalizeDashboardPreferences({extra:true}),"extra"),false);
});
test("preferences are isolated by account and workspace",()=>{
 const storage=makeStorage();
 const a=dashboardPreferencesKey("user-1","workspace-1");
 const b=dashboardPreferencesKey("user-2","workspace-1");
 const c=dashboardPreferencesKey("user-1","workspace-2");
 assert.equal(writeDashboardPreferences(storage,a,{trend:false,briefing:false}),true);
 assert.equal(readDashboardPreferences(storage,a).briefing,false);
 assert.equal(readDashboardPreferences(storage,b).briefing,true);
 assert.equal(readDashboardPreferences(storage,c).trend,true);
 assert.equal(writeDashboardPreferences(storage,a,null),true);
 assert.equal(readDashboardPreferences(storage,a).trend,true);
 assert.notEqual(dashboardPreferencesKey("a:b","c"),dashboardPreferencesKey("a","b:c"));
});
test("missing identities, invalid JSON and disabled browser storage are safe",()=>{
 const storage=makeStorage();const key=dashboardPreferencesKey("user","workspace");
 storage.setItem(key,"not valid json");
 assert.equal(readDashboardPreferences(storage,key).trend,true);
 assert.equal(dashboardPreferencesKey(null,"workspace"),null);
 assert.equal(writeDashboardPreferences(storage,null,{trend:false}),false);
 assert.equal(writeDashboardPreferences(null,key,{trend:false}),false);
 assert.equal(readDashboardPreferences(null,key).trend,true);
});
