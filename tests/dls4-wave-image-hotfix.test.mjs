import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const source=fs.readFileSync(new URL("../components/sites/WavePlanView.jsx",import.meta.url),"utf8");
test("DLS4 logo uses the original embedded asset independently of React refs",()=>{
  assert.match(source,/const DCSL_LOGO_SRC="data:image\/webp;base64,[A-Za-z0-9+/=]+"/);
  assert.ok(source.includes('className="dls4-logo-image" src={DCSL_LOGO_SRC}'));
  assert.ok(source.includes('className="dcsl-mark-image" src={DCSL_LOGO_SRC}'));
  assert.ok(!source.includes('sheetRef.current?.querySelector(".dcsl-mark-image")'));
});
test("DLS4 individual wave export waits for images and downloads a nonempty PNG",()=>{
  const body=source.slice(source.indexOf("const exportDls4Wave="),source.indexOf("const exportPng="));
  assert.ok(body.includes("image=>image.decode()"));
  assert.ok(body.indexOf("image=>image.decode()")<body.indexOf("dataUrl=await toPng"));
  assert.ok(body.includes("pixelRatio:3"));
  assert.ok(body.includes("pixelRatio:2,skipFonts:true"));
  assert.ok(body.includes('data:image/png;base64,'));
  assert.ok(body.includes("link.click()"));
  assert.ok(body.includes("finally{exportSheet.remove()}"));
});

test("DLS4 incomplete allocation cannot pass a one-directional 46 of 50 match",()=>{
  const guard=source.slice(source.indexOf("const dls4MissingRoutes="),source.indexOf(" const editableRoutes="));
  const compare=new Function("site","routeFile","waveFile","plan","routeIdentity","waveRouteKeys","effectiveRouteCompatibility","norm","useMemo",guard+"; return {dls4MissingRoutes,dls4UnexpectedRoutes,routeSetMismatch}");
  const routes=Array.from({length:50},(_,i)=>"CA_A"+(i+1));
  const identity=new Map(routes.map(route=>[route,{}]));
  const check=keys=>compare("DLS4",{}, {},keys.map(route=>({route})),identity,keys,{total:keys.length,ratio:1},s=>s,fn=>fn());
  assert.deepEqual(check(routes.slice(0,46)).dls4MissingRoutes,routes.slice(46));
  assert.equal(check(routes.slice(0,46)).routeSetMismatch,true);
  assert.equal(check(routes).routeSetMismatch,false);
  assert.equal(check([...routes.slice(0,49),"CA_A999"]).routeSetMismatch,true);
  assert.deepEqual(check([...routes.slice(0,49),"CA_A999"]).dls4UnexpectedRoutes,["CA_A999"]);
  assert.ok(source.includes("DLS4 Wave Plan incomplete"));
});

test("DLS4 accepts both parts of a 50-route message across a repeated heading",()=>{
  const helper=source.slice(source.indexOf("function parseDls4PastedRows("),source.indexOf("// DLS4 wave allocation exported"));
  const parse=new Function("dcslDsp","routeOf","timeOf","stageOf","stageLoose","norm",helper+";return parseDls4PastedRows")(
    s=>/^DCSL$/i.test(s),cells=>cells[0],cells=>cells[0],cells=>cells[0],()=>"",s=>s.toUpperCase());
  const header="DSP | Route Code | Service Type | Time | Staging Location | Wave";
  const row=(i)=>"DCSL | CA_A"+i+" | Standard Parcel Away Team 60 | "+(i<=32?"08:30":"08:55")+" AM | STG-A."+i+" |";
  const first=[header,...Array.from({length:46},(_,i)=>row(i+1))].join("\n");
  const second=["*...continued*",header,...Array.from({length:4},(_,i)=>row(i+47))].join("\n");
  assert.equal(parse(first).records.length,46);
  const result=parse(first+"\n"+second);
  assert.equal(result.records.length,50);
  assert.deepEqual(result.invalid,[]);
  assert.deepEqual(result.records.slice(-4).map(r=>r.cells[1]),["CA_A47","CA_A48","CA_A49","CA_A50"]);
});
