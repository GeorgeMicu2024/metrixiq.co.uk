"use client";
import {useEffect,useMemo,useState} from "react";
import {streetTileKeys,loadStreetTiles} from "../../lib/analytics/streetReference";
import {loadPostcodeReferences} from "../../lib/analytics/postcodeReference";
const W=640,H=400;
function bounds(points){
  if(!points.length)return {e:0,n:0,span:1000};
  const east=points.map(p=>p.e),north=points.map(p=>p.n);
  const minE=Math.min(...east),maxE=Math.max(...east),minN=Math.min(...north),maxN=Math.max(...north);
  return {e:(minE+maxE)/2,n:(minN+maxN)/2,span:Math.max(500,(maxE-minE)*1.25,(maxN-minN)*1.25*W/H)};
}
export default function PostcodeLocationMap({units=[]}){
  const requested=JSON.stringify(units.map(p=>p.postcode).sort());
  const [state,setState]=useState({key:"",refs:{},loading:true,error:""});
  const [focus,setFocus]=useState(null),[zoom,setZoom]=useState(null),[retry,setRetry]=useState(0);
  const [selected,setSelected]=useState("");
  const [street,setStreet]=useState({key:"",roads:[],missing:[],loading:false});
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    setFocus(null);setSelected("");setZoom(null);
    setState({key:requested,refs:{},loading:true,error:""});
    const timer=setTimeout(()=>{if(active){active=false;controller.abort();setState({key:requested,refs:{},loading:false,error:"Reference lookup timed out. Retry."});}},12000);
    loadPostcodeReferences(JSON.parse(requested),{signal:controller.signal})
      .then(r=>{if(active)setState({key:requested,refs:r.references,loading:false,error:r.missingDistricts.length?"Some reference districts are unavailable. Unresolved records remain in the table.":""});})
      .catch(()=>{if(active)setState({key:requested,refs:{},loading:false,error:"Reference lookup unavailable."});})
      .finally(()=>clearTimeout(timer));
    return()=>{active=false;clearTimeout(timer);controller.abort();};
  },[requested,retry]);
  const points=useMemo(()=>state.key===requested?units.flatMap(u=>state.refs[u.postcode]?[{...u,...state.refs[u.postcode]}]:[]):[],[units,state,requested]);
  const base=useMemo(()=>bounds(points),[points]);
  const busiest=useMemo(()=>points.filter(p=>p.current>0).slice().sort((a,b)=>b.current-a.current||a.postcode.localeCompare(b.postcode))[0]||null,[points]);
  const maxZoom=Math.max(1,base.span/150);
  const initialZoom=busiest?Math.max(1,Math.min(maxZoom,base.span/1000)):1;
  const effectiveZoom=zoom??initialZoom;
  const center=focus||(zoom===null&&busiest?busiest:base),span=base.span/effectiveZoom,vertical=span*H/W;
  const tileKey=JSON.stringify(points.length?streetTileKeys(center.e,center.n,span):[]);
  useEffect(()=>{
    const keys=JSON.parse(tileKey);
    const controller=new AbortController();let active=true;
    if(!keys.length)return;
    setStreet({key:tileKey,roads:[],missing:[],loading:true});
    const timer=setTimeout(()=>{controller.abort();if(active){active=false;setStreet({key:tileKey,roads:[],missing:keys,loading:false});}},12000);
    loadStreetTiles(keys,{signal:controller.signal}).then(r=>{if(active)setStreet({key:tileKey,...r,loading:false});}).catch(()=>{if(active)setStreet({key:tileKey,roads:[],missing:keys,loading:false});}).finally(()=>clearTimeout(timer));
    return()=>{active=false;clearTimeout(timer);controller.abort();};
  },[tileKey,retry]);
  const roadData=street.key===tileKey?street.roads:[];
  const streetMode=tileKey!=="[]";
  const move=(dx,dy)=>setFocus({e:Math.max(0,Math.min(700000,center.e+dx*span/3)),n:Math.max(0,Math.min(1300000,center.n+dy*vertical/3))});
  const visibleRoads=useMemo(()=>roadData.filter(([, ,coords])=>{let minE=Infinity,maxE=-Infinity,minN=Infinity,maxN=-Infinity;for(const [e,n] of coords){minE=Math.min(minE,e);maxE=Math.max(maxE,e);minN=Math.min(minN,n);maxN=Math.max(maxN,n);}return minE<=center.e+span/2&&maxE>=center.e-span/2&&minN<=center.n+vertical/2&&maxN>=center.n-vertical/2;}),[roadData,center.e,center.n,span,vertical]);
  const px=e=>W/2+(e-center.e)*W/span,py=n=>H/2-(n-center.n)*H/vertical;
  const active=points.find(p=>p.postcode===selected)||(zoom===null?busiest:null);
  const mapped=points.reduce((n,p)=>n+p.current,0),total=units.reduce((n,p)=>n+p.current,0);
  const max=Math.max(1,...points.map(p=>p.current));
  const choose=p=>{setSelected(p.postcode);setFocus(p);setZoom(z=>Math.max(z??initialZoom,Math.min(maxZoom,base.span/1000)));};
  return <section style={{margin:"16px 0"}}>
    <h3>Postcode location map</h3>
    <p style={{fontSize:12}}>Official postcode reference points · British National Grid. Approximate postcode locations, not exact delivery addresses. Select a postcode to focus on nearby named streets; use Reset postcode map for the whole area.</p>
    {state.loading||state.key!==requested?<p role="status">Loading postcode reference coordinates…</p>:<>
      {state.error&&<div role="status"><p>{state.error}</p><button className="btn" onClick={()=>setRetry(n=>n+1)}>Retry coordinates</button></div>}
      <p>{mapped} of {total} current postcode events located · {points.length} reference points</p>
      {points.length>0&&<>
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
          <button className="btn" aria-label="Zoom in postcode map" disabled={effectiveZoom>=maxZoom} onClick={()=>{setFocus(center);setZoom(Math.min(maxZoom,effectiveZoom*2));}}>+</button>
          <button className="btn" aria-label="Zoom out postcode map" disabled={effectiveZoom<=1} onClick={()=>{setFocus(center);setZoom(Math.max(1,effectiveZoom/2));}}>−</button>
          {[["←",-1,0,"west"],["→",1,0,"east"],["↑",0,1,"north"],["↓",0,-1,"south"]].map(([label,dx,dy,name])=><button key={name} className="btn" aria-label={"Pan map "+name} onClick={()=>move(dx,dy)}>{label}</button>)}
          <button className="btn" onClick={()=>{setFocus(null);setZoom(1);setSelected("");}}>Reset postcode map</button>
        </div>
        {streetMode&&<p role="status" style={{fontSize:12}}>{street.key!==tileKey||street.loading?"Loading street reference…":street.missing.length?"Some street tiles unavailable; postcode positions remain approximate.":roadData.length?"Official street basemap · OS Open Roads":"No road geometry in this area."}</p>}
        <svg viewBox={"0 0 "+W+" "+H} role="group" aria-label="Postcode reference location plot" style={{width:"100%",maxHeight:560,display:"block",background:"#f1f5f9",border:"1px solid #cbd5e1",borderRadius:10}}>
          {Array.from({length:9},(_,i)=><path key={i} d={`M${i*80},0V${H} M0,${i*50}H${W}`} stroke="#dbe5ec" strokeWidth="1"/>)}
          {visibleRoads.map(([name,kind,coords],i)=><polyline key={i} points={coords.map(([e,n])=>px(e)+","+py(n)).join(" ")} fill="none" stroke={/motorway|a road/i.test(kind)?"#c49a52":"#aab9c2"} strokeWidth={span<2500?3:1.5} strokeLinecap="round" strokeLinejoin="round"/>)}
          {span<=3000&&(()=>{const labels=[],used=new Set(),cells=new Set();for(const [name,,coords] of visibleRoads){if(!name||used.has(name))continue;const [e,n]=coords[Math.floor(coords.length/2)],x=px(e),y=py(n);const cell=Math.floor(x/95)+":"+Math.floor(y/25);if(x<35||x>W-35||y<12||y>H-15||cells.has(cell))continue;cells.add(cell);used.add(name);labels.push(<text key={name} x={x} y={y} textAnchor="middle" fontSize="10" fill="#334155" stroke="#f8fafc" strokeWidth="3" paintOrder="stroke">{name}</text>);if(labels.length>=65)break;}return labels;})()}
          {points.slice().sort((a,b)=>b.current-a.current).map(p=><g key={p.postcode} role="button" tabIndex={0} aria-label={p.postcode+" postcode reference: "+p.current+" current events"} onClick={()=>choose(p)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(p);}}} style={{cursor:"pointer"}}>
            <title>{p.postcode}: {p.current} current, {p.previous} previous</title>
            <circle cx={px(p.e)} cy={py(p.n)} r={5+Math.sqrt(p.current/max)*12} fill={p.current===0?"#64748b":p.current>1?"#b91c1c":"#ea580c"} opacity=".77" stroke={active?.postcode===p.postcode?"#0f172a":"white"} strokeWidth="2"/>
          </g>)}
          <path d="M24 375H104" stroke="#334155" strokeWidth="2"/><text x="24" y="366" fontSize="11" fill="#334155">{Math.round(span*80/W)} m</text>
        </svg>
        {active&&<p><b>{active.postcode}</b> · {active.current} current / {active.previous} previous · PQI {active.q} · reference {active.release}</p>}
        <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:8}}>{points.map(p=><button className="btn" key={p.postcode} onClick={()=>choose(p)}>{p.postcode} · {p.current}</button>)}</div>
      </>}
      {!points.length&&<p>No supported postcode coordinates. Use the postcode table or district overview.</p>}
    </>}
    <p style={{fontSize:11}}>Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026. <a href="/geo/codepoint/licence.txt" target="_blank" rel="noreferrer">Reference licence</a>. Street background: OS Open Roads; street names are map context, not verified concession destinations.</p>
  </section>;
}
