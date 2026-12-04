import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

// No accounts are created and no privileged keys are accepted by this harness.
// Use separately provisioned, temporary synthetic staging manager and viewer accounts.
const local = process.env.METRIXIQ_QA_DISPOSABLE_LOCAL === "yes";
const staging = local ? "http://127.0.0.1:54321" : "https://hsbxqiuvciwalxogqceb.supabase.co";
const origin = "http://127.0.0.1:3000";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, staging, "Staging only");
assert.equal(process.env.METRIXIQ_QA_SYNTHETIC_ONLY, "yes", "Explicit synthetic fixture confirmation required");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(key?.startsWith("sb_publishable_") || (local && /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key || "")), "An isolated publishable or local anon key is required");
assert.ok(!process.env.STRIPE_SECRET_KEY, "Do not supply Stripe credentials to this suite");
assert.ok(!process.env.SUPABASE_SERVICE_ROLE_KEY, "No service role in this suite");
const required = name => {
  const value=process.env[name];
  assert.ok(value, "Missing fixture configuration: "+name);
  return value;
};
const fixtures = ["MANAGER","VIEWER"].map(role=>({
  role, email:required("QA_"+role+"_EMAIL"), password:required("QA_"+role+"_PASSWORD"),
  org:required("QA_"+role+"_ORGANIZATION_ID"),
}));
assert.notEqual(fixtures[0].org, fixtures[1].org, "Independent synthetic tenants required");
assert.notEqual(fixtures[0].email, fixtures[1].email);
for(const f of fixtures){
  assert.match(f.email,/^metrixiq-qa[+.-][a-z0-9+.-]+@/i,"Dedicated QA account required");
  assert.match(f.org,/^[0-9a-f-]{36}$/i);
}

// Dispatch native touchscreen input through Chromium, rather than synthetic
// DOM pointer events. Confirm pinch-out, pinch-in and no page-level zoom.
async function verifyTouchPinch(page,context,plot){
  await plot.scrollIntoViewIfNeeded();
  const box=await plot.boundingBox();
  assert.ok(box&&box.width>100&&box.height>100,"Map must have usable dimensions");
  const x=box.x+box.width*.5,y=box.y+box.height*.5;
  const distance=Math.min(26,box.width/9,box.height/9);
  const session=await context.newCDPSession(page);
  const zoom=()=>plot.getAttribute("data-map-zoom").then(Number);
  const original=await zoom();
  const pageScale=await page.evaluate(()=>visualViewport.scale);
  const send=(type,d)=>session.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:x-d,y,id:1},{x:x+d,y,id:2}]});
  try{
    await session.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
    await send("touchStart",distance);
    for(const multiplier of [1.2,1.5,1.8]){await send("touchMove",distance*multiplier);await page.waitForTimeout(60);}
    await send("touchEnd",0);
    await page.waitForFunction(({selector,original})=>Number(document.querySelector(selector)?.dataset.mapZoom)>original*1.2,{selector:'[aria-label="'+await plot.getAttribute("aria-label")+'"]',original});
    const increased=await zoom();
    await send("touchStart",distance*1.8);
    for(const multiplier of [1.5,1.2,1]){await send("touchMove",distance*multiplier);await page.waitForTimeout(60);}
    await send("touchEnd",0);
    assert.ok(await zoom()<increased*.9,"Pinch-in must decrease map zoom");
    assert.equal(await page.evaluate(()=>visualViewport.scale),pageScale,"Page scale must remain unchanged");
  }finally{await session.send("Emulation.setTouchEmulationEnabled",{enabled:false}).catch(()=>{});await session.detach();}
}

