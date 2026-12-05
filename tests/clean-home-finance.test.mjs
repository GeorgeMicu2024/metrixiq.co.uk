import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canAccessNav} from "../lib/permissions/navigation.js";
import {NAV_ITEMS,NAV_GROUPS} from "../components/dashboard/navigation.js";
const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("finance is registered once in its own group",()=>{
 assert.equal(NAV_ITEMS.filter(([id])=>id==="finance").length,1);
 assert.ok(NAV_GROUPS.find(g=>g.label==="FINANCE").items.some(([id])=>id==="finance"));
});
test("finance requires existing owner/admin billing access, even for platform admins",()=>{
 for(const plan of ["free","pro","business","full"]){
  for(const platformAdmin of [true,false]){
   for(const role of ["owner","admin","manager","viewer",null]){
    for(const permissions of [null,{view_billing:true},{view_billing:false}]){
     assert.equal(canAccessNav("finance",{effective_plan:plan},platformAdmin,role,permissions),["owner","admin"].includes(role)&&canAccessNav("billing",{effective_plan:plan},platformAdmin,role,permissions));
    }
   }
  }
 }
});
test("home no longer embeds financial forms or onboarding checklist",()=>{
 const home=source("components/dashboard/HomeView.jsx");
 assert.doesNotMatch(home,/<(?:GettingStarted|RouteProfitability)\b/);
 assert.match(home,/<DashboardPreferences[^>]*\bcompact\b/);
});
test("dedicated finance route keeps workspace guard and onboarding is moved to settings",()=>{
 const app=source("components/DashboardClient.jsx");
 assert.match(app,/case "finance": view = workspace\?\.organization\?\.id && canAccessNav\("finance"/);
 assert.match(app,/case "settings": view = <AccountSettingsView[^>]*gettingStarted=/);
 assert.match(source("components/account/AccountSettingsView.jsx"),/<GettingStarted \{\.\.\.gettingStarted\} dedicated/);
});
test("finance keeps route drafts when switching sections and routes imported data to costs",()=>{
 const finance=source("components/finance/RouteProfitability.jsx");
 for(const tab of ["routes","import","history","forecast"])assert.ok(finance.includes('hidden={dedicated&&tab!=="'+tab+'"}'));
 assert.ok(finance.includes('if(dedicated)setTab("routes")'));
 assert.match(finance,/financialPayload\(rows,organizationId,allowedSites\)/);
});
