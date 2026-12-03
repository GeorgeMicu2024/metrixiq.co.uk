import assert from "node:assert/strict";
import {chromium} from "playwright";
const origin=process.env.METRIXIQ_QA_ORIGIN||"http://127.0.0.1:3000";
const browser=await chromium.launch({headless:true});
try{
 for(const width of [390,1024,1101,1280,1440,1920,2560]){
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  await page.goto(origin+"/",{waitUntil:"networkidle"});
  await page.locator(".mk-home-plan-grid").scrollIntoViewIfNeeded();
  const m=await page.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const font=s=>parseFloat(getComputedStyle(document.querySelector(s)).fontSize);
    const bounds=s=>Array.from(document.querySelectorAll(s)).map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,scroll:el.scrollWidth,client:el.clientWidth}});
    return {width:innerWidth,scroll:document.documentElement.scrollWidth,heading:font(".mk-hero h1"),body:font(".mk-hero-copy>p"),feature:font(".mk-home-plan-grid li"),grid:box(".mk-home-plan-grid").width,hero:bounds(".mk-hero-copy,.mk-hero-product-preview"),cards:bounds(".mk-home-plan-grid article"),header:bounds(".mk-header>div")};
  });
  assert.ok(m.scroll<=width+2,"Horizontal overflow "+width);
  for(const b of [...m.cards,...m.header,...m.hero])assert.ok(b.left>=-1&&b.right<=width+1,"Clipped layout "+width+" "+JSON.stringify(b));
  if(width>=1101){
    assert.ok(m.heading>=46&&m.body>=16&&m.feature>=14,"Desktop type too small "+width);
    assert.ok(m.grid>=Math.min(width*.90,1599),"Pricing grid too narrow "+width);
    for(const b of m.cards)assert.ok(b.scroll<=b.client+2,"Card internal overflow "+width);
  }
  await page.screenshot({path:"qa-artifacts/homepage-scaled-"+width+".png",fullPage:true});
  console.log("PASS homepage responsive sizing",width,JSON.stringify({heading:m.heading,body:m.body,feature:m.feature,grid:m.grid}));
  await page.close();
 }
}finally{await browser.close();}
