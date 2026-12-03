import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {postcodeDistrict} from "../lib/analytics/deliveryHeatmap.js";

const geography=JSON.parse(await readFile(new URL("../lib/analytics/heatmapGeography.json",import.meta.url),"utf8"));
test("bundled historical GB district reference data has valid coordinates and no full postcodes",()=>{
  const entries=Object.entries(geography.centroids);
  assert.equal(entries.length,2754);
  assert.match(geography.provenance.districts,/CC0-1\.0/);
  for(const [code,point] of entries){
    assert.equal(postcodeDistrict(code),code);
    assert.doesNotMatch(code,/^(BT|GY|JE|IM)/);
    assert.equal(point.length,2);
    assert.ok(point.every(Number.isFinite));
    assert.ok(point[0]>=49&&point[0]<=61&&point[1]>=-9&&point[1]<=2.5,code);
  }
  for(const code of ["YO21","LS12","DN1","TS10","EH1","CF10"])assert.ok(geography.centroids[code],code);
  assert.equal(geography.centroids.ZZ99,undefined);
});
test("outline is derived from the Natural Earth public domain source",()=>{
  assert.match(geography.provenance.outline,/Natural Earth.*public domain/);
  assert.ok(geography.rings.length>=2);
  for(const ring of geography.rings){
    assert.ok(ring.length>3);
    assert.deepEqual(ring[0],ring.at(-1));
    for(const [lon,lat] of ring)assert.ok(Number.isFinite(lon)&&Number.isFinite(lat)&&lon>=-9&&lon<=2.5&&lat>=49&&lat<=61);
  }
});
