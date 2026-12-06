import test from "node:test";
import assert from "node:assert/strict";
import {concessionDensity,densityBandwidth,densityPixels} from "../lib/analytics/concessionDensity.js";
const opts={width:640,height:400,columns:128,rows:80,bandwidth:24};
const p=(x,y,count)=>({x,y,count});
test("nearby concessions add their counts into a shared heat peak",()=>{
 const one=concessionDensity([p(320,200,1)],opts);
 const multiple=concessionDensity([p(320,200,2),p(325,200,2)],opts);
 assert.equal(one.peak,1);assert.ok(multiple.peak>3.8);
 assert.equal(multiple.visibleEvents,4);assert.equal(multiple.visibleLocations,2);
 assert.equal(multiple.scale,multiple.peak);
});
test("distant points remain separate, repeated locations increase heat weight",()=>{
 const a=concessionDensity([p(100,100,1),p(500,300,1)],opts);
 const b=concessionDensity([p(100,100,3),p(500,300,1)],opts);
 assert.equal(a.peak,1);assert.equal(b.peak,3);
 assert.equal(b.visibleEvents,4);assert.equal(b.values[40*128+64],0);
});
test("zero or missing current counts do not generate heat, previous counts ignored",()=>{
 const f=concessionDensity([p(0,0,0),p(320,200,-1),{x:320,y:200,previous:9},{x:NaN,y:20,count:1}],opts);
 assert.equal(f.peak,0);assert.equal(f.visibleEvents,0);
 assert.ok(densityPixels(f).every(v=>v===0));
});
test("nearby offscreen locations contribute only near edge; visible event counts stay exact",()=>{
 const f=concessionDensity([p(-5,200,2),p(320,200,1),p(5000,5000,100)],opts);
 assert.equal(f.visibleEvents,1);assert.equal(f.visibleLocations,1);
 assert.ok(f.values[40*128]>1);assert.equal(f.values[40*128+64],1);
 assert.equal(densityPixels(f).length,128*80*4);
 assert.ok(densityBandwidth(500)>densityBandwidth(50000));
 assert.throws(()=>concessionDensity([],{columns:999}));
});

test("absolute density palette distinguishes isolated and dense zones regardless of viewport peak",()=>{
 const f={values:new Float32Array([1,2,5,10]),scale:100};
 const pixels=densityPixels(f);
 assert.deepEqual([...pixels.slice(0,3)],[255,216,90]);
 assert.deepEqual([...pixels.slice(8,11)],[224,49,36]);
 assert.deepEqual([...pixels.slice(12,15)],[155,10,24]);
 assert.deepEqual(densityPixels({...f,scale:3}),pixels);
});
