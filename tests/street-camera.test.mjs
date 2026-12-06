import test from "node:test";
import assert from "node:assert/strict";
import {moveStreetCamera,streetCameraTransform} from "../lib/analytics/streetCamera.js";
const config={width:640,height:600,baseSpan:4000,maxZoom:4000/150};
const start={e:426000,n:432000,zoom:1};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" != "+b);
test("pinching preserves the world coordinate under the fingers",()=>{
 const x=180,y=240;
 const next=moveStreetCamera(start,{...config,factor:2,x,y});
 assert.equal(next.zoom,2);
 const t=streetCameraTransform(start,next,config);
 near(t.x+t.k*x,x);near(t.y+t.k*y,y);
});
test("drag and moving pinch midpoint preserve translation",()=>{
 const next=moveStreetCamera(start,{...config,factor:2,x:180,y:240,dx:35,dy:-20});
 const t=streetCameraTransform(start,next,config);
 near(t.x+t.k*180,215);near(t.y+t.k*240,220);
 const pan=moveStreetCamera(start,{...config,dx:45,dy:-32});
 const pt=streetCameraTransform(start,pan,config);
 near(pt.k,1);near(pt.x,45);near(pt.y,-32);
});
test("successive gesture frames accumulate without depending on React state",()=>{
 let camera=start;
 for(let i=0;i<10;i++)camera=moveStreetCamera(camera,{...config,dx:5,dy:2});
 const t=streetCameraTransform(start,camera,config);
 near(t.x,50);near(t.y,20);
 const zoomed=moveStreetCamera(camera,{...config,factor:100,x:320,y:300});
 assert.equal(zoomed.zoom,config.maxZoom);
 const out=moveStreetCamera(zoomed,{...config,factor:.001,x:320,y:300});
 assert.equal(out.zoom,1);
 near(out.e,camera.e);near(out.n,camera.n);
});

test("regional zoom-out permits multiple steps below the initial fit without losing the center",()=>{
 const options={...config,minZoom:.004};
 let camera=start;
 for(let i=0;i<4;i++)camera=moveStreetCamera(camera,{...options,factor:.5,x:320,y:300});
 assert.equal(camera.zoom,.0625);
 near(camera.e,start.e);near(camera.n,start.n);
 const out=moveStreetCamera(camera,{...options,factor:.0001,x:320,y:300});
 assert.equal(out.zoom,.004);
 near(out.e,start.e);near(out.n,start.n);
});
