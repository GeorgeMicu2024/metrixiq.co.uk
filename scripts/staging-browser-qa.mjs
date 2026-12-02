import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:3000";
const browser = await chromium.launch({ headless: true });
const errors = [];
await mkdir("qa-artifacts", { recursive: true });
try {
  for (const viewport of [{width:1440,height:900},{width:390,height:844},{width:360,height:800}]) {
    const context = await browser.newContext({viewport, isMobile:viewport.width<600, hasTouch:viewport.width<600, deviceScaleFactor:1});
    // This suite never talks to a remote database, Stripe or an AI provider.
    await context.route("**/*", route => route.request().url().startsWith(origin+"/") ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on("pageerror", error=>errors.push(viewport.width+": "+error.message));
    await page.goto(origin+"/app/staging-preview",{waitUntil:"networkidle"});
    await page.getByText("Interactive design preview · synthetic data only",{exact:true}).waitFor();
    const primary = page.locator(".mx2-kpi.primary strong");
    await page.waitForFunction(()=>document.querySelector(".mx2-kpi.primary strong")?.textContent==="91.82");
    assert.equal(await primary.innerText(),"91.82");
    await page.getByLabel("Preview station",{exact:true}).selectOption("DLS4");
    await page.waitForFunction(()=>document.querySelector(".mx2-kpi.primary strong")?.textContent==="92.46");
    assert.equal(await primary.innerText(),"92.46");
    await page.getByLabel("Scorecard week",{exact:true}).selectOption("202647");
    await page.waitForFunction(()=>document.querySelector(".mx2-kpi.primary strong")?.textContent==="92.00");
    assert.equal(await primary.innerText(),"92.00");
    await page.getByLabel("Trend range",{exact:true}).selectOption("4");
    await page.waitForFunction(()=>document.querySelectorAll(".mx2-chart circle").length===4);
    assert.equal(await page.locator(".mx2-chart circle").count(),4);
    await page.getByLabel("Preview station",{exact:true}).selectOption("all");
    await page.waitForFunction(()=>document.querySelectorAll(".mx2-legend span").length===4);
    assert.equal(await page.locator(".mx2-legend span").count(),4);
    if(viewport.width<600){
      await page.getByRole("navigation",{name:"Preview navigation"}).getByRole("button",{name:"More"}).click();
      await page.locator(".sidebar.open").waitFor();
      await page.getByRole("button",{name:"Close navigation",exact:true}).first().click();
      await page.locator(".sidebar.open").waitFor({state:"detached"});
    }
    const dimensions = await page.evaluate(()=>({window:innerWidth,document:document.documentElement.scrollWidth}));
    assert.ok(dimensions.document<=dimensions.window+2, "Horizontal page overflow at "+viewport.width+": "+JSON.stringify(dimensions));
    await page.screenshot({path:"qa-artifacts/dashboard-"+viewport.width+".png",fullPage:true});
    // The shortcut is wired to the actual private module, then the app requires login.
    await page.locator(".mx2-actions").getByRole("button",{name:"Wave Plan"}).click();
    await page.waitForURL(url=>url.pathname==="/login",{timeout:20000});
    console.log("PASS "+viewport.width+"px: station, week, chart, navigation, overflow, private login gate");
    await context.close();
  }
  // A clipped hero can pass scrollWidth checks because .mk-home hides overflow.
  for (const width of [761,800,900,1000,1024,1440]) {
    const context = await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1});
    await context.route("**/*", route => route.request().url().startsWith(origin+"/") ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on("pageerror", error=>errors.push(width+": homepage: "+error.message));
    await page.goto(origin+"/",{waitUntil:"networkidle"});
    await page.locator(".mk-hero-product-preview").waitFor({state:"visible"});
    const boxes = await page.evaluate(()=>{
      const hero=document.querySelector(".mk-hero").getBoundingClientRect();
      return [".mk-hero-copy",".mk-hero-product-preview"].map(selector=>{
        const box=document.querySelector(selector).getBoundingClientRect();
        return {selector,left:box.left,right:box.right,top:box.top,bottom:box.bottom,heroLeft:hero.left,heroRight:hero.right};
      });
    });
    for(const box of boxes) assert.ok(box.left>=box.heroLeft-1 && box.right<=box.heroRight+1, "Clipped homepage hero at "+width+": "+JSON.stringify(box));
    if(width<=1000) assert.ok(boxes[1].top>=boxes[0].bottom-1, "Tablet hero tracks overlap at "+width);
    const carrierLogos = page.locator(".mk-network-logos .carrier-logo");
    assert.equal(await carrierLogos.count(),8,"Expected all eight carrier marks");
    const carrierHeights=await carrierLogos.evaluateAll(logos=>logos.map(logo=>({height:logo.getBoundingClientRect().height,minHeight:parseFloat(getComputedStyle(logo).minHeight)})));
    for(const logo of carrierHeights) assert.ok(logo.height>=47.5 && logo.minHeight>=48,"Carrier logo sizing regression at "+width+": "+JSON.stringify(logo));
    assert.equal(await page.locator(".carrier-evri > strong").evaluate(el=>getComputedStyle(el).fontSize),"23px");
    await page.screenshot({path:"qa-artifacts/homepage-"+width+".png"});
    console.log("PASS homepage hero bounds "+width+"px");
    await context.close();
  }
  // Staging has no Google OAuth provider; report that locally without contacting Supabase.
  for (const viewport of [{width:390,height:844},{width:1440,height:900}]) {
    const context=await browser.newContext({viewport});
    const oauthRequests=[];
    await context.route("**/*",route=>{
      const url=route.request().url();
      if(url.includes("/auth/v1/authorize")) oauthRequests.push(url);
      return url.startsWith(origin+"/")?route.continue():route.abort();
    });
    const page=await context.newPage();
    page.on("pageerror",error=>errors.push(viewport.width+": auth: "+error.message));
    const message="Google sign-in is not configured in this test environment. Use a dedicated staging email and password.";
    await page.goto(origin+"/",{waitUntil:"networkidle"});
    await page.locator(".mk-header .mk-get").click();
    const dialog=page.getByRole("dialog");
    await dialog.getByRole("button",{name:"Continue with Google"}).click();
    await dialog.getByText(message,{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/");
    assert.ok(await dialog.getByRole("button",{name:"Start Free Trial"}).isEnabled());
    await page.goto(origin+"/login",{waitUntil:"networkidle"});
    await page.getByRole("button",{name:"Continue with Google"}).click();
    await page.getByText(message,{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/login");
    assert.deepEqual(oauthRequests,[]);
    console.log("PASS "+viewport.width+"px: unconfigured Google OAuth stays in app");
    await context.close();
  }
  for (const endpoint of ["checkout","portal"]){
    const response=await fetch(origin+"/api/billing/"+endpoint,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
    assert.equal(response.status,503,endpoint+" must be disabled in staging");
    assert.match((await response.json()).error,/disabled in isolated staging/);
    console.log("PASS staging "+endpoint+" rejection");
  }
  assert.deepEqual(errors,[],"Browser runtime errors");
} finally { await browser.close(); }
