import test from "node:test";
import assert from "node:assert/strict";
import {gestureSample,gestureDelta} from "../lib/analytics/mapGestureMath.js";
const sample=(...p)=>gestureSample(new Map(p.map(([x,y],i)=>[i,{x,y}])));
test("pinch out and in use the midpoint and distance ratio",()=>{
 const a=sample([20,40],[40,40]),b=sample([10,45],[50,45]);
 assert.deepEqual(gestureDelta(a,b),{dx:0,dy:5,factor:2,x:30,y:40});
 assert.equal(gestureDelta(b,a).factor,.5);
});
test("two-finger translation without scaling pans; one finger still pans",()=>{
 assert.deepEqual(gestureDelta(sample([0,10],[20,10]),sample([10,30],[30,30])),{dx:10,dy:20,factor:1,x:10,y:10});
 assert.deepEqual(gestureDelta(sample([5,7]),sample([8,11])),{dx:3,dy:4,factor:1,x:5,y:7});
});
test("switching pointer count or nearly coincident touches cannot jump zoom",()=>{
 assert.equal(gestureDelta(sample([1,1]),sample([1,1],[5,5])),null);
 assert.equal(gestureDelta(sample([1,1],[2,2]),sample([10,10],[20,20])).factor,1);
 assert.equal(gestureDelta(null,sample([1,1])),null);
});
