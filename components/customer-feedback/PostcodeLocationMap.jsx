"use client";
import {useEffect,useMemo,useState} from "react";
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
  const [focus,setFocus]=useState(null),[zoom,setZoom]=useState(1),[retry,setRetry]=useState(0);
  const [selected,setSelected]=useState("");
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    setFocus(null);setSelected("");setZoom(1);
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
  const center=focus||base,span=base.span/zoom,vertical=span*H/W;
  const px=e=>W/2+(e-center.e)*W/span,py=n=>H/2-(n-center.n)*H/vertical;
  const active=points.find(p=>p.postcode===selected);
  const mapped=points.reduce((n,p)=>n+p.current,0),total=units.reduce((n,p)=>n+p.current,0);
  const max=Math.max(1,...points.map(p=>p.current));
  const choose=p=>{setSelected(p.postcode);setFocus(p);setZoom(z=>Math.max(z,Math.min(64,base.span/1000)));};
  return <section style={{margin:"16px 0"}}>
    <h3>Postcode location map</h3>
    <p style={{fontSize:12}}>Official postcode reference points · British National Grid. Approximate postcode locations, not exact delivery addresses. Street basemap not yet installed.</p>
    {state.loading||state.key!==requested?<p role="status">Loading postcode reference coordinates…</p>:<>
      {state.error&&<div role="status"><p>{state.error}</p><button className="btn" onClick={()=>setRetry(n=>n+1)}>Retry coordinates</button></div>}
      <p>{mapped} of {total} current postcode events located · {points.length} reference points</p>
      {points.length>0&&<>
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
          <button className="btn" aria-label="Zoom in postcode map" disabled={zoom>=64} onClick={()=>setZoom(z=>Math.min(64,z*2))}>+</button>
          <button className="btn" aria-label="Zoom out postcode map" disabled={zoom<=1} onClick={()=>setZoom(z=>Math.max(1,z/2))}>−</button>
          <button className="btn" onClick={()=>{setFocus(null);setZoom(1);setSelected("");}}>Reset postcode map</button>
        </div>
        <svg viewBox={"0 0 "+W+" "+H} role="group" aria-label="Postcode reference location plot" style={{width:"100%",background:"#f1f5f9",border:"1px solid #cbd5e1",borderRadius:10}}>
          {Array.from({length:9},(_,i)=><path key={i} d={`M${i*80},0V${H} M0,${i*50}H${W}`} stroke="#dbe5ec" strokeWidth="1"/>)}
          {points.slice().sort((a,b)=>b.current-a.current).map(p=><g key={p.postcode} role="button" tabIndex={0} aria-label={p.postcode+" postcode reference: "+p.current+" current events"} onClick={()=>choose(p)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(p);}}} style={{cursor:"pointer"}}>
            <title>{p.postcode}: {p.current} current, {p.previous} previous</title>
            <circle cx={px(p.e)} cy={py(p.n)} r={5+Math.sqrt(p.current/max)*12} fill={p.current===0?"#64748b":p.current>1?"#b91c1c":"#ea580c"} opacity=".77" stroke={selected===p.postcode?"#0f172a":"white"} strokeWidth="2"/>
          </g>)}
          <path d="M24 375H104" stroke="#334155" strokeWidth="2"/><text x="24" y="366" fontSize="11" fill="#334155">{Math.round(span*80/W)} m</text>
        </svg>
        {active&&<p><b>{active.postcode}</b> · {active.current} current / {active.previous} previous · PQI {active.q} · reference {active.release}</p>}
        <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:8}}>{points.map(p=><button className="btn" key={p.postcode} onClick={()=>choose(p)}>{p.postcode} · {p.current}</button>)}</div>
      </>}
      {!points.length&&<p>No supported postcode coordinates. Use the postcode table or district overview.</p>}
    </>}
    <p style={{fontSize:11}}>Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026. <a href="/geo/codepoint/licence.txt" target="_blank" rel="noreferrer">Reference licence</a>.</p>
  </section>;
}
