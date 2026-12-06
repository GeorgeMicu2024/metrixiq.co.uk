import assert from "node:assert/strict";
import { chromium } from "playwright";
import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const origins={baseline:"http://127.0.0.1:3001",candidate:"http://127.0.0.1:3000"};
// The historic build requests the same approved photograph directly, while the
// current build serves it through Next Image. Permit exactly that original asset
// so the baseline cannot appear faster simply because its image was blocked.
const heroOriginal="https://assets.aboutamazon.com/49/85/bc84c02248f388b84841f22255f5/unp-amazon-41776-dst1-stoke-on-trent-34.JPG";
const browser=await chromium.launch({headless:true});
const samples={baseline:[],candidate:[]};
try{
  for(let trial=0;trial<5;trial++){
    for(const label of (trial%2===0?["baseline","candidate"]:["candidate","baseline"])){
      const origin=origins[label];
      const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:"block"});
      try{
        await context.route("**/*",route=>{
          const request=route.request();
          const url=request.url();
          return url.startsWith(origin+"/") || (request.resourceType()==="image" && url===heroOriginal)
            ? route.continue() : route.abort();
        });
        const page=await context.newPage();
        const cdp=await context.newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
        await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:100,downloadThroughput:200000,uploadThroughput:75000});
        await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
        const responses=new Map();
        page.on("response",response=>{
          if(response.request().resourceType()==="stylesheet"&&response.ok())responses.set(response.url(),response);
        });
        await page.addInitScript(()=>{
          window.__qaLcp=0;
          new PerformanceObserver(list=>{
            for(const e of list.getEntries()){
              window.__qaLcp=e.startTime;
              const el=e.element;
              window.__qaLcpDetail={tag:el?.tagName||null,className:typeof el?.className==="string"?el.className.slice(0,200):null,resource:e.url||null,size:e.size,renderTime:e.renderTime,loadTime:e.loadTime};
            }
          }).observe({type:"largest-contentful-paint",buffered:true});
        });
        await page.goto(origin+"/",{waitUntil:"networkidle",timeout:60000});
        await page.locator(".mk-hero h1").waitFor();
        // A missing photograph invalidates the comparison rather than improving LCP.
        await page.waitForFunction(()=>{
          const img=document.querySelector(".mk-hero img.mk-hero-photo");
          return Boolean(img?.complete && img.naturalWidth>0);
        },null,{timeout:60000});
        await page.waitForFunction(()=>window.__qaLcp>0,{timeout:15000});
        await page.waitForTimeout(1200);
        const lcp=await page.evaluate(()=>window.__qaLcp);
        const lcpDetail=await page.evaluate(()=>{
          const detail=window.__qaLcpDetail||{};
          const entry=detail.resource?performance.getEntriesByName(detail.resource,"resource").at(-1):null;
          const navigation=performance.getEntriesByType("navigation")[0];
          return {...detail,resourceTiming:entry?{startTime:entry.startTime,responseStart:entry.responseStart,responseEnd:entry.responseEnd,transferSize:entry.transferSize,decodedBodySize:entry.decodedBodySize}:null,documentTTFB:navigation?.responseStart??null,images:[...document.querySelectorAll(".mk-hero img")].map(img=>({source:img.currentSrc||img.src,complete:img.complete,naturalWidth:img.naturalWidth,loading:img.loading}))};
        });
        const resources=await page.evaluate(()=>performance.getEntriesByType("resource").filter(e=>e.initiatorType==="link"||e.name.includes(".css")).map(e=>({url:e.name,encoded:e.encodedBodySize,decoded:e.decodedBodySize,transfer:e.transferSize})));
        let cssDecoded=0,cssGzipEstimate=0,cssEncoded=0,cssTransfer=0;
        for(const [url,response] of responses){
          const body=await response.body();
          cssDecoded+=body.length;cssGzipEstimate+=gzipSync(body).length;
          const timing=resources.find(x=>x.url===url);
          cssEncoded+=timing?.encoded||0;cssTransfer+=timing?.transfer||0;
        }
        assert.ok(responses.size>0&&cssDecoded>0&&Number.isFinite(lcp)&&lcp>0,"Required CSS/LCP measurement missing");
        const result={trial:trial+1,lcpMs:Math.round(lcp),cssFiles:responses.size,cssDecoded,cssGzipEstimate,cssEncoded,cssTransfer,lcpDetail};
        samples[label].push(result);
        console.log(label+" "+JSON.stringify(result));
      }finally{await context.close();}
    }
  }
  const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
  const summary=Object.fromEntries(Object.entries(samples).map(([label,rows])=>[label,Object.fromEntries(["lcpMs","cssFiles","cssDecoded","cssGzipEstimate","cssEncoded","cssTransfer"].map(metric=>[metric,median(rows.map(row=>row[metric]))]))]));
  const report={method:"Five interleaved cold mobile runs per build, 4x CPU, 100ms latency, 200000 bytes/s down; all external resources except the exact approved hero photograph blocked; a decoded hero is required in both builds. Local lab LCP, not real-user field data. gzip estimate is not transfer size.",samples,summary};
  writeFileSync("qa-artifacts/release-performance.json",JSON.stringify(report,null,2));
  console.log(JSON.stringify(summary,null,2));
  // A PR-base comparison diagnoses regressions relative to the current app.
  // The original pinned-v2 budget remains a separate mandatory test.
  if(process.env.METRIXIQ_QA_CURRENT_BASE==="1"){
    const previous=summary.baseline,current=summary.candidate;
    for(const metric of ["cssDecoded","cssEncoded","cssTransfer"]){
      assert.ok(current[metric]<=previous[metric]*1.05,"Current-base "+metric+" regression outside 5% tolerance");
    }
    assert.ok(current.lcpMs<=1500 && current.lcpMs<=previous.lcpMs*1.05,
      "Current-base mobile LCP regression outside 5% laboratory noise tolerance");
    console.log("PASS current PR base performance comparison");
  }else{
  // Enforce delivered performance independently from the existing source budget.
  // Targets retain a substantial improvement over the pinned production build.
  const previous=summary.baseline, current=summary.candidate;
  assert.ok(current.cssDecoded<=70000 && current.cssDecoded<=previous.cssDecoded*.80,
    "Release decoded CSS budget exceeded");
  assert.ok(current.cssEncoded<=15000 && current.cssEncoded<=previous.cssEncoded*.85,
    "Release encoded CSS budget exceeded");
  assert.ok(current.cssTransfer<=16000 && current.cssTransfer<=previous.cssTransfer*.85,
    "Release CSS network transfer budget exceeded");
  assert.ok(current.lcpMs<=1500 && current.lcpMs<=previous.lcpMs*1.05,
    "Release mobile LCP regression outside 5% laboratory noise tolerance");
  console.log("PASS measured CSS transfer and mobile LCP regression budgets");
  }
}finally{await browser.close();}
