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
