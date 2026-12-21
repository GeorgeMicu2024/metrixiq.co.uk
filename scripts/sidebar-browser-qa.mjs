import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

// UI-only integration fixture: no real authentication or database calls.
const origin = "http://127.0.0.1:3000";
const supabase = "https://hsbxqiuvciwalxogqceb.supabase.co";
const user = { id:"00000000-0000-4000-8000-000000000001", aud:"authenticated", role:"authenticated", email:"sidebar-qa@example.invalid", app_metadata:{}, user_metadata:{full_name:"Synthetic QA"}, created_at:"2026-01-01T00:00:00Z" };
const org = {id:"00000000-0000-4000-8000-000000000002", name:"Synthetic QA", plan:"full", created_by:user.id};
const expiry = Math.floor(Date.now()/1000)+3600;
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = b64({alg:"HS256",typ:"JWT"})+"."+b64({sub:user.id,role:"authenticated",aud:"authenticated",exp:expiry})+".synthetic-only";
const session={access_token:token,refresh_token:"synthetic-only",token_type:"bearer",expires_at:expiry,expires_in:3600,user};
await mkdir("qa-artifacts",{recursive:true});
for (const [engine,type,width,height] of [["chromium",chromium,390,900],["chromium",chromium,1440,900],["webkit-wheel",webkit,390,650],["webkit-touch",webkit,390,650]]) {
  const browser=await type.launch({headless:true});
  try {
    const context=await browser.newContext({viewport:{width,height},serviceWorkers:"block",...(engine==="webkit-touch"?{isMobile:true,hasTouch:true,deviceScaleFactor:3}:{})});
    let fixtureRole="manager";
    let heatmapFixture=false;
    const savedLocations=[];
    const financeRows=[];
    const permissions={view_dashboard:true,view_driver_data:true,view_scorecards:true,view_reports:true};
    await context.addInitScript(value=>{localStorage.setItem("sb-hsbxqiuvciwalxogqceb-auth-token",JSON.stringify(value));},session);
    await context.routeWebSocket("**/*", socket=>socket.close());
    await context.route("**/*",async route=>{
      const req=route.request(), url=new URL(req.url());
      if(heatmapFixture && url.origin===origin && url.pathname==="/geo/codepoint/LS12.json") return route.fulfill({json:{district:"LS12",crs:"EPSG:27700",release:"2026-11",points:{"LS12 1AA":[426000,432000,10],"LS12 1AB":[427200,432600,10]}}});
      if(heatmapFixture && url.origin===origin && url.pathname.startsWith("/geo/streets/")) {
        const tile=url.pathname.split("/").pop().replace(".json.gz","");
        const [x,y]=tile.split("-").map(Number);
        return route.fulfill({json:{tile,crs:"EPSG:27700",roads:[["Synthetic Road","Minor Road",[[x*10000+100,y*10000+100],[x*10000+9000,y*10000+9000]]]]}});
      }
      if(url.origin===origin && !url.pathname.startsWith("/api/")) return route.continue();
      if(url.origin!==supabase) return route.abort();
      const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,OPTIONS,PATCH,DELETE"};
      if(req.method()==="OPTIONS") return route.fulfill({status:204,headers});
      let body=null;
      const path=url.pathname;
      if(path==="/auth/v1/user") body=user;
      else if(path.endsWith("/rpc/is_platform_admin")) body=false;
      else if(path.endsWith("/rpc/get_workspace_access")) body={effective_plan:"full",onboarding_completed:true,suspended:false};
      else if(path.endsWith("/rpc/get_my_effective_permissions")) body=permissions;
      else if(path.endsWith("/organization_members")) body=[{organization_id:org.id,role:fixtureRole,site_scope:[],organizations:org}];
      else if(path.endsWith("/rpc/list_organization_hierarchy")) body=heatmapFixture?[{site:"DLS4",active:true},{site:"DZM1",active:true}]:fixtureRole==="admin"?[{site:"DLS4",active:true}]:[];
      else if(path.endsWith("/route_financial_entries")) {
        assert.equal(fixtureRole,"admin");
        if(req.method()==="POST"){
          const payload=req.postDataJSON();
          assert.ok(payload.every(row=>row.organization_id===org.id&&row.site==="DLS4"));
          financeRows.push(...payload.map((row,i)=>({...row,id:"qa-"+i})));
          return route.fulfill({status:201,headers,body:""});
        }
        assert.equal(url.searchParams.get("organization_id"),"eq."+org.id);
        return route.fulfill({status:200,headers:{...headers,"access-control-expose-headers":"content-range","content-range":financeRows.length?"0-"+(financeRows.length-1)+"/"+financeRows.length:"*/0"},json:financeRows});
      }
      else if(heatmapFixture && path.endsWith("/feedback_events")) {
        throw Error("Dedicated heatmap must never query CDF feedback events");
      }
      else if(heatmapFixture && path.endsWith("/concession_location_records")) {
        assert.equal(url.searchParams.get("organization_id")||"eq."+org.id,"eq."+org.id);
        if(req.method()==="POST"){
          const payload=req.postDataJSON();
          assert.ok(payload.every(row=>row.organization_id===org.id&&row.site==="DLS4"&&row.postcode==="LS12 1AA"));
          assert.ok(payload.every(row=>Object.keys(row).sort().join(",")==="event_date,organization_id,postcode,shipment_id,site"));
          assert.equal(url.searchParams.get("on_conflict"),"organization_id,shipment_id");
          const added=payload.filter(row=>!savedLocations.some(x=>x.shipment_id===row.shipment_id)).map((row,i)=>({...row,id:"imported-"+i}));
          savedLocations.push(...added);
          return route.fulfill({status:201,headers,json:added.map(row=>({id:row.id}))});
        }
        const date=new Date().toISOString().slice(0,10);
        body=["LS12 1AA","LS12 1AA","LS12 1AB","LS12 1AB"].map((postcode,i)=>({id:"qa-event-"+i,organization_id:org.id,site:i===3?"DZM1":"DLS4",event_date:date,postcode,shipment_id:"QA-TRACK-"+i})).concat(savedLocations);
        const site=url.searchParams.get("site");
        if(site?.startsWith("eq."))body=body.filter(row=>row.site===site.slice(3));
      }
      else if(path.endsWith("/profiles")) body={full_name:"Synthetic QA",email:user.email};
      else if(path.endsWith("/organizations")) body={stripe_customer_id:null,stripe_subscription_id:null};
      else if(path.includes("/rest/v1/")&&!path.includes("/rpc/")) body=(req.headers().accept||"").includes("vnd.pgrst.object")?null:[];
      return route.fulfill({status:200,headers,json:body});
    });
    const page=await context.newPage();
    await page.goto(origin+"/app",{waitUntil:"domcontentloaded"});
    await page.locator(".app-shell .app-nav").waitFor({state:"attached",timeout:20000});
    const openMenu=async()=>{if(width<=900) await page.getByRole("button",{name:"Toggle navigation",exact:true}).click();};
    const contrast=await page.locator(".homev2-minimal").evaluate(root=>{
      const rgb=value=>(value.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
      const luminance=channels=>channels.map(v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
      const base=luminance(rgb(getComputedStyle(root).backgroundColor));
      return [".mx2-intro h1",".mx2-intro p",".mx2-kicker",".mx2-period label",".mx2-period small"].map(selector=>{
        const fg=luminance(rgb(getComputedStyle(root.querySelector(selector)).color));
        return {selector,ratio:(Math.max(base,fg)+.05)/(Math.min(base,fg)+.05)};
      });
    });
    for(const item of contrast) assert.ok(item.ratio>=4.5,"Home overview contrast at "+width+"px: "+JSON.stringify(item));
    if(width<=900){
      // Start with a genuinely scrollable page at a nonzero document position.
      await page.locator(".app-body").evaluate(el=>{el.style.minHeight="2000px";});
      await page.evaluate(()=>window.scrollTo({top:160,behavior:"instant"}));
      await page.waitForFunction(()=>window.scrollY>0);
      const before=await page.evaluate(()=>window.scrollY);
      assert.ok(before>0,"Regression fixture must start away from the top");
      const background=()=>page.locator(".app-body").evaluate(el=>el.getBoundingClientRect().top);
      const original=await background();
      // Dispatch the existing toggle without Playwright scrolling its target into view.
      await page.getByRole("button",{name:"Toggle navigation",exact:true}).evaluate(el=>el.click());
      await page.waitForFunction(()=>document.body.style.position==="fixed");
      assert.ok(Math.abs(await background()-original)<=1,"Opening must preserve the background position");
      const nav=page.locator(".sidebar .app-nav");
      const more=nav.getByRole("button",{name:"Show more pages"});
      await more.click();
      await nav.evaluate(el=>{el.scrollTop=0;});
      const box=await nav.boundingBox();
      assert.ok(box,"Drawer must be visible");
      assert.ok(await nav.evaluate(el=>el.scrollHeight>el.clientHeight),"Drawer must be independently scrollable");
      if(engine==="webkit-touch"){
        // Playwright WebKit mobile does not expose native swipe or wheel input.
        // Check the touch-specific CSS and scroll geometry, without claiming a native swipe.
        assert.equal(await nav.evaluate(el=>getComputedStyle(el).touchAction),"pan-y");
        assert.equal(await page.locator(".mobile-overlay").evaluate(el=>getComputedStyle(el).touchAction),"none");
        assert.equal(await nav.evaluate(el=>getComputedStyle(el).overscrollBehaviorY),"contain");
        await nav.evaluate(el=>el.scrollBy(0,360));
        await page.waitForFunction(()=>document.querySelector(".sidebar .app-nav").scrollTop>0);
        await nav.evaluate(el=>{el.scrollTop=el.scrollHeight;});
        await page.evaluate(()=>window.scrollBy(0,900));
      }else{
        await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
        await page.mouse.wheel(0,360);
        await page.waitForFunction(()=>document.querySelector(".sidebar .app-nav").scrollTop>0);
        await nav.evaluate(el=>{el.scrollTop=el.scrollHeight;});
        await page.mouse.wheel(0,900);
        await page.mouse.move(width-12,height/2);
        await page.mouse.wheel(0,900);
      }
      await page.waitForTimeout(200);
      assert.ok(Math.abs(await background()-original)<=1,"Drawer and backdrop scroll must not move the background");
      if(engine==="webkit-touch") await page.touchscreen.tap(width-12,height/2);
      else await page.locator(".mobile-overlay").click({position:{x:width-12,y:height/2}});
      await page.waitForFunction(()=>document.body.style.position!=="fixed");
      assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-before)<=1,"Closing must restore original scroll position");
      // Separately verify the normal pointer interaction at the top of the page.
      await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
      await openMenu();
      await nav.getByRole("button",{name:"Hide more pages"}).click();
      console.log("PASS mobile scroll isolation, drawer scroll, backdrop and restored position "+engine);
    }else{
      await openMenu();
    }
    const sidebar=page.locator(".sidebar .app-nav");
    const quick=sidebar.locator(".nav-group").filter({has:page.locator(".nav-section",{hasText:"MAIN"})});
    const labels=()=>quick.locator(":scope > div:not(.nav-quick-more) button i").allTextContents();
    // The synthetic workspace has no DLS2/DLS4/DZM1 station and is not DCSL, so the
    // station-only Daily Dispatch (DCSL wave plan) page is hidden for it.
    // MAIN pages stay visible; everything else is under "More", grouped by topic.
    const expected=["Home","Driver Scorecards","Driver Feedback","Link Center","Site Scorecards","CHECK LOR","NDNR","CHECK eMentor","Driver Coaching","Drivers","Import Center"];
    assert.deepEqual(await labels(),expected);
    assert.equal(await sidebar.getByText("Plans & Billing",{exact:true}).count(),0,"More pages start hidden");
    const more=sidebar.getByRole("button",{name:"Show more pages"});
    await more.click();
    assert.equal(await sidebar.getByText("Super Admin",{exact:true}).count(),0);
    assert.ok(await sidebar.getByText("Plans & Billing",{exact:true}).isVisible());
    await sidebar.getByRole("button",{name:"Hide more pages"}).click();
    assert.deepEqual(await labels(),expected);
    if(width<=900) {
      const height=await quick.locator(":scope > div:not(.nav-quick-more) button").first().evaluate(el=>el.getBoundingClientRect().height);
      assert.ok(height>=43.5,"Mobile shortcut must retain a 44px touch target, got "+height);
    }
    await page.screenshot({path:"qa-artifacts/sidebar-"+engine+"-"+width+"-collapsed.png"});
    await more.click();
    await page.screenshot({path:"qa-artifacts/sidebar-"+engine+"-"+width+"-expanded.png"});
    console.log("PASS synthetic authenticated sidebar: "+engine+" "+width+"px, disclosure, order, role restriction");
    // Direct sidebar entry must open the actual map without visiting CDF first.
    const moreToggle=sidebar.getByRole("button",{name:"Show more pages"});
    if(await moreToggle.count()) await moreToggle.click();
    await sidebar.getByRole("button",{name:"Concessions Heatmap",exact:true}).click();
    await page.getByRole("heading",{name:"Concessions Heatmap",exact:true}).waitFor({timeout:20000});
    assert.equal(new URL(page.url()).searchParams.get("view"),"concession-heatmap");
    assert.equal(await page.locator("main").getByRole("button",{name:"CDF Feedback",exact:true}).count(),0,"CDF must not be duplicated in heatmap navigation");
    const date=await page.getByLabel("Heatmap report end",{exact:true}).inputValue();
    assert.match(date,/^\d{4}-\d{2}-\d{2}$/,"Default date must be valid across locales and engines");
    await page.getByRole("heading",{name:"Concession totals",exact:true}).waitFor({timeout:20000});
    assert.equal(await page.locator(".hm-map-svg").count(),0,"Full postcodes remain restricted to concession reviewers");
    assert.equal(await page.getByRole("button",{name:"Concession Intelligence",exact:true}).count(),0,"A user without incident management must not gain access from the direct link");
    console.log("PASS direct Concessions Heatmap navigation and valid ISO date "+engine+" "+width+"px");
    if(engine==="webkit-touch" || (engine==="chromium"&&width===390)){
      heatmapFixture=true;
      permissions.manage_incidents=true;
      await page.goto(origin+"/app?view=concession-heatmap",{waitUntil:"domcontentloaded"});
      const globalStation=page.getByLabel("Filter workspace by site",{exact:true});
      const station=globalStation;
      assert.equal(await page.getByLabel("Filter concessions by site",{exact:true}).count(),0,"Only the global site selector should exist");
      await station.locator("option[value='DLS4']").waitFor({state:"attached",timeout:20000});
      const checkStation=async(site,count)=>{
        await station.selectOption(site);
        assert.equal(await globalStation.inputValue(),site,"Local and global site selectors must agree");
        await page.waitForFunction(expected=>document.querySelector(".hm-total strong")?.textContent===expected,String(count));
        await page.waitForFunction(expected=>document.querySelector('[data-testid="heatmap-visible-events"]')?.textContent===expected,String(count));
        const ranking=page.getByRole("region",{name:"Concession hotspot ranking"});
        await ranking.getByRole("heading",{name:"Concession hotspots & trends"}).waitFor();
        assert.equal(await ranking.locator(".hm-ranking-row").first().locator(".hm-ranking-area strong").textContent(),String(count),"Ranking must match selected station totals");
        assert.match(await ranking.locator(".hm-ranking-row").first().textContent(),/LS12/);
      };
      await checkStation("DLS4",3);
      await checkStation("DZM1",1);
      await checkStation("all",4);
      await checkStation("DLS4",3);
      console.log("PASS isolated station heatmap counts and synchronized selector "+engine);
      const maps=[page.locator('svg[aria-label="Postcode reference location plot"]')];
      for(const map of maps){
        await map.waitFor({timeout:20000});
        assert.equal(await page.locator(".hm-map-svg").count(),1,"Exactly one street map");
        await page.waitForFunction(()=>document.querySelector('[data-testid="heatmap-visible-events"]')?.textContent==="3");
        assert.equal(await map.locator("[data-hotspot-count]").evaluateAll(els=>els.reduce((n,el)=>n+Number(el.dataset.hotspotCount),0)),3,"Numbered hotspots sum to the visible count");
        assert.equal(await page.getByRole("heading",{name:"District intensity",exact:true}).count(),0,"No duplicate district panel");
        await map.scrollIntoViewIfNeeded();
        assert.equal(await map.evaluate(el=>getComputedStyle(el).touchAction),"none");
        if(map===maps[0]){
          assert.ok(await map.evaluate(el=>el.querySelector("canvas")?.getContext("2d").getImageData(0,0,el.querySelector("canvas").width,el.querySelector("canvas").height).data.some((v,i)=>i%4===3&&v>0)),"Density canvas must contain visible heat pixels");
          assert.ok(await map.evaluate(el=>el.getBoundingClientRect().height/el.getBoundingClientRect().width>=.85),"Mobile street map must have a useful near-square viewport");
        }
        const modes=page.getByRole("group",{name:"Concession map mode"});
        const heatButton=modes.getByRole("button",{name:"Heatmap",exact:true});
        const hotspotButton=modes.getByRole("button",{name:"Hotspots",exact:true});
        assert.equal(await heatButton.getAttribute("aria-pressed"),"true");
        await hotspotButton.click();
        assert.equal(await map.locator("canvas").count(),0,"Hotspots mode disables density layer");
        await heatButton.click();
        await map.locator("canvas").waitFor({state:"attached"});
        const controls=map.locator("..");
        await controls.getByRole("button",{name:"Reset postcode map"}).click();
        const initialSpan=Number(await map.getAttribute("data-map-span"));
        const minus=controls.getByRole("button",{name:"Zoom out postcode map"});
        assert.equal(await minus.isEnabled(),true,"Fit bounds must not disable zoom out");
        await minus.click();
        await page.waitForFunction(s=>Number(document.querySelector("svg[data-map-span]").dataset.mapSpan)>s*1.9,initialSpan);
        await minus.click();
        await page.waitForFunction(s=>Number(document.querySelector("svg[data-map-span]").dataset.mapSpan)>s*3.9,initialSpan);
        console.log("PASS regional zoom-out and map modes "+engine);
        // Reset to initial fit before pinching.
        await map.locator("..").getByRole("button",{name:/Reset .*map/}).click();
        await map.scrollIntoViewIfNeeded();
        const before=Number(await map.getAttribute("data-map-zoom"));
        const box=await map.boundingBox();
        assert.ok(box&&box.width>100&&box.height>100);
        const x=box.x+box.width*.45,y=box.y+box.height*.45;
        const scrollBefore=await page.evaluate(()=>window.scrollY);
        const native=engine==="chromium";
        const cdp=native?await context.newCDPSession(page):null;
        if(cdp)await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
        const gesture=async(from,to)=>{
          const committed=await map.getAttribute("data-map-zoom");
          const frame=map.getByTestId("street-camera-frame");
          if(cdp){
            const send=(type,gap)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:x-gap,y,id:1},{x:x+gap,y,id:2}]});
            await send("touchStart",from);
            for(let i=1;i<=4;i++){await send("touchMove",from+(to-from)*i/4);await page.waitForTimeout(35);}
            assert.ok(await frame.getAttribute("transform"),"Camera must preview during the gesture");
            assert.equal(await map.getAttribute("data-map-zoom"),committed,"No expensive camera commit before touch end");
            await send("touchEnd",0);
          }else{
            // WebKit Playwright does not support native multi-touch injection.
            // Dispatch DOM touch lists against the real mounted SVG.
            await map.evaluate(async(el,{x,y,from,to,committed})=>{
              const emit=(type,gap)=>{
                const event=new Event(type,{bubbles:true,cancelable:true});
                const touches=type==="touchend"?[]:[{identifier:1,clientX:x-gap,clientY:y,target:el},{identifier:2,clientX:x+gap,clientY:y,target:el}];
                Object.defineProperty(event,"touches",{value:touches});
                el.dispatchEvent(event);
                if(type==="touchmove"&&!event.defaultPrevented)throw Error("Native page gesture was not cancelled");
              };
              emit("touchstart",from);
              for(let i=1;i<=4;i++){emit("touchmove",from+(to-from)*i/4);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}
              if(!el.querySelector('[data-testid="street-camera-frame"]').getAttribute("transform"))throw Error("Missing live camera preview");
              if(el.dataset.mapZoom!==committed)throw Error("Camera committed before touch end");
              emit("touchend",0);
            },{x,y,from,to,committed});
          }
        };
        await gesture(25,65);
        await page.waitForFunction(({label,before})=>Number(document.querySelector('svg[aria-label="'+label+'"]').dataset.mapZoom)>before*1.4,{label:await map.getAttribute("aria-label"),before});
        const zoomed=Number(await map.getAttribute("data-map-zoom"));
        const visibleCount=Number(await page.getByTestId("heatmap-visible-events").textContent());
        const clusterCount=await map.locator("[data-hotspot-count]").evaluateAll(els=>els.reduce((n,el)=>n+Number(el.dataset.hotspotCount),0));
        assert.equal(clusterCount,visibleCount,"Viewport count follows zoom without duplicate events");
        await gesture(65,25);
        await page.waitForFunction(({label,zoomed})=>Number(document.querySelector('svg[aria-label="'+label+'"]').dataset.mapZoom)<zoomed*.8,{label:await map.getAttribute("aria-label"),zoomed});
        assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-scrollBefore)<=2,"Map pinch must not scroll the document");
        await page.waitForFunction(()=>!document.querySelector('svg[aria-label="Postcode reference location plot"]').hasAttribute("data-camera-moving"));
        const beforePan=await map.getAttribute("data-map-zoom");
        if(cdp){
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});
          for(let i=1;i<=6;i++){await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+10*i,y,id:1}]});await page.waitForTimeout(25);}
          assert.ok(await map.getByTestId("street-camera-frame").getAttribute("transform"),"Pan preview must move before release");
          await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
        }else{
          await map.evaluate(async(el,{x,y})=>{
            const emit=(type,dx)=>{
              const event=new Event(type,{bubbles:true,cancelable:true});
              Object.defineProperty(event,"touches",{value:type==="touchend"?[]:[{identifier:1,clientX:x+dx,clientY:y,target:el}]});
              el.dispatchEvent(event);
            };
            emit("touchstart",0);
            for(let i=1;i<=6;i++){emit("touchmove",10*i);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}
            if(!el.querySelector('[data-testid="street-camera-frame"]').getAttribute("transform"))throw Error("Missing pan preview");
            emit("touchend",0);
          },{x,y});
        }
        await page.waitForFunction(()=>!document.querySelector('svg[aria-label="Postcode reference location plot"]').hasAttribute("data-camera-moving"));
        assert.equal(await map.getAttribute("data-map-zoom"),beforePan,"Pan must preserve zoom");
        assert.equal(await map.getByTestId("street-camera-frame").getAttribute("transform"),null,"Preview clears after camera commit");
        const panCount=Number(await page.getByTestId("heatmap-visible-events").textContent());
        assert.equal(await map.locator("[data-hotspot-count]").evaluateAll(els=>els.reduce((n,el)=>n+Number(el.dataset.hotspotCount),0)),panCount);
        console.log("PASS cached camera preview, deferred commit and pan count reconciliation "+engine);
        if(cdp){await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:false});await cdp.detach();}
        console.log("PASS map pinch in/out "+(native?"Chromium native CDP multi-touch":"WebKit synthetic DOM touch events")+" "+await map.getAttribute("aria-label"));
      }
      await page.screenshot({path:"qa-artifacts/heatmap-"+engine+".png"});
      await page.getByText("Import concessions",{exact:true}).click();
      const panel=page.locator('details[aria-label="Concession postcode import"]');
      const date=new Date().toISOString().slice(0,10);
      await panel.getByLabel("Amazon concessions report (CSV/XLSX)",{exact:true}).setInputFiles({name:"concessions.csv",mimeType:"text/csv",buffer:Buffer.from("Tracking Number,Service Area,DSP,Concession Date,Concession Type,Postcode\nQA-IMPORT-1,DLS4,DCSL,"+date+",DNR,LS12 1AA\n")});
      await panel.getByRole("button",{name:"Preview matched locations"}).click();
      await panel.getByText("Matched locations",{exact:true}).waitFor();
      await panel.getByLabel("I have checked that these matched records are authorised, confirmed DNR concessions from this station.").check();
      await panel.getByRole("button",{name:"Save verified locations"}).click();
      await page.waitForFunction(()=>document.querySelector(".hm-total strong")?.textContent==="4");
      assert.equal(savedLocations.length,1);
      console.log("PASS verified concession location import and map refresh "+engine);
      heatmapFixture=false;
      delete permissions.manage_incidents;
    }
    // Clean-home and finance authorization checks, using only intercepted synthetic data.
    await page.goto(origin+"/app",{waitUntil:"domcontentloaded"});
    await page.locator(".homev2-minimal").waitFor();
    assert.equal(await page.getByText("Get MetrixIQ ready for your team",{exact:true}).count(),0);
    assert.equal(await page.getByRole("heading",{name:"Route Profitability Centre",exact:true}).count(),0);
    await page.getByLabel("Customise dashboard",{exact:true}).click();
    await page.getByRole("button",{name:"Reset dashboard layout",exact:true}).waitFor();
    await page.getByLabel("Customise dashboard",{exact:true}).click();
    assert.equal(await page.locator(".sidebar .app-nav").getByText("FINANCE",{exact:true}).count(),0);
    await page.goto(origin+"/app?view=finance",{waitUntil:"domcontentloaded"});
    await page.locator(".homev2-minimal").waitFor();
    assert.equal(await page.locator(".finance-page").count(),0,"manager cannot access finance via direct URL");
    console.log("PASS clean Home and manager Finance restriction "+engine+" "+width+"px");
    await page.goto(origin+"/app?view=settings",{waitUntil:"domcontentloaded"});
    await page.getByRole("region",{name:"First steps"}).waitFor({timeout:20000});
    fixtureRole="admin";
    permissions.view_billing=true;
    await page.goto(origin+"/app?view=finance",{waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:"Route Profitability Centre",exact:true}).waitFor({timeout:20000});
    await page.locator(".finance-page").getByRole("combobox",{name:"Station",exact:true}).first().locator("option",{hasText:"DLS4"}).waitFor({state:"attached"});
    const finance=page.locator(".finance-page");
    const section=name=>finance.getByRole("button",{name,exact:true});
    assert.equal(await section("Route costs").getAttribute("aria-pressed"),"true");
    await section("Revenue import").click();
    await finance.locator('input[type=file]').setInputFiles({name:"routes.csv",mimeType:"text/csv",buffer:Buffer.from("station,route_date,route_code,revenue_gbp_ex_vat\nDLS4,2026-12-05,CA_A12,165.00\n")});
    await finance.getByRole("button",{name:"Replace draft with imported routes",exact:true}).click();
    assert.equal(await section("Route costs").getAttribute("aria-pressed"),"true");
    for(const [label,value] of [["Driver pay (£)","100"],["Fuel (£)","9"],["Vehicle costs (£)","20"],["Rescue costs (£)","0"],["Other costs (£)","0"]])await finance.getByLabel(label,{exact:true}).fill(value);
    await section("Forecast").click();
    await finance.getByLabel("Planned routes per week",{exact:true}).fill("140");
    await section("Route costs").click();
    assert.equal(await finance.getByLabel("Driver pay (£)",{exact:true}).inputValue(),"100");
    await finance.getByRole("button",{name:"Review & save",exact:true}).click();
    await finance.getByRole("button",{name:"Confirm save",exact:true}).click();
    await finance.getByText("1 route record(s) saved. Existing records were not changed.",{exact:true}).waitFor();
    assert.equal(financeRows.length,1);
    await section("History & reports").click();
    await finance.getByLabel("From",{exact:true}).fill("2026-12-01");
    await finance.getByLabel("To",{exact:true}).fill("2026-12-07");
    await finance.getByRole("button",{name:"Load records",exact:true}).click();
    await finance.getByRole("heading",{name:"Financial analytics",exact:true}).waitFor();
    await section("Forecast").click();
    await finance.getByRole("button",{name:"Use averages from loaded history",exact:true}).click();
    await finance.getByLabel("Planned routes per week",{exact:true}).fill("140");
    await finance.getByLabel("Additional weekly overhead (£)",{exact:true}).fill("1200");
    await finance.getByText("£3,840.00",{exact:true}).first().waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Finance must not overflow page width");
    console.log("PASS Finance four tabs, synthetic import/save/history/forecast "+engine+" "+width+"px");
    await context.close();
  } finally {await browser.close();}
}
