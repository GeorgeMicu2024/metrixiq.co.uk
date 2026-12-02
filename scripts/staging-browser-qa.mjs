import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
    const dialog=page.getByRole("dialog");
    // The real auth UI is now a lazy modal, not the retired inline login card.
    assert.equal(await dialog.count(),0,"No offscreen auth form before opening");
    if(viewport.width<=760){
      const hero=await page.locator(".mk-hero").evaluate(el=>({
        background:getComputedStyle(el).backgroundColor,
        image:getComputedStyle(el).backgroundImage,
        decoration:getComputedStyle(el.querySelector(".mk-hero-bg")).display,
      }));
      assert.equal(hero.background,"rgb(7, 23, 37)","Mobile hero must use a solid background");
      assert.equal(hero.image,"none","Mobile hero must not paint a CSS background image");
      assert.equal(hero.decoration,"none","Mobile decorative background must remain hidden");
    }
    const deferredSections=await page.locator(".mk-home-pricing,.mk-product-showcase,.mk-flow,.mk-solution-links,.mk-faq,.mk-closing,.mk-public-footer").evaluateAll(sections=>sections.map(el=>({name:el.className,visibility:getComputedStyle(el).contentVisibility,size:getComputedStyle(el).containIntrinsicSize})));
    assert.equal(deferredSections.length,7);
    for(const section of deferredSections){
      assert.equal(section.visibility,"auto",section.name+" must defer offscreen rendering");
      assert.match(section.size,/720px/);
    }
    await page.locator(".mk-header .mk-get").click();
    await dialog.waitFor();
    const modalBox=await dialog.boundingBox();
    assert.ok(modalBox && modalBox.x>=0 && modalBox.y>=0 && modalBox.x+modalBox.width<=viewport.width+1 && modalBox.y+modalBox.height<=viewport.height+1,"Auth modal outside viewport");
    assert.equal(await page.evaluate(()=>document.body.style.overflow),"hidden");
    const email=dialog.getByLabel("Email",{exact:true});
    const password=dialog.locator('input[autocomplete="new-password"]');
    await email.focus();
    assert.equal(await email.evaluate(el=>getComputedStyle(el).borderTopColor),"rgb(75, 158, 255)");
    assert.ok(await email.evaluate(el=>el.getBoundingClientRect().height)>=40);
    await password.fill("synthetic-test-password");
    await dialog.getByRole("button",{name:"Show password"}).click();
    assert.equal(await password.getAttribute("type"),"text");
    await dialog.getByRole("button",{name:"Hide password"}).click();
    assert.equal(await password.getAttribute("type"),"password");
    await dialog.getByRole("button",{name:"Start Free Trial"}).click();
    await dialog.getByText("Enter a valid email address.",{exact:true}).waitFor();
    assert.ok(await dialog.locator(".mk-auth-status.error").isVisible());
    await dialog.getByRole("button",{name:"Sign in",exact:true}).click();
    await dialog.getByRole("button",{name:"Forgot password?"}).waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"detached"});
    assert.notEqual(await page.evaluate(()=>document.body.style.overflow),"hidden");
    await page.locator(".mk-header .mk-get").click();
    await dialog.getByRole("button",{name:"Continue with Google"}).click();
    await dialog.getByText(message,{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/");
    assert.ok(await dialog.getByRole("button",{name:"Start Free Trial"}).isEnabled());
    await page.goto(origin+"/login",{waitUntil:"networkidle"});
    await page.getByRole("button",{name:"Continue with Google"}).click();
    await page.getByText(message,{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/login");
    assert.deepEqual(oauthRequests,[]);
    console.log("PASS "+viewport.width+"px: deferred sections, lazy auth modal, form validation, focus, password visibility, escape and unconfigured Google OAuth");
    await context.close();
  }
  // Compare source styles on the same real, hydrated homepage DOM. The reference
  // is the previous browser-validated commit, not a snapshot of the candidate.
  const baselineCss=execFileSync("git",["show","531d9c89105936521c55fecce2477fe6c5793123:app/marketing-base.css"],{encoding:"utf8"});
  const candidateCss=readFileSync("app/marketing-base.css","utf8");
  const sharedCss=readFileSync("app/shared-base.css","utf8");
  for(const width of [360,390,700,720,721,760,761,800,1000,1001,1100,1101,1180,1181,1400,1401,1440]){
    const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1});
    await context.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
    const page=await context.newPage();
    await page.goto(origin+"/",{waitUntil:"networkidle"});
    const compare=async state=>{
      const result=await page.evaluate(async ({baselineCss,candidateCss,sharedCss})=>{
        const sheets=Array.from(document.styleSheets).map(sheet=>({sheet,disabled:sheet.disabled}));
        const style=document.createElement("style");
        const properties=("display visibility position z-index box-sizing width height min-width min-height max-width max-height top right bottom left margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-color border-right-color border-bottom-color border-left-color border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius color background-color background-image background-position background-size font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration-line text-transform white-space overflow-x overflow-y opacity transform filter box-shadow text-shadow object-fit object-position grid-template-columns grid-template-rows grid-column grid-row align-items align-self justify-content justify-self flex-direction flex-wrap flex-grow flex-shrink flex-basis column-gap row-gap content-visibility contain-intrinsic-size pointer-events cursor content").split(" ");
        const elements=Array.from(document.body.querySelectorAll("*")).filter(el=>!["SCRIPT","STYLE","LINK","NOSCRIPT"].includes(el.tagName));
        const snapshot=async css=>{
          style.textContent=sharedCss+"\n"+css+"\n*,*::before,*::after{transition:none!important;animation:none!important}";
          await document.fonts.ready;
          // Record the real containment settings before normalizing lazy layout.
          // Offscreen content-visibility:auto can otherwise return either
          // unresolved or resolved grid tracks depending on prior paint history.
          const containment=elements.map(el=>["","::before","::after"].map(pseudo=>{
            const computed=getComputedStyle(el,pseudo||null);
            return [computed.contentVisibility,computed.containIntrinsicSize];
          }));
          style.textContent+="\n*,*::before,*::after{content-visibility:visible!important}";
          // Force layout for every target, including offscreen grid children.
          // A root-only layout flush is insufficient for previously skipped subtrees.
          for(const el of elements)el.getBoundingClientRect();
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          for(const el of elements)el.getBoundingClientRect();
          return elements.map((el,i)=>["", "::before","::after"].map((pseudo,p)=>{
            const computed=getComputedStyle(el,pseudo||null);
            if(pseudo&&["none","normal"].includes(computed.content))return [computed.content];
            return properties.map(prop=>prop==="content-visibility"?containment[i][p][0]:prop==="contain-intrinsic-size"?containment[i][p][1]:computed.getPropertyValue(prop));
          }));
        };
        try{
          for(const entry of sheets)entry.sheet.disabled=true;
          document.head.append(style);
          // First verify that repeated snapshots of the reference are identical.
          const referenceFirst=await snapshot(baselineCss);
          const baseline=await snapshot(baselineCss);
          if(JSON.stringify(referenceFirst)!==JSON.stringify(baseline)){
            throw new Error("CSS reference snapshot is not deterministic");
          }
          const candidate=await snapshot(candidateCss);
          const differences=[];let total=0;
          for(let i=0;i<elements.length;i++)for(let p=0;p<3;p++){
            const a=baseline[i][p],b=candidate[i][p];
            if(a.length!==b.length){total++;if(differences.length<12)differences.push({element:elements[i].getAttribute("class")||elements[i].tagName,pseudo:p,property:"pseudo presence"});continue;}
            for(let j=0;j<a.length;j++)if(a[j]!==b[j]){
              total++;if(differences.length<12)differences.push({element:elements[i].getAttribute("class")||elements[i].tagName,pseudo:p,property:a.length===1?"content":properties[j],baseline:a[j],candidate:b[j]});
            }
          }
          return {total,differences,elements:elements.length};
        }finally{style.remove();for(const entry of sheets)entry.sheet.disabled=entry.disabled;}
      },{baselineCss,candidateCss,sharedCss});
      assert.ok(result.elements>50,"Expected a complete homepage DOM");
      assert.equal(result.total,0,"CSS equivalence at "+width+"px ("+state+"): "+JSON.stringify(result.differences));
    };
    await compare("homepage");
    const annual=page.getByRole("button",{name:"Annual",exact:true});
    const monthly=page.getByRole("button",{name:"Monthly",exact:true});
    const pricing=page.locator(".mk-home-plan-grid");
    const before=await pricing.locator(".mk-home-plan-price strong").allTextContents();
    assert.ok(before.length>1,"Expected multiple plans");
    await annual.click();
    await page.waitForFunction(()=>document.querySelector(".mk-home-cycle button.active")?.textContent==="Annual");
    const yearly=await pricing.locator(".mk-home-plan-price strong").allTextContents();
    assert.notDeepEqual(yearly,before,"Annual pricing must differ");
    assert.equal(await pricing.locator(".mk-home-plan-price span").filter({hasText:"/year"}).count(),before.length-1);
    const faq=page.locator(".mk-faq-grid details").first();
    await faq.locator("summary").click();
    assert.equal(await faq.getAttribute("open"),"");
    await compare("annual pricing and expanded FAQ");
    await faq.locator("summary").click();
    assert.equal(await faq.getAttribute("open"),null);
    await monthly.click();
    await page.waitForFunction(()=>document.querySelector(".mk-home-cycle button.active")?.textContent==="Monthly");
    assert.deepEqual(await pricing.locator(".mk-home-plan-price strong").allTextContents(),before);
    await page.locator(".mk-header .mk-get").click();
    await page.getByRole("dialog").waitFor();
    await compare("authentication modal");
    console.log("PASS CSS equivalence at "+width+"px: homepage and authentication modal");
    await context.close();
  }
  for (const endpoint of ["checkout","portal","webhook"]){
    const response=await fetch(origin+"/api/billing/"+endpoint,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
    assert.equal(response.status,503,endpoint+" must be disabled in staging");
    assert.match((await response.json()).error,/disabled in isolated staging/);
    console.log("PASS staging "+endpoint+" rejection");
  }
  assert.deepEqual(errors,[],"Browser runtime errors");
} finally { await browser.close(); }
