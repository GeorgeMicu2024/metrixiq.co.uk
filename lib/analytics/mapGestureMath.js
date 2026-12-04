// Relative gesture geometry. Both inputs contain the same active pointer IDs.
export function gestureSample(points){
  const p=[...points.values()].slice(0,2);
  if(!p.length)return null;
  if(p.length===1)return {x:p[0].x,y:p[0].y,distance:0,count:1};
  return {x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,distance:Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y),count:2};
}
export function gestureDelta(before,after){
  if(!before||!after||before.count!==after.count)return null;
  return {dx:after.x-before.x,dy:after.y-before.y,factor:before.count===2&&before.distance>=4&&after.distance>=4?after.distance/before.distance:1,x:before.x,y:before.y};
}
