// Camera math operates on the latest gesture position, independent of React.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function moveStreetCamera(camera,{factor=1,x=0,y=0,dx=0,dy=0,width,height,baseSpan,minZoom=1,maxZoom}){
 if(!(width>0&&height>0&&baseSpan>0&&camera.zoom>0&&Number.isFinite(factor)&&factor>0))return camera;
 const zoom=clamp(camera.zoom*factor,minZoom,maxZoom);
 const span=baseSpan/camera.zoom,vertical=span*height/width;
 const ratio=camera.zoom/zoom;
 const e=camera.e+(x/width-.5)*span*(1-ratio)-dx/width*span*ratio;
 const n=camera.n-(y/height-.5)*vertical*(1-ratio)+dy/height*vertical*ratio;
 return {e:clamp(e,0,700000),n:clamp(n,0,1300000),zoom};
}
// Coordinates are SVG screen units; this exactly maps an already-rendered
// frame into the next camera without rebuilding street paths or heat pixels.
export function streetCameraTransform(from,to,{width,height,baseSpan}){
 const k=to.zoom/from.zoom,span=baseSpan/to.zoom;
 return {k,x:width/2*(1-k)+(from.e-to.e)*width/span,y:height/2*(1-k)-(from.n-to.n)*width/span};
}
