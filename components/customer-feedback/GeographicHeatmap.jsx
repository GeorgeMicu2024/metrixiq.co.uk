"use client";
import {useMemo,useState} from "react";
import geography from "../../lib/analytics/heatmapGeography.json";

const W=520,H=680;
const project=(lat,lon)=>[26+(lon+9)*40,20+(61-lat)*54];
const outline=geography.rings.map(ring=>ring.map(([lon,lat],i)=>{const [x,y]=project(lat,lon);return (i?"L":"M")+x.toFixed(2)+","+y.toFixed(2)}).join(" ")+"Z").join(" ");
const color=(n,max)=>n/max>=.75?"#b91c1c":n/max>=.4?"#ef4444":n/max>=.15?"#f59e0b":"#0d9488";
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export default function GeographicHeatmap({districts=[],onSelect}){
  const [zoom,setZoom]=useState(1);
  const [focus,setFocus]=useState([W/2,H/2]);
  const [selected,setSelected]=useState("");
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
  function reset(){setZoom(1);setFocus([W/2,H/2]);setSelected("");}
  function choose(d){setSelected(d.district);setFocus(d.xy);}
  return <section className="panel" style={{padding:16,marginBottom:12,minWidth:0}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}>
      <div><h2>Geographic hotspots</h2><p style={{fontSize:12}}>Great Britain · approximate district reference points</p></div>
      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
        <button className="btn" aria-label="Zoom in on heatmap" disabled={zoom>=4} onClick={()=>setZoom(z=>Math.min(4,z*1.5))}>+</button>
        <button className="btn" aria-label="Zoom out on heatmap" disabled={zoom<=1} onClick={()=>setZoom(z=>Math.max(1,z/1.5))}>−</button>
        <button className="btn" onClick={reset}>Reset map</button>
      </div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:16,alignItems:"start"}}>
      <svg role="group" aria-label="Interactive postcode district hotspot map" viewBox={x+" "+y+" "+width+" "+height} style={{width:"100%",maxHeight:580,background:"#eaf4f7",border:"1px solid #cbd5e1",borderRadius:12,display:"block"}}>
        <path d={outline} fill="#f8fafc" stroke="#93a9b5" strokeWidth={1.2/zoom}/>
        {points.slice().sort((a,b)=>b.current-a.current).map(d=>{
          const radius=(4+Math.sqrt(d.current/max)*12)/Math.sqrt(zoom);
          return <g key={d.district} role="button" tabIndex={0} aria-label={d.district+" geographic hotspot: "+d.current+" events"} onClick={()=>choose(d)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(d);}}} style={{cursor:"pointer"}}>
            <title>{d.district}: {d.current} current, {d.previous} previous</title>
            <circle cx={d.xy[0]} cy={d.xy[1]} r={radius*1.5} fill={color(d.current,max)} opacity=".14"/>
            <circle cx={d.xy[0]} cy={d.xy[1]} r={radius} fill={color(d.current,max)} opacity=".78" stroke={selected===d.district?"#0f172a":"white"} strokeWidth={1.5/zoom}/>
          </g>;
        })}
      </svg>
      <div style={{minWidth:0}}>
        <b>Map coverage</b><p>{mapped.toLocaleString("en-GB")} of {total.toLocaleString("en-GB")} district events located · {points.length} districts</p>
        {total>mapped&&<p style={{fontSize:12}}>{total-mapped} events have no supported reference point and remain in the district table.</p>}
        <div style={{display:"flex",flexWrap:"wrap",gap:6,margin:"12px 0",fontSize:12}}>{[[.1,"Lower"],[.25,"Moderate"],[.5,"Higher"],[1,"Highest"]].map(([v,t])=><span key={t} style={{background:color(v,1),color:v===.25?"#172554":"white",padding:"4px 8px",borderRadius:5}}>{t}</span>)}</div>
        {active?<section style={{background:"#f1f5f9",borderRadius:8,padding:12}}><b>{active.district}</b><p>{active.current} current · {active.previous} previous</p><button className="btn" onClick={()=>onSelect?.(active.district)}>View district</button></section>:<p>Select a hotspot or a district below to inspect its counts.</p>}
        <div style={{display:"flex",flexDirection:"column",gap:6,marginTop:12}}>
          {points.slice(0,8).map(d=><button key={d.district} className="btn" style={{display:"flex",justifyContent:"space-between",gap:8}} onClick={()=>{choose(d);setZoom(z=>Math.max(2,z));}}><b>{d.district}</b><span>{d.current} events</span></button>)}
          {!points.length&&<p>No geographic points for this selection.</p>}
        </div>
        <p style={{fontSize:11,marginTop:12}}>Approximate historical reference coordinates: gibbs/uk-postcodes (CC0, archived 2018); outline: Made with Natural Earth (1:110m, public domain). Not street-level positions or official district boundaries. Northern Ireland is not mapped by this dataset. Counts represent recorded feedback, not failure rates.</p>
      </div>
    </div>
  </section>;
}
