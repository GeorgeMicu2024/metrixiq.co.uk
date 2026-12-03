import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

// UI-only integration fixture: no real authentication or database calls.
const origin = "http://127.0.0.1:3000";
const supabase = "https://hsbxqiuvciwalxogqceb.supabase.co";
const user = { id:"00000000-0000-4000-8000-000000000001", aud:"authenticated", role:"authenticated", email:"sidebar-qa@example.invalid", app_metadata:{}, user_metadata:{full_name:"Synthetic QA"}, created_at:"2026-01-01T00:00:00Z" };
const org = {id:"00000000-0000-4000-8000-000000000002", name:"Synthetic QA", plan:"full", created_by:user.id};
const expiry = Math.floor(Date.now()/1000)+3600;
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = b64({alg:"HS256",typ:"JWT"})+"."+b64({sub:user.id,role:"authenticated",aud:"authenticated",exp:expiry})+".synthetic-only";
const session={access_token:token,refresh_token:"synthetic-only",token_type:"bearer",expires_at:expiry,expires_in:3600,user};
const browser=await chromium.launch({headless:true});
await mkdir("qa-artifacts",{recursive:true});
try {
  for (const width of [390,1440]) {
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block"});
    const permissions={view_dashboard:true,view_driver_data:true,view_scorecards:true,view_reports:true};
    await context.addInitScript(value=>{localStorage.setItem("sb-hsbxqiuvciwalxogqceb-auth-token",JSON.stringify(value));},session);
    await context.routeWebSocket("**/*", socket=>socket.close());
    await context.route("**/*",async route=>{
      const req=route.request(), url=new URL(req.url());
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
      else if(path.endsWith("/organization_members")) body=[{organization_id:org.id,role:"manager",site_scope:[],organizations:org}];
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
    await openMenu();
    const sidebar=page.locator(".sidebar .app-nav");
    const quick=sidebar.locator(".nav-group").filter({has:page.locator(".nav-section",{hasText:"QUICK ACCESS"})});
    const labels=()=>quick.locator(":scope > div:not(.nav-quick-more) button i").allTextContents();
    const expected=["Home","Daily Dispatch","Site Scorecards","Driver Scorecards","AI Analyst"];
    assert.deepEqual(await labels(),expected);
    const administration=sidebar.getByRole("button",{name:/ADMINISTRATION/i});
    await administration.click();
    assert.equal(await sidebar.getByText("Super Admin",{exact:true}).count(),0);
    assert.ok(await sidebar.getByText("Plans & Billing",{exact:true}).isVisible());
    await administration.click();
    const more=quick.getByRole("button",{name:"Show more quick access modules"});
    await more.click();
    assert.equal(await labels().then(x=>x.length),9);
    assert.deepEqual((await labels()).slice(2,5),["CHECK LOR","NDNR","CHECK eMentor"]);
    await quick.getByRole("button",{name:"Show fewer quick access modules"}).click();
    assert.deepEqual(await labels(),expected);
    if(width<=900) {
      const height=await quick.locator(":scope > div:not(.nav-quick-more) button").first().evaluate(el=>el.getBoundingClientRect().height);
      assert.ok(height>=43.5,"Mobile shortcut must retain a 44px touch target, got "+height);
    }
    await page.screenshot({path:"qa-artifacts/sidebar-"+width+"-collapsed.png"});
    await more.click();
    await page.screenshot({path:"qa-artifacts/sidebar-"+width+"-expanded.png"});
    console.log("PASS synthetic authenticated sidebar: "+width+"px, disclosure, order, role restriction");
    await context.close();
  }
} finally {await browser.close();}
