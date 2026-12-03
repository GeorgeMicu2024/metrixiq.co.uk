import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import {streetTileKeys,validateStreetTile,loadStreetTiles} from "../lib/analytics/streetReference.js";
test("street tile selection is bounded and only uses public grid indices",()=>{
  assert.deepEqual(streetTileKeys(455000,465000,1000),["45-46"]);
  assert.deepEqual(streetTileKeys(455000,465000,50000),[]);
  assert.deepEqual(streetTileKeys(NaN,465000,1000),[]);
});
test("tile validation rejects out of cell coordinates and unexpected metadata",()=>{
  const road=["Synthetic Street","Local Road",[[450001,460001],[450002,460002]]];
  assert.deepEqual(validateStreetTile({tile:"45-46",crs:"EPSG:27700",roads:[road,["Wrong","Local",[[1,2],[3,4]]]]},"45-46"),[road]);
  assert.throws(()=>validateStreetTile({tile:"wrong",crs:"EPSG:27700",roads:[]},"45-46"));
});
test("loads only same origin public tile and handles unavailable tiles",async()=>{
  const seen=[];
  const result=await loadStreetTiles(["45-46","45-47"],{fetcher:async(url,options)=>{seen.push([url,options]);return url.includes("45-46")?new Response(JSON.stringify({tile:"45-46",crs:"EPSG:27700",roads:[["Synthetic Street","Local Road",[[450001,460001],[450002,460002]]]]})):new Response("",{status:404});}});
  assert.equal(result.roads.length,1);assert.deepEqual(result.missing,["45-47"]);
  assert.deepEqual(seen.map(x=>x[0]),["/geo/streets/45-46.json.gz","/geo/streets/45-47.json.gz"]);
  assert.ok(seen.every(x=>x[1].redirect==="error"&&x[1].referrerPolicy==="no-referrer"));
});

test("decodes actual gzip bytes served without a content-encoding header",async()=>{
  const road=["Synthetic Street","Local Road",[[450001,460001],[450002,460002]]];
  const body=gzipSync(JSON.stringify({tile:"45-46",crs:"EPSG:27700",roads:[road]}));
  const result=await loadStreetTiles(["45-46"],{fetcher:async()=>new Response(body,{headers:{"content-type":"application/gzip"}})});
  assert.deepEqual(result,{roads:[road],missing:[]});
  const corrupt=await loadStreetTiles(["45-46"],{fetcher:async()=>new Response(new Uint8Array([31,139,8,0]))});
  assert.deepEqual(corrupt,{roads:[],missing:["45-46"]});
});
