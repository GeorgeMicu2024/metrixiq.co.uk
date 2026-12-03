import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {parseCodePointLine,buildReference} from "../scripts/build-codepoint-reference.mjs";
import {loadPostcodeReferences,referencePoint} from "../lib/analytics/postcodeReference.js";
test("parses official format and rejects low precision, invalid coordinates and malformed rows",()=>{
  assert.deepEqual(parseCodePointLine('"SO16 0AS",10,437292,115542,"E92000001"'),{unit:"SO16 0AS",district:"SO16",value:[437292,115542,10]});
  for(const line of ['"SO16 0AS",60,437292,115542,"E92000001"','"SO16 0AS",90,0,0,"E92000001"','"INVALID",10,12345,12345,"E92000001"'])assert.equal(parseCodePointLine(line),null);
  assert.equal(referencePoint([437292,115542,50]),null);
});
test("builds deterministic district shards and omits contradictory duplicates",async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),"miq-geo-"));
  try{
    const input=path.join(dir,"input"),output=path.join(dir,"output");await mkdir(input);
    await writeFile(path.join(input,"ls.csv"),['"LS12 1AB",10,430000,430000,"E"','"LS12 1AB",10,430001,430000,"E"','"LS12 2CD",30,430100,430100,"E"','"LS12 3EF",60,430200,430200,"E"'].join("\n"));
    const m=await buildReference({input,output,release:"2026-11"});
    assert.equal(m.accepted,1);assert.equal(m.conflicts,1);assert.equal(m.rejected,1);
    const shard=JSON.parse(await readFile(path.join(output,"LS12.json"),"utf8"));assert.deepEqual(shard.points,{"LS12 2CD":[430100,430100,30]});
  }finally{await rm(dir,{recursive:true,force:true});}
});
test("only outward districts appear in same-origin requests, never full postcode or shipment IDs",async()=>{
  const urls=[];
  const fetcher=async(url,opts)=>{urls.push(url);assert.equal(opts.redirect,"error");return {ok:true,json:async()=>({district:"LS12",release:"2026-11",crs:"EPSG:27700",points:{"LS12 1AB":[430000,430000,10],"LS12 2CD":[430100,430100,60]}})}};
  const r=await loadPostcodeReferences(["LS12 1AB","ls12 2cd","LS12 1AB"],{fetcher});
  assert.deepEqual(urls,["/geo/codepoint/LS12.json"]);
  assert.deepEqual(r.references,{"LS12 1AB":{e:430000,n:430000,q:10,release:"2026-11"}});
});
test("unavailable reference data fails closed without fabricated coordinates",async()=>{
  const r=await loadPostcodeReferences(["YO21 1AB"],{fetcher:async()=>({ok:false})});
  assert.deepEqual(r,{references:{},missingDistricts:["YO21"]});
});
