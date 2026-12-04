"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import geography from "../../lib/analytics/heatmapGeography.json";
import {HeatGradients,HeatLegend,heatColor,heatLevel,changeLabel,changeTone} from "./heatScale";
import {useMapGestures} from "./mapGestures";

const W=520,H=680;
const project=(lat,lon)=>[26+(lon+9)*40,20+(61-lat)*54];
const outline=geography.rings.map(ring=>ring.map(([lon,lat],i)=>{const [x,y]=project(lat,lon);return (i?"L":"M")+x.toFixed(2)+","+y.toFixed(2)}).join(" ")+"Z").join(" ");
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const MAX_ZOOM=8;
export default function GeographicHeatmap({districts=[],selected:controlled,onSelect,onFilter}){
  const [zoom,setZoom]=useState(1);
  const [focus,setFocus]=useState([W/2,H/2]);
  const [ownSelected,setOwnSelected]=useState("");
  const [hover,setHover]=useState("");
  const selected=controlled??ownSelected;
  const svgRef=useRef(null);
  const [box,setBox]=useState({w:0,h:0});
  useEffect(()=>{
    const el=svgRef.current;
    if(!el||typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(([entry])=>setBox({w:entry.contentRect.width,h:entry.contentRect.height}));
    observer.observe(el);
    return()=>observer.disconnect();
  },[]);
  const data=useMemo(()=>districts.filter(d=>d.current>0),[districts]);
  const points=useMemo(()=>data.flatMap(d=>{
    const c=geography.centroids[d.district];
    return c?[{...d,xy:project(c[0],c[1])}]:[];
  }),[data]);
  const mapped=points.reduce((n,d)=>n+d.current,0);
  const total=data.reduce((n,d)=>n+d.current,0);
  const max=Math.max(1,...data.map(d=>d.current));
  const width=W/zoom,height=H/zoom;
  const x=clamp(focus[0]-width/2,0,W-width),y=clamp(focus[1]-height/2,0,H-height);
  const active=points.find(d=>d.district===selected);
  const tip=points.find(d=>d.district===hover)||active;
  useMapGestures(svgRef,{
    // The map keeps its proportions inside the box, so convert pixels with the fitted scale.
    onPan:(dx,dy,rect)=>{
      const scale=Math.min(rect.width/width,rect.height/height);
      setFocus([clamp(x+width/2-dx/scale,width/2,W-width/2),clamp(y+height/2-dy/scale,height/2,H-height/2)]);
    },
    onZoom:(factor,mx,my,rect,dx=0,dy=0)=>{
      const next=clamp(zoom*factor,1,MAX_ZOOM);
      if(next===zoom&&!dx&&!dy)return;
      const scale=Math.min(rect.width/width,rect.height/height);
      const px=x+width/2+(mx-rect.width/2)/scale,py=y+height/2+(my-rect.height/2)/scale,ratio=zoom/next;
      const cx=x+width/2,cy=y+height/2;
      setFocus([px+(cx-px)*ratio-dx/scale*ratio,py+(cy-py)*ratio-dy/scale*ratio]);
      setZoom(next);
    }
  });
  // Open framed on the districts that have events rather than the whole country.
  const fitKey=points.map(d=>d.district).join(",");
  const fit=useMemo(()=>{
    if(!points.length)return {zoom:1,focus:[W/2,H/2]};
    const xs=points.map(d=>d.xy[0]),ys=points.map(d=>d.xy[1]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const z=clamp(Math.min(W/((maxX-minX)+120),H/((maxY-minY)+160)),1,2.5);
    return {zoom:z,focus:[(minX+maxX)/2,(minY+maxY)/2]};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[fitKey]);
  useEffect(()=>{setZoom(fit.zoom);setFocus(fit.focus);},[fit]);
  // Follow selections from the ranking next to the map.
  useEffect(()=>{
    if(!controlled)return;
    const d=points.find(p=>p.district===controlled);
    if(d){setFocus(d.xy);setZoom(z=>Math.max(3,z));}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[controlled]);
  function reset(){setZoom(1);setFocus([W/2,H/2]);setOwnSelected("");onSelect?.("");}
  function choose(d){setOwnSelected(d.district);onSelect?.(d.district);setFocus(d.xy);}
  // Position the HTML tooltip over the fitted (letterboxed) map.
  const toPct=(px,py)=>{
    if(!box.w||!box.h)return {left:"50%",top:"10%"};
    const scale=Math.min(box.w/width,box.h/height);
    const left=(box.w-width*scale)/2+(px-x)*scale+14,top=(box.h-height*scale)/2+(py-y)*scale-20;
    return {left:clamp(left,8,box.w-190)+"px",top:clamp(top,8,box.h-110)+"px"};
  };
  return <div className="hm-map-wrap">
    <div className="hm-map hm-map-tall">
      <svg ref={svgRef} role="group" aria-label="Interactive postcode district hotspot map" data-map-zoom={zoom} viewBox={x+" "+y+" "+width+" "+height} className="hm-map-svg">
        <HeatGradients prefix="hm-district-glow-"/>
        <rect x="-50" y="-50" width={W+100} height={H+100} fill="#e4eef3"/>
        <path d={outline} fill="#f3f0e8" stroke="#b9c6cc" strokeWidth={1/zoom}/>
        {points.map(d=><circle key={"g"+d.district} cx={d.xy[0]} cy={d.xy[1]} r={(14+Math.sqrt(d.current/max)*34)/Math.sqrt(zoom)} fill={"url(#hm-district-glow-"+heatLevel(d.current,max)+")"} pointerEvents="none"/>)}
        {points.slice().sort((a,b)=>a.current-b.current).map(d=>{
          const radius=(3+Math.sqrt(d.current/max)*7)/Math.sqrt(zoom);
          return <g key={d.district} role="button" tabIndex={0} aria-label={d.district+" geographic hotspot: "+d.current+" events"} onClick={()=>choose(d)} onMouseEnter={()=>setHover(d.district)} onMouseLeave={()=>setHover("")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(d);}}} className="hm-hotspot">
            <title>{d.district}: {d.current} current, {d.previous} previous</title>
            <circle cx={d.xy[0]} cy={d.xy[1]} r={radius} fill={heatColor(d.current,max)} stroke="white" strokeWidth={1.5/zoom}/>
            {selected===d.district&&<circle cx={d.xy[0]} cy={d.xy[1]} r={radius+5/Math.sqrt(zoom)} fill="none" stroke="#0b1f33" strokeWidth={2/zoom}/>}
            {zoom>=5&&<text x={d.xy[0]} y={d.xy[1]-radius-3/zoom} textAnchor="middle" fontSize={11/zoom} fontWeight="700" fill="#334155" stroke="#f3f0e8" strokeWidth={3/zoom} paintOrder="stroke" pointerEvents="none">{d.district}</text>}
          </g>;
        })}
      </svg>
      <div className="hm-map-controls" data-export-exclude="true">
        <button type="button" aria-label="Zoom in on heatmap" disabled={zoom>=MAX_ZOOM} onClick={()=>setZoom(z=>Math.min(MAX_ZOOM,z*1.5))}>+</button>
        <button type="button" aria-label="Zoom out on heatmap" disabled={zoom<=1} onClick={()=>setZoom(z=>Math.max(1,z/1.5))}>−</button>
        <button type="button" aria-label="Reset map" title="Show all of Great Britain" onClick={reset}>⟲</button>
      </div>
      {tip&&<div className="hm-tip" style={toPct(tip.xy[0],tip.xy[1])}>
        <b>{tip.district}</b>
        <div>{tip.current} current · {tip.previous} previous</div>
        <span className={"hm-change "+changeTone(tip.change)}>{changeLabel(tip.change)}</span>
        {active?.district===tip.district&&onFilter&&<button type="button" className="hm-tip-action" data-export-exclude="true" onClick={()=>onFilter(tip.district)}>Show only {tip.district}</button>}
      </div>}
      <HeatLegend title="Events per district" max={max}/>
    </div>
    <div className="hm-map-status">
      <span>{points.length?"Drag to move · pinch or scroll to zoom · tap a hotspot for details":"No geographic points for this selection."}</span>
      <span>{mapped.toLocaleString("en-GB")} of {total.toLocaleString("en-GB")} district events located · {points.length} districts</span>
    </div>
  </div>;
}
