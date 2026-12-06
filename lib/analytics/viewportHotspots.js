// Group visible postcode reference points into screen-space cells, preserving
// integer event counts. Counts are not inferred from the heat raster.
export function viewportHotspots(points,{width,height,cellSize=42}){
  const cells=new Map();
  let events=0,locations=0;
  for(const p of points){
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isInteger(p.current)||p.current<=0||p.x<0||p.x>width||p.y<0||p.y>height)continue;
    events+=p.current;locations++;
    const key=Math.floor(p.x/cellSize)+":"+Math.floor(p.y/cellSize);
    if(!cells.has(key))cells.set(key,{key,count:0,weightedX:0,weightedY:0,points:[]});
    const g=cells.get(key);
    g.count+=p.current;g.weightedX+=p.x*p.current;g.weightedY+=p.y*p.current;g.points.push(p);
  }
  return {events,locations,groups:[...cells.values()].map(g=>({...g,x:g.weightedX/g.count,y:g.weightedY/g.count})).sort((a,b)=>a.count-b.count)};
}
