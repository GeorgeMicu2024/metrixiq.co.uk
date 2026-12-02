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
  for (const endpoint of ["checkout","portal"]){
    const response=await fetch(origin+"/api/billing/"+endpoint,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
    assert.equal(response.status,503,endpoint+" must be disabled in staging");
    assert.match((await response.json()).error,/disabled in isolated staging/);
    console.log("PASS staging "+endpoint+" rejection");
  }
  assert.deepEqual(errors,[],"Browser runtime errors");
} finally { await browser.close(); }
