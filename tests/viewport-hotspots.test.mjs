import test from "node:test";
import assert from "node:assert/strict";
import {viewportHotspots} from "../lib/analytics/viewportHotspots.js";
const options={width:640,height:400,cellSize:42};
test("visible area counts preserve every positive concession exactly once",()=>{
 const r=viewportHotspots([{x:10,y:10,current:2},{x:20,y:20,current:3},{x:200,y:200,current:1},{x:-1,y:20,current:99},{x:641,y:20,current:100},{x:0,y:0,current:0}],options);
 assert.equal(r.events,6);assert.equal(r.locations,3);
 assert.deepEqual(r.groups.map(g=>g.count),[1,5]);
 assert.equal(r.groups[1].x,16);
 assert.equal(r.groups.reduce((n,g)=>n+g.count,0),r.events);
});
test("panning and zooming regroup without counting prior period or offscreen points",()=>{
 const p=[{x:40,y:40,current:4,previous:100},{x:300,y:100,current:2},{x:600,y:100,current:1}];
 assert.equal(viewportHotspots(p,options).events,7);
 const moved=p.map(v=>({...v,x:(v.x-200)*2}));
 assert.equal(viewportHotspots(moved,options).events,2);
 assert.equal(viewportHotspots([{x:NaN,y:10,current:5},{x:10,y:10,current:-1}],options).events,0);
});