const browser = await chromium.launch({headless:true});
try {
  for(const fixture of fixtures){
    const client=createClient(staging,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:auth,error:signInError}=await client.auth.signInWithPassword({email:fixture.email,password:fixture.password});
    assert.ok(!signInError && auth.user,"Fixture authentication failed: "+fixture.role);
    try{
      const {data:membership,error:membershipError}=await client.from("organization_members").select("role").eq("organization_id",fixture.org).eq("user_id",auth.user.id).single();
      assert.ok(!membershipError && membership,"Missing synthetic membership");
      assert.equal(membership.role,fixture.role.toLowerCase());
      const own=await client.from("organizations").select("id,name,onboarding_completed").eq("id",fixture.org).single();
      assert.ok(!own.error && own.data,"Own tenant must be readable");
      assert.match(own.data.name,/^MetrixIQ QA\b/i,"Synthetic organization required");
      assert.equal(own.data.onboarding_completed,true,"Fixture onboarding must be completed before QA");
      const other=fixtures.find(f=>f.role!==fixture.role);
      const foreign=await client.from("organizations").select("id").eq("id",other.org);
      assert.ok(!foreign.error && foreign.data.length===0,"Cross-tenant RLS violation");
      const deniedAdmin=await client.rpc("admin_list_accounts");
      assert.ok(deniedAdmin.error,"Ordinary user must not read the platform account directory");
      const deniedMonitor=await client.rpc("admin_monitor_snapshot");
      assert.ok(deniedMonitor.error,"Ordinary user must not read platform monitor analytics");
      const permissions=await client.rpc("get_my_effective_permissions",{p_organization_id:fixture.org});
      assert.ok(!permissions.error && permissions.data,"Effective permissions must resolve");
      if(fixture.role==="VIEWER") { assert.equal(permissions.data.view_billing,false,"Viewer fixture must not manage billing"); assert.equal(permissions.data.manage_imports,false,"Viewer fixture must not manage imports"); }
      for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
        const context=await browser.newContext({viewport});
        const errors=[];
        try{
          await context.route("**/*",route=>{
            const url=new URL(route.request().url());
            // No calls to production, third-party AI, or external payment systems.
            if(url.origin===origin && /^\/api\/(?:billing|ai)(?:\/|$)/.test(url.pathname)) return route.abort();
            return url.origin===origin||url.origin===staging?route.continue():route.abort();
          });
          await context.addInitScript(org=>localStorage.setItem("metrixiq.organizationId",org),fixture.org);
          const page=await context.newPage();
          page.on("pageerror",error=>errors.push(error.name));
          await page.goto(origin+"/login");
          await page.getByLabel("Email",{exact:true}).fill(fixture.email);
          await page.getByLabel("Password",{exact:true}).fill(fixture.password);
          await page.locator("button.submit-btn").click();
          await page.waitForURL(url=>url.pathname==="/app"||url.pathname==="/app/",{timeout:30000});
          await page.locator(".app-shell.mx2-shell").waitFor({timeout:30000});
          const dimensions=await page.evaluate(()=>({window:innerWidth,document:document.documentElement.scrollWidth}));
          assert.ok(dimensions.document<=dimensions.window+2,"Authenticated shell horizontal overflow");
          const dashboard=page.locator("main[data-mx-module='dashboard']");
          await dashboard.getByText("Customise dashboard",{exact:true}).click();
          const briefingToggle=dashboard.getByRole("checkbox",{name:"Daily briefing",exact:true});
          await briefingToggle.waitFor();
          await dashboard.getByRole("heading",{name:"Daily Briefing",exact:true}).waitFor();
          await briefingToggle.uncheck();
          assert.equal(await dashboard.getByRole("heading",{name:"Daily Briefing",exact:true}).count(),0);
          await page.reload();
          await dashboard.getByText("Customise dashboard",{exact:true}).click();
          await briefingToggle.waitFor();
          assert.equal(await briefingToggle.isChecked(),false,"Dashboard preference must persist through reload");
          assert.equal(await dashboard.getByRole("heading",{name:"Daily Briefing",exact:true}).count(),0);
          await dashboard.getByRole("button",{name:"Reset dashboard layout",exact:true}).click();
          await dashboard.getByRole("heading",{name:"Daily Briefing",exact:true}).waitFor();
          console.log("PASS daily briefing visibility, dashboard preference persistence and reset "+fixture.role+" "+viewport.width+"px");
          if(viewport.width<600) await page.getByRole("button",{name:"Toggle navigation"}).click();
          // Verify the actual signed-in navigation, not a mocked session.
          const quick=page.locator(".app-nav .nav-group").filter({has:page.locator(".nav-section",{hasText:"QUICK ACCESS"})});
          const quickLabels=()=>quick.locator(":scope > div:not(.nav-quick-more) button i").allTextContents();
          const primary=["Home","Daily Dispatch","Site Scorecards","Driver Scorecards","AI Analyst"];
          const initiallyVisible=await quickLabels();
          assert.ok(initiallyVisible.includes("Home"),"Signed-in user must have Home");
          assert.ok(initiallyVisible.every(label=>primary.includes(label)),"Unexpected shortcut while collapsed");
          const more=quick.getByRole("button",{name:"Show more quick access modules"});
          if(fixture.role==="MANAGER") assert.ok(await more.isVisible(),"Manager must be able to reveal secondary shortcuts");
          if(await more.count()){
            await more.click();
            const expanded=await quickLabels();
            assert.ok(expanded.length>initiallyVisible.length);
            if(fixture.role==="MANAGER"){
              assert.ok(expanded.includes("CHECK LOR")&&expanded.includes("NDNR")&&expanded.includes("Driver Feedback"));
              assert.equal(expanded.indexOf("NDNR"),expanded.indexOf("CHECK LOR")+1);
              assert.equal(expanded.indexOf("Driver Feedback"),expanded.indexOf("Driver Scorecards")+1);
            }
            await quick.getByRole("button",{name:"Show fewer quick access modules"}).click();
            assert.deepEqual(await quickLabels(),initiallyVisible);
          }
          console.log("PASS real authenticated sidebar disclosure "+fixture.role+" "+viewport.width+"px");
          assert.equal(await page.locator(".sidebar").getByText("Super Admin",{exact:true}).count(),0,"Ordinary fixtures must not see Super Admin");
          // Open the collapsed administration group before checking visibility.
          const adminGroup=page.locator(".app-nav .nav-group-toggle").filter({hasText:"ADMINISTRATION"});
          if(await adminGroup.count() && await adminGroup.getAttribute("aria-expanded")==="false") await adminGroup.click();
          assert.equal(await page.locator(".app-nav").getByText("Super Admin",{exact:true}).count(),0);
          if(fixture.role==="VIEWER"){
            assert.equal(await page.locator(".app-nav").getByText("Plans & Billing",{exact:true}).count(),0);
          }
          // Direct URL requests must not bypass sidebar permissions.
          for(const id of ["admin","ai-lab",...(fixture.role==="VIEWER"?["billing","imports"]:[])]){
            await page.goto(origin+"/app?view="+id);
            await page.locator(".app-shell.mx2-shell").waitFor({timeout:30000});
            await page.locator("main[data-mx-module]").waitFor();
            assert.notEqual(await page.locator("main[data-mx-module]").getAttribute("data-mx-module"),id,"Unauthorized direct module access: "+id);
          }
          if(fixture.role==="MANAGER"){
            assert.equal(permissions.data.manage_imports,true,"Manager fixture must have import permission");
            assert.equal(permissions.data.view_scorecards,true,"Manager fixture must have scorecard permission");
            assert.equal(permissions.data.view_reports,true,"Manager fixture must have report permission");
            assert.equal(permissions.data.view_billing,true,"Manager fixture must have billing permission");
            if(local&&process.env.METRIXIQ_QA_CONCESSIONS==="yes"){
              await page.goto(origin+"/app?view=cdf");
              const main=page.locator("main[data-mx-module='cdf']");
              await main.waitFor({timeout:30000});
              const station=page.getByRole("combobox",{name:"Filter workspace by site",exact:true});
              await station.locator("option[value='DLS4']").waitFor({state:"attached",timeout:30000});
              await station.selectOption("DLS4");
              await main.getByRole("button",{name:"Delivery Heatmap",exact:true}).click();
              await main.getByLabel("Heatmap report end",{exact:true}).fill("2026-12-03");
              if(process.env.METRIXIQ_QA_POSTCODE_MAP==="yes"){
                const precision=main.getByRole("radiogroup",{name:"Heatmap location precision",exact:true});
                assert.equal(await precision.getByRole("radio",{name:"Streets",exact:true}).getAttribute("aria-checked"),"true","Street-level view must be the default for authorised manager");
                const street=main.getByRole("region",{name:"Street-level concession map"});
                await street.waitFor({timeout:30000});
                assert.ok(await street.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('[aria-label="Interactive postcode district hotspot map"]'))&Node.DOCUMENT_POSITION_FOLLOWING)),"Street map must precede district overview");
                await precision.getByRole("radio",{name:"Districts",exact:true}).click();
              }
              await main.getByRole("button",{name:"LS12 geographic hotspot: 2 events",exact:true}).waitFor({timeout:30000});
              await main.getByRole("button",{name:"LS12 geographic hotspot: 2 events",exact:true}).click();
              await main.getByRole("button",{name:"Zoom in on heatmap",exact:true}).click();
              assert.equal(await main.getByRole("button",{name:"YO21 geographic hotspot: 2 events",exact:true}).count(),0,"Heatmap must not mix stations");
              await main.getByRole("button",{name:"Reset map",exact:true}).click();
              if(process.env.GITHUB_REF==="refs/heads/fix/heatmap-pinch-release"&&viewport.width===390){
                await verifyTouchPinch(page,context,main.getByRole("group",{name:"Interactive postcode district hotspot map",exact:true}));
                await main.getByRole("button",{name:"Reset map",exact:true}).click();
                console.log("PASS native mobile two-finger district map pinch in/out");
              }
              const imagePromise=page.waitForEvent("download");
              await main.getByRole("button",{name:"Export PNG",exact:true}).click();
              const image=await imagePromise;
              assert.match(image.suggestedFilename(),/MetrixIQ-Delivery-Heatmap-DLS4-2026-12-03\.png$/);
              const png=await readFile(await image.path());
              assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
              // Only synthetic postcode coordinates: test the actual authenticated UI.
              if(process.env.METRIXIQ_QA_POSTCODE_MAP==="yes"){
                const requests=[];
                const realTilePath=process.env.METRIXIQ_QA_PUBLIC_ROAD_TILE;
                const realTile=realTilePath?await readFile(realTilePath):null;
                let realMode=false, publicRoadNames;
                if(realTile){
                  assert.equal(createHash("sha256").update(realTile).digest("hex"),"8456e6ba76c16db06f1da871f0c05490e632d890c38cc084107988f591224fa8");
                  const publicRoadData=JSON.parse(gunzipSync(realTile).toString("utf8"));
                  assert.equal(publicRoadData.tile,"42-43");
                  assert.equal(publicRoadData.release,"2026-10");
                  publicRoadNames=new Set(publicRoadData.roads.map(r=>r[0]).filter(Boolean));
                  assert.ok(publicRoadNames.size>100);
                }
                await page.route("**/geo/codepoint/*.json",async route=>{
                  const url=new URL(route.request().url());requests.push(url.pathname);
                  assert.equal(url.pathname,"/geo/codepoint/LS12.json");
                  await route.fulfill({json:{district:"LS12",release:"2026-11",crs:"EPSG:27700",points:{"LS12 1AB":realMode?[428870,432880,10]:[450000,450000,10]}}});
                });
                const streetRequests=[];
                await page.route("**/geo/streets/*.json.gz",async route=>{
                  const pathname=new URL(route.request().url()).pathname;
                  streetRequests.push(pathname);
                  assert.match(pathname,/^\/geo\/streets\/\d+-\d+\.json\.gz$/);
                  const tile=pathname.split("/").at(-1).replace(".json.gz","");
                  const body=realMode&&tile==="42-43"?realTile:gzipSync(JSON.stringify({tile,crs:"EPSG:27700",roads:!realMode&&tile==="45-45"?[["Synthetic QA Street","Local Road",[[450010,450020],[450060,450020]]]]:[]}));
                  await route.fulfill({body,contentType:"application/gzip"});
                });
                await main.getByRole("radiogroup",{name:"Heatmap location precision",exact:true}).getByRole("radio",{name:"Streets",exact:true}).click();
                await main.getByRole("button",{name:"LS12 1AB postcode reference: 2 current events",exact:true}).waitFor({timeout:30000});
                await main.getByText("Synthetic QA Street",{exact:true}).waitFor({timeout:30000});
                if(process.env.GITHUB_REF==="refs/heads/feature/concession-density-map"){
                  const layer=main.getByRole("radiogroup",{name:"Concession map layer",exact:true});
                  assert.equal(await layer.getByRole("radio",{name:"Heat map",exact:true}).getAttribute("aria-checked"),"true");
                  const image=main.getByTestId("concession-density-layer");
                  await image.waitFor({state:"attached",timeout:30000});
                  assert.match(await image.getAttribute("href"),/^data:image\/png;base64,/);
                  await main.getByText("2 concessions in view · 1 postcode locations",{exact:true}).waitFor();
                  await layer.getByRole("radio",{name:"Pins",exact:true}).click();
                  assert.equal(await image.count(),0);
                  await layer.getByRole("radio",{name:"Heat map",exact:true}).click();
                  await image.waitFor({state:"attached"});
                  console.log("PASS current-period additive concession density "+viewport.width+"px");
                }
                if(process.env.GITHUB_REF==="refs/heads/fix/heatmap-pinch-release"&&viewport.width===390){
                  const plot=main.getByRole("group",{name:"Postcode reference location plot",exact:true});
                  await main.getByRole("button",{name:"Reset postcode map",exact:true}).click();
                  await verifyTouchPinch(page,context,plot);
                  await main.getByRole("button",{name:"Reset postcode map",exact:true}).click();
                  console.log("PASS native mobile two-finger street map pinch in/out");
                }
                await main.getByRole("button",{name:"LS12 1AB postcode reference: 2 current events",exact:true}).click();
                await main.getByText(/LS12 1AB · 2 current \/ 0 previous · PQI 10/).waitFor();
                assert.ok(requests.length>0&&requests.every(r=>r==="/geo/codepoint/LS12.json"));
                await main.getByRole("button",{name:"Zoom in postcode map",exact:true}).click();
                await main.getByText("Synthetic QA Street",{exact:true}).waitFor({timeout:30000});
                assert.ok(streetRequests.length>0,"Street tiles must load using public grid indices");
                await main.getByRole("button",{name:"Reset postcode map",exact:true}).click();
                await main.getByRole("radiogroup",{name:"Heatmap location precision",exact:true}).getByRole("radio",{name:"Districts",exact:true}).click();
                assert.equal(await main.getByRole("heading",{name:"Full postcode review",exact:true}).count(),0);
                if(realTile){
                  // The synthetic fixture uses disjoint public grid tiles so the
                  // in-memory street cache cannot satisfy this real-road check.
                  realMode=true;
                  await main.getByRole("radiogroup",{name:"Heatmap location precision",exact:true}).getByRole("radio",{name:"Streets",exact:true}).click();
                  const plot=main.getByRole("group",{name:"Postcode reference location plot",exact:true});
                  await plot.locator("polyline").first().waitFor({timeout:30000});
                  await main.getByText("Official street basemap · OS Open Roads",{exact:true}).waitFor();
                  const labels=await plot.locator("text").allTextContents();
                  assert.ok(labels.some(label=>publicRoadNames.has(label)),"Official road name must render from compressed public tile");
                  await main.getByRole("button",{name:"Zoom in postcode map",exact:true}).click();
                  assert.ok(await plot.locator("polyline").count()>0);
                  assert.ok(streetRequests.includes("/geo/streets/42-43.json.gz"));
                  await main.getByRole("radiogroup",{name:"Heatmap location precision",exact:true}).getByRole("radio",{name:"Districts",exact:true}).click();
                  console.log("PASS authenticated real compressed public road tile and named street rendering "+viewport.width+"px");
                }
                await page.unroute("**/geo/codepoint/*.json");
                await page.unroute("**/geo/streets/*.json.gz");
                console.log("PASS authenticated full postcode map, exact scope, private reference lookup and zoom "+viewport.width+"px");
              }
              await main.getByRole("button",{name:"Concession Intelligence",exact:true}).click();
              await main.getByLabel("Concession report end",{exact:true}).fill("2026-12-03");
              await main.getByRole("heading",{name:"Destination evidence import",exact:true}).waitFor({timeout:30000});
              const existing=viewport.width===1440?0:2;
              await main.getByText(existing+" saved references matched to current shipment evidence.",{exact:true}).waitFor({timeout:30000});
              await main.getByLabel("Import destination evidence",{exact:true}).setInputFiles({name:"synthetic-evidence.csv",mimeType:"text/csv",buffer:Buffer.from("Shipment ID,Delivery Station,Delivery Postcode,Destination Reference\nUKQAEVID000003,DLS4,LS12 1AB,DEST-QA-LEEDS\nUKQAEVID000004,DLS4,LS12 1AB,DEST-QA-LEEDS\n")});
              await main.getByText("synthetic-evidence.csv · 2 rows loaded",{exact:true}).waitFor();
              await main.getByRole("checkbox",{name:/I have verified the source is authorised/}).check();
              const save=main.getByRole("button",{name:"Save verified references",exact:true});
              if(existing===0){
                assert.equal(await save.isDisabled(),true,"Explicit confirmation required");
                await main.getByRole("checkbox",{name:/I confirm these identifiers are opaque/}).check();
                await save.click();
                await main.getByText("2 references saved.",{exact:true}).waitFor({timeout:30000});
              }else{
                assert.equal(await save.isDisabled(),true,"Duplicate reimport must not enable save");
                await main.getByText(/0 eligible new references · 2 already saved/).waitFor();
              }
              await page.reload();
              await main.getByRole("button",{name:"Concession Intelligence",exact:true}).click();
              await main.getByLabel("Concession report end",{exact:true}).fill("2026-12-03");
              await main.getByText("2 saved references matched to current shipment evidence.",{exact:true}).waitFor({timeout:30000});
              await main.getByLabel("Investigation destination",{exact:true}).selectOption("DEST-QA-LEEDS");
              await main.getByLabel("Reviewed investigation evidence",{exact:true}).fill("Synthetic POD review completed.");
              await main.getByLabel("Investigation requested review",{exact:true}).fill("Review the two synthetic DNR records.");
              const exportButton=main.getByRole("button",{name:"Export investigation TXT",exact:true});
              assert.equal(await exportButton.isDisabled(),true);
              await main.getByRole("checkbox",{name:/I reviewed the evidence, destination match/}).check();
              const draft=main.getByLabel("Investigation draft preview",{exact:true});
              assert.match(await draft.inputValue(),/Distinct shipments: 2/);
              assert.doesNotMatch(await draft.inputValue(),/LS12 1AB|DEST-QA-LEEDS|UKQAEVID000001/);
              const txtPromise=page.waitForEvent("download");
              await exportButton.click();
              const txt=await txtPromise;
              assert.match(await readFile(await txt.path(),"utf8"),/UKQAEVID000003/);
              const size=await page.evaluate(()=>({w:innerWidth,d:document.documentElement.scrollWidth}));
              assert.ok(size.d<=size.w+2,"Concession intelligence must not overflow");
              await station.selectOption("all");
              console.log("PASS geographic heatmap, PNG export, evidence aliases, reference persistence and neutral investigation TXT "+viewport.width+"px");
            }
            for(const id of ["imports","site-scorecards","driver-scorecards","performance","evidence","intelligence","billing","reports"]){
              await page.goto(origin+"/app?view="+id);
              await page.locator("main[data-mx-module='"+id+"']").waitFor({timeout:30000});
              if(id==="imports"){
                // Exercise the actual loaded component, not just the routing shell.
                const main=page.locator("main[data-mx-module='imports']");
                await main.getByRole("heading",{name:"Smart Data Ingestion",exact:true}).waitFor({timeout:30000});
                const before=await client.from("imports").select("id",{count:"exact",head:true}).eq("organization_id",fixture.org);
                assert.ok(!before.error,"Import history must be accessible");
                const chooserPromise=page.waitForEvent("filechooser");
                await main.getByRole("button",{name:"Add files",exact:true}).click();
                const chooser=await chooserPromise;
                const name="MetrixIQ-QA-unsupported.csv";
                await chooser.setFiles({name,mimeType:"text/csv",buffer:Buffer.from("unknown_column,unrelated_value\nsynthetic,123\n")});
                await main.locator(".importv2-file-list").getByText(name,{exact:true}).waitFor();
                const analyse=main.getByRole("button",{name:"Analyse queue",exact:true});
                await analyse.click();
                await main.getByText("No supported report structure was detected in the selected files.",{exact:false}).waitFor({timeout:30000});
                assert.equal(await main.getByRole("button",{name:"Save approved files",exact:true}).count(),0,"Unsupported file must not enter approval");
                await main.getByRole("button",{name:"Clear",exact:true}).click();
                assert.equal(await main.locator(".importv2-file-list").getByText(name,{exact:true}).count(),0);
                await main.getByRole("button",{name:"History & Rollback",exact:true}).click();
                await main.getByRole("heading",{name:"Import history",exact:true}).waitFor();
                await main.getByRole("button",{name:"Refresh",exact:true}).click();
                const after=await client.from("imports").select("id",{count:"exact",head:true}).eq("organization_id",fixture.org);
                assert.ok(!after.error);
                assert.equal(after.count,before.count,"Rejected synthetic import must not create a persisted record");
                console.log("PASS import chooser, rejection, clear, history, refresh and no persisted write "+viewport.width+"px");
                // A valid weekly IADC report exercises the genuine parser and persistence path.
                // Distinct synthetic drivers/sites on the two viewports detect cross-site routing errors.
                const site=viewport.width===1440?"DZM1":"DLS4";
                const trid=viewport.width===1440?"A1QATEST000001":"A1QATEST000002";
                const validName="UK-QA-"+site+"-Week48-IADC.csv";
                await main.getByRole("button",{name:"Import Queue",exact:true}).click();
                await main.locator('input[type="file"]').setInputFiles({
                  name:validName,mimeType:"text/csv",
                  buffer:Buffer.from("Transporter ID,Driver Name,IADC\n"+trid+",Synthetic Test Driver,85%\n")
                });
                await main.locator(".importv2-file-list").getByText(validName,{exact:true}).waitFor();
                await main.getByRole("button",{name:"Analyse queue",exact:true}).click();
                await main.getByRole("heading",{name:"Analysis preview",exact:true}).waitFor({timeout:30000});
                const preSave=await client.from("imports").select("id",{count:"exact",head:true}).eq("organization_id",fixture.org).eq("file_name",validName);
                assert.ok(!preSave.error);
                assert.equal(preSave.count,0,"Analysis must not persist the report");
                await main.getByRole("button",{name:"Save approved files",exact:true}).click();
                await main.getByText(/Saved \d+ metric \/ daily records/).waitFor({timeout:60000});
                const record=await client.from("imports").select("id,site,period_end").eq("organization_id",fixture.org).eq("file_name",validName).single();
                assert.ok(!record.error && record.data,"Approved import must persist exactly one record");
                assert.equal(record.data.site,site,"Import must be routed to the detected station");
                const driver=await client.from("drivers").select("id,site").eq("organization_id",fixture.org).eq("trid",trid).single();
                assert.ok(!driver.error && driver.data,"Synthetic driver must be persisted");
                assert.equal(driver.data.site,site);
                const metric=await client.from("driver_metrics").select("iadc,site").eq("organization_id",fixture.org).eq("driver_id",driver.data.id).eq("site",site);
                assert.ok(!metric.error && metric.data.some(row=>Number(row.iadc)===85),"Expected IADC metric must persist at the correct site");
                const cross=await client.from("driver_metrics").select("id").eq("organization_id",fixture.org).eq("driver_id",driver.data.id).neq("site",site);
                assert.ok(!cross.error && cross.data.length===0,"Imported metric must not leak to another site");
                console.log("PASS valid IADC analyse, approve, persist and site isolation "+site+" "+viewport.width+"px");
                await main.getByRole("button",{name:"History & Rollback",exact:true}).click();
                await main.getByText("Smart Import Monitor",{exact:true}).click();
                const monitor=main.locator("details").filter({hasText:"Smart Import Monitor"});
                const station=monitor.getByLabel("Monitor station",{exact:true});
                await station.locator("option[value='"+site+"']").waitFor({state:"attached"});
                if(await station.isEnabled())await station.selectOption(site);
                assert.equal(await station.inputValue(),site);
                await monitor.getByLabel("Expected report end",{exact:true}).fill(record.data.period_end);
                const iadc=monitor.getByRole("row").filter({has:page.getByRole("cell",{name:"IADC",exact:true})});
                await iadc.getByRole("cell",{name:"recorded",exact:true}).waitFor({timeout:30000});
                await monitor.getByRole("row").filter({has:page.getByRole("cell",{name:"POD",exact:true})}).getByRole("cell",{name:"not found in history",exact:true}).waitFor();
                console.log("PASS smart import monitor recorded and absent report coverage "+site+" "+viewport.width+"px");


              }
              if(id==="reports"){
                const main=page.locator("main[data-mx-module='reports']");
                await main.getByRole("heading",{name:"Management Reporting",exact:true}).waitFor({timeout:30000});
                const site=viewport.width===1440?"DZM1":"DLS4";
                const trid=viewport.width===1440?"A1QATEST000001":"A1QATEST000002";
                const otherTrid=viewport.width===1440?"A1QATEST000002":"A1QATEST000001";
                const filter=page.getByLabel("Filter workspace by site",{exact:true});
                await filter.locator("option[value='"+site+"']").waitFor({state:"attached"});
                await filter.selectOption(site);
                const week=main.locator(".reportv5-filter-grid select").first();
                await week.locator("option[value='W48'],option").filter({hasText:/^W48$/}).first().waitFor({state:"attached",timeout:30000});
                await week.selectOption({label:"W48"});
                await main.getByRole("button",{name:"Generate report",exact:true}).click();
                await main.locator(".reportv5-preview").waitFor({timeout:30000});
                const filePromise=page.waitForEvent("download");
                await main.getByRole("button",{name:"Export CSV",exact:true}).first().click();
                const file=await filePromise;
                assert.match(file.suggestedFilename(),new RegExp("^metrixiq-"+site+"-W48-management-pack\\.csv$","i"));
                const csv=await readFile(await file.path(),"utf8");
                assert.ok(csv.includes("driver_scorecard")&&csv.includes(trid),"Export must contain the stored synthetic driver");
                assert.ok(!csv.includes(otherTrid),"CSV export must exclude the other station");
                await main.getByRole("button",{name:"Save snapshot",exact:true}).click();
                await main.getByText("Report snapshot saved to MetrixIQ history.",{exact:true}).waitFor({timeout:30000});
                await main.getByRole("button",{name:"Saved Reports",exact:true}).click();
                await main.getByRole("button").filter({hasText:site+" W48 Management Pack"}).first().click();
                await main.getByText("Saved report snapshot loaded.",{exact:true}).waitFor();
                await main.locator(".reportv5-preview").waitFor();
                await page.evaluate(()=>{window.__qaPrintCalls=0;window.print=()=>{window.__qaPrintCalls++}});
                await main.getByRole("button",{name:"Print / Save PDF",exact:true}).first().click();
                assert.equal(await page.evaluate(()=>window.__qaPrintCalls),1,"Print control must call browser print");
                console.log("PASS report CSV contents, station isolation, saved snapshot and print action "+site+" "+viewport.width+"px");
              }
              if(id==="driver-scorecards"){
                const main=page.locator("main[data-mx-module='driver-scorecards']");
                const station=viewport.width===1440?"DZM1":"DLS4";
                const periodSelect=main.getByLabel("Select scorecard period",{exact:true});
                await periodSelect.locator("option").filter({hasText:"2026 · W47 · "+station}).waitFor({state:"attached",timeout:30000});
                await periodSelect.selectOption({label:"2026 · W47 · "+station});
                await main.getByText("Route Capacity & Allocation Planner",{exact:true}).click();
                const planner=main.locator("details").filter({hasText:"Route Capacity & Allocation Planner"});
                const driverName=station==="DZM1"?"Synthetic Planner Alpha":"Synthetic Planner Beta";
                await planner.getByLabel("Routes per operating day",{exact:true}).fill("1");
                await planner.getByLabel("Operating days",{exact:true}).fill("4");
                await planner.getByLabel("Maximum days per driver",{exact:true}).fill("4");
                await planner.getByLabel("Available days for "+driverName,{exact:true}).fill("3");
                await planner.getByLabel("Proposed days for "+driverName,{exact:true}).fill("4");
                await planner.getByText("1 proposals exceed limits or need review",{exact:true}).waitFor();
                await planner.getByLabel("Proposed days for "+driverName,{exact:true}).fill("3");
                await planner.getByText("All entries reviewed",{exact:true}).waitFor();
                assert.ok(!(await planner.innerText()).includes(station==="DZM1"?"Synthetic Planner Beta":"Synthetic Planner Alpha"),"Planner must not mix stations");
                await planner.getByRole("button",{name:"Reset draft",exact:true}).click();
                assert.equal(await planner.getByLabel("Routes per operating day",{exact:true}).inputValue(),"");
                console.log("PASS capacity planner availability, limits, station isolation and reset "+viewport.width+"px");
              }
              if(id==="performance"){
                const main=page.locator("main[data-mx-module='performance']");
                const station=viewport.width===1440?"DZM1":"DLS4";
                await main.getByRole("heading",{name:"WhatsApp Message Center",exact:true}).waitFor({timeout:30000});
                const period=main.locator(".feedback-toolbar select").first();
                const option=period.locator("option").filter({hasText:station+" · W47 · 2026"});
                await option.waitFor({state:"attached",timeout:30000});
                await period.selectOption(await option.getAttribute("value"));
                await main.getByRole("combobox",{name:"Message language",exact:true}).selectOption("ro");
                const draft=main.getByLabel("Edit individual feedback message",{exact:true});
                assert.match(await draft.inputValue(),/Salut, Synthetic/);
                assert.match(await draft.inputValue(),new RegExp("W47 2026 · "+station));
                await draft.fill("Synthetic individual draft for QA");
                const link=main.locator(".feedback-message-card a.feedback-share-main");
                assert.equal(await link.getAttribute("href"),"https://wa.me/?text="+encodeURIComponent("Synthetic individual draft for QA"));
                await main.getByRole("button",{name:"Reset text",exact:true}).click();
                assert.match(await draft.inputValue(),/Salut, Synthetic/);
                await main.getByRole("combobox",{name:"Message language",exact:true}).selectOption("en");
                assert.match(await draft.inputValue(),/Hi Synthetic/);
                await main.getByText("Team message · "+station+" · W47 2026",{exact:true}).click();
                const team=main.getByLabel("Edit team message",{exact:true});
                assert.match(await team.inputValue(),/Drivers in report: 1/);
                assert.doesNotMatch(await team.inputValue(),/Synthetic Planner|A1QAFBK/);
                const downloadPromise=page.waitForEvent("download");
                await main.getByRole("button",{name:/Export TXT/}).click();
                const download=await downloadPromise;
                const txt=await readFile(await download.path(),"utf8");
                assert.match(txt,/Hi Synthetic/);
                assert.ok(!txt.includes(station==="DZM1"?"Synthetic Planner Beta":"Synthetic Planner Alpha"));
                console.log("PASS bilingual individual feedback, editable WhatsApp link, anonymised team draft and TXT export "+viewport.width+"px");
              }
              if(id==="evidence"){
                const main=page.locator("main[data-mx-module='evidence']");
                await main.getByRole("heading",{name:"Operational Investigations",exact:true}).waitFor({timeout:30000});
                await main.getByText("Exemption & Scorecard Appeal Builder",{exact:true}).click();
                const builder=main.locator("details").filter({hasText:"Exemption & Scorecard Appeal Builder"});
                const copy=builder.getByRole("button",{name:"Copy appeal draft",exact:true});
                assert.equal(await copy.isDisabled(),true,"Incomplete appeal cannot be exported or copied as ready");
                await builder.getByLabel("Appeal metric",{exact:true}).selectOption("PSB");
                const station=builder.getByLabel("Appeal station",{exact:true});
                if(await station.isEnabled())await station.fill("DZM1");
                const site=await station.inputValue();
                await builder.getByLabel("Appeal reporting week",{exact:true}).fill("2026-W47");
                await builder.getByLabel("Observed discrepancy",{exact:true}).fill("Synthetic reported discrepancy.");
                await builder.getByLabel("Appeal evidence references",{exact:true}).fill("Synthetic verified report REF-QA.");
                await builder.getByLabel("Requested review",{exact:true}).fill("Please review the reported metric.");
                await builder.getByText("Required fields supplied. Verify accuracy and eligibility before submitting.",{exact:true}).waitFor();
                assert.equal(await copy.isEnabled(),true);
                const downloadPromise=page.waitForEvent("download");
                await builder.getByRole("button",{name:"Export TXT",exact:true}).click();
                const download=await downloadPromise;
                assert.match(download.suggestedFilename(),new RegExp("MetrixIQ-Appeal-PSB-"+site+"-2026-W47\\.txt"));
                const text=await readFile(await download.path(),"utf8");
                assert.match(text,/Synthetic verified report REF-QA/);
                assert.match(text,/whether a correction or exemption is applicable/);
                await builder.getByRole("button",{name:"Reset draft",exact:true}).click();
                assert.equal(await copy.isDisabled(),true);
                console.log("PASS exemption evidence requirements, text export and reset "+viewport.width+"px");
              }
              await page.getByRole("button",{name:"Return to overview"}).click();
              await page.locator("main[data-mx-module='dashboard']").waitFor({timeout:30000});
              console.log("PASS manager route "+id+" "+viewport.width+"px");
            }
          }
          assert.deepEqual(errors,[],"Authenticated runtime errors");
          console.log("PASS authenticated "+fixture.role+" "+viewport.width+"px: shell, overflow, no Super Admin");
        }finally{await context.close();}
      }
      console.log("PASS "+fixture.role+": own tenant, cross-tenant RLS, effective permissions");
    }finally{await client.auth.signOut();}
  }

  if(local){
    const email=required("QA_ADMIN_EMAIL");
    const password=required("QA_ADMIN_PASSWORD");
    const org=required("QA_ADMIN_ORGANIZATION_ID");
    assert.match(email,/^metrixiq-qa[+.-][a-z0-9+.-]+@/i);
    assert.ok(fixtures.every(f=>f.org!==org&&f.email!==email));
    const client=createClient(staging,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const auth=await client.auth.signInWithPassword({email,password});
    assert.ok(!auth.error&&auth.data.user,"Local super admin authentication failed");
    try{
      const accounts=await client.rpc("admin_list_accounts");
      assert.ok(!accounts.error&&Array.isArray(accounts.data),"Super admin directory RPC must succeed");
      for(const f of fixtures)assert.ok(accounts.data.some(row=>row.email===f.email),"Synthetic account missing from privileged directory");
      for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
        const context=await browser.newContext({viewport});
        const errors=[];
        try{
          await context.route("**/*",route=>{
            const url=new URL(route.request().url());
            if(url.origin===origin&&/^\/api\/(?:billing|ai|admin)(?:\/|$)/.test(url.pathname))return route.abort();
            return url.origin===origin||url.origin===staging?route.continue():route.abort();
          });
          await context.addInitScript(id=>localStorage.setItem("metrixiq.organizationId",id),org);
          const page=await context.newPage();
          page.on("pageerror",error=>errors.push(error.name));
          await page.goto(origin+"/login");
          await page.getByLabel("Email",{exact:true}).fill(email);
          await page.getByLabel("Password",{exact:true}).fill(password);
          await page.locator("button.submit-btn").click();
          await page.waitForURL(url=>url.pathname==="/app"||url.pathname==="/app/",{timeout:30000});
          await page.goto(origin+"/app?view=admin");
          const main=page.locator("main[data-mx-module='admin']");
          await main.getByRole("heading",{name:"Super Admin · Platform Monitor",exact:true}).waitFor({timeout:30000});
          await main.getByText("Platform Analytics · recent activity",{exact:true}).click();
          await main.getByLabel("Analytics activity window",{exact:true}).selectOption("30");
          await main.getByRole("heading",{name:"Trial follow-up",exact:true}).waitFor();
          await main.getByRole("heading",{name:"Recent report types",exact:true}).waitFor();
          const analytics=main.locator("details").filter({hasText:"Platform Analytics · recent activity"});
          await analytics.getByRole("table").waitFor({timeout:30000});
          assert.ok(!(await analytics.innerText()).includes(fixtures[0].email),"Analytics must remain aggregated");
          console.log("PASS platform analytics range selector, trial summary and aggregate report types "+viewport.width+"px");
          const search=main.getByLabel("Search platform accounts",{exact:true});
          await search.fill(fixtures[0].email);
          await main.getByRole("status").filter({hasText:/1 matching accounts/}).waitFor({timeout:30000});
          await main.getByRole("button",{name:"Clear filters",exact:true}).click();
          await search.fill("no-such-synthetic-account-qa");
          await main.getByRole("status").filter({hasText:/0 matching accounts/}).waitFor();
          await page.goto(origin+"/app?view=ai-lab");
          const ai=page.locator("main[data-mx-module='ai-lab']");
          await ai.getByRole("heading",{name:/AI Lab/}).waitFor({timeout:30000});
          await ai.getByRole("navigation",{name:"AI Lab sections"}).waitFor();
          assert.deepEqual(errors,[],"Super admin runtime errors");
          console.log("PASS disposable Super Admin directory, search, clear and AI Lab navigation "+viewport.width+"px");
        }finally{await context.close();}
      }
    }finally{await client.auth.signOut();}
  }
}finally{await browser.close();}
