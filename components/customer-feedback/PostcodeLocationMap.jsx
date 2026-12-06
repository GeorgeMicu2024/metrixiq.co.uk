"use client";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {streetTileKeys,loadStreetTiles} from "../../lib/analytics/streetReference";
import {loadPostcodeReferences} from "../../lib/analytics/postcodeReference";
import {formatNumber,changeLabel,changeTone} from "./heatScale";
import {viewportHotspots} from "../../lib/analytics/viewportHotspots";
import {useMapGestures} from "./mapGestures";
import {moveStreetCamera,streetCameraTransform} from "../../lib/analytics/streetCamera";
import {concessionDensity,densityBandwidth} from "../../lib/analytics/concessionDensity";
import ConcessionDensityLayer from "./ConcessionDensityLayer";
const W=640;
const MOBILE_HEIGHT=600,DESKTOP_HEIGHT=400;
// Street tiles are public 10 km squares; keep recent ones so panning does not refetch them.
const tileCache=new Map();
async function cachedStreetTiles(keys,signal){
  const wanted=keys.filter(k=>!tileCache.has(k));
  let missing=[];
  if(wanted.length){
    const result=await loadStreetTiles(wanted,{signal});
    missing=result.missing;
    const byTile=new Map(wanted.filter(k=>!missing.includes(k)).map(k=>[k,[]]));
    for(const road of result.roads){
      const [e,n]=road[2][0];
      const key=Math.floor(e/10000)+"-"+Math.floor(n/10000);
      (byTile.get(key)||byTile.values().next().value)?.push(road);
    }
    for(const [k,roads] of byTile)tileCache.set(k,roads);
    while(tileCache.size>24)tileCache.delete(tileCache.keys().next().value);
  }
  return {roads:keys.flatMap(k=>tileCache.get(k)||[]),missing};
}
function bounds(points,height){
  if(!points.length)return {e:0,n:0,span:1000};
  const east=points.map(p=>p.e),north=points.map(p=>p.n);
  const minE=Math.min(...east),maxE=Math.max(...east),minN=Math.min(...north),maxN=Math.max(...north);
  return {e:(minE+maxE)/2,n:(minN+maxN)/2,span:Math.max(500,(maxE-minE)*1.25,(maxN-minN)*1.25*W/height)};
}
const niceDistance=m=>{const steps=[50,100,200,250,500,1000,2000,2500,5000,10000];return steps.find(s=>s>=m*.8)||Math.round(m);};
export default function PostcodeLocationMap({units=[],selected:controlled,onSelect,filtered=false,totalConcessions}){
  const [H,setHeight]=useState(DESKTOP_HEIGHT);
  useEffect(()=>{
    const media=window.matchMedia("(max-width: 720px)");
    const update=()=>setHeight(media.matches?MOBILE_HEIGHT:DESKTOP_HEIGHT);
    update();media.addEventListener("change",update);
    return()=>media.removeEventListener("change",update);
  },[]);
  const requested=JSON.stringify(units.map(p=>p.postcode).sort());
  const [state,setState]=useState({key:"",refs:{},loading:true,error:""});
  const [focus,setFocus]=useState(null),[zoom,setZoom]=useState(null),[retry,setRetry]=useState(0);
  const [ownSelected,setOwnSelected]=useState("");
  const dismissTip=()=>{setOwnSelected("");onSelect?.("");};
  const [mapMode,setMapMode]=useState("heat");
  const selected=controlled??ownSelected;
  const [street,setStreet]=useState({key:"",roads:[],missing:[],loading:false});
  const svgRef=useRef(null),frameRef=useRef(null);
  const renderedCamera=useRef(null),pendingCamera=useRef(null),committingCamera=useRef(null);
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    pendingCamera.current=null;committingCamera.current=null;
    setFocus(null);setOwnSelected("");setZoom(null);
    setState({key:requested,refs:{},loading:true,error:""});
    const timer=setTimeout(()=>{if(active){active=false;controller.abort();setState({key:requested,refs:{},loading:false,error:"Reference lookup timed out. Retry."});}},12000);
    loadPostcodeReferences(JSON.parse(requested),{signal:controller.signal})
      .then(r=>{if(active)setState({key:requested,refs:r.references,loading:false,error:r.missingDistricts.length?"Some reference districts are unavailable. Unresolved records are excluded from the map count.":""});})
      .catch(()=>{if(active)setState({key:requested,refs:{},loading:false,error:"Reference lookup unavailable."});})
      .finally(()=>clearTimeout(timer));
    return()=>{active=false;clearTimeout(timer);controller.abort();};
  },[requested,retry]);
  const points=useMemo(()=>state.key===requested?units.flatMap(u=>state.refs[u.postcode]?[{...u,...state.refs[u.postcode]}]:[]):[],[units,state,requested]);
  const base=useMemo(()=>bounds(points,H),[points,H]);
  const maxZoom=Math.max(1,base.span/150);
  // Fit bounds is not the minimum zoom. Permit a regional overview up to 1,000 km,
  // or four times the original bounds for exceptionally broad datasets.
  const minZoom=Math.min(.25,base.span/1000000);
  const busiest=useMemo(()=>points.filter(p=>p.current>0).reduce((best,p)=>!best||p.current>best.current?p:best,null),[points]);
  const initialZoom=busiest&&base.span>20000?Math.min(maxZoom,base.span/5000):1;
  const effectiveZoom=zoom??initialZoom;
  const center=focus||(zoom===null&&initialZoom>1?busiest:base),span=base.span/effectiveZoom,vertical=span*H/W;
  const tileKey=JSON.stringify(points.length?streetTileKeys(center.e,center.n,span,W/H):[]);
  useEffect(()=>{
    const keys=JSON.parse(tileKey);
    const controller=new AbortController();let active=true;
    if(!keys.length)return;
    // Keep the previous roads on screen while neighbouring tiles load.
    setStreet(s=>({...s,key:tileKey,missing:[],loading:true}));
    const timer=setTimeout(()=>{controller.abort();if(active){active=false;setStreet(s=>({...s,key:tileKey,missing:keys,loading:false}));}},12000);
    cachedStreetTiles(keys,controller.signal).then(r=>{if(active)setStreet({key:tileKey,...r,loading:false});}).catch(()=>{if(active)setStreet(s=>({...s,key:tileKey,missing:keys,loading:false}));}).finally(()=>clearTimeout(timer));
    return()=>{active=false;clearTimeout(timer);controller.abort();};
  },[tileKey,retry]);
  const roadData=tileKey==="[]"?[]:street.roads;
  const streetMode=tileKey!=="[]";
  const clampCenter=(e,n)=>({e:Math.max(0,Math.min(700000,e)),n:Math.max(0,Math.min(1300000,n))});
  // Preview the entire existing scene with one transform. Expensive roads,
  // labels, density and hotspot reconciliation run once after the gesture.
  const applyPreview=next=>{
    const frame=frameRef.current,from=renderedCamera.current;
    if(!frame||!from)return;
    const t=streetCameraTransform(from,next,{width:W,height:H,baseSpan:base.span});
    frame.setAttribute("transform","translate("+t.x+" "+t.y+") scale("+t.k+")");
    if(svgRef.current)svgRef.current.dataset.cameraMoving="true";
  };
  useLayoutEffect(()=>{
    renderedCamera.current={e:center.e,n:center.n,zoom:effectiveZoom};
    if(committingCamera.current&&center.e===committingCamera.current.e&&center.n===committingCamera.current.n&&effectiveZoom===committingCamera.current.zoom)committingCamera.current=null;
    const preview=pendingCamera.current||committingCamera.current;
    if(preview)applyPreview(preview);
    else{
      frameRef.current?.removeAttribute("transform");
      if(svgRef.current)delete svgRef.current.dataset.cameraMoving;
    }
  });
  const previewMove=(factor,x,y,rect,dx=0,dy=0)=>{
    const camera=pendingCamera.current||committingCamera.current||renderedCamera.current;
    if(!camera||!rect.width||!rect.height)return;
    const next=moveStreetCamera(camera,{factor,x:x/rect.width*W,y:y/rect.height*H,dx:dx/rect.width*W,dy:dy/rect.height*H,width:W,height:H,baseSpan:base.span,minZoom,maxZoom});
    if(next.e===camera.e&&next.n===camera.n&&next.zoom===camera.zoom)return;
    if(!pendingCamera.current)dismissTip();
    pendingCamera.current=next;
    applyPreview(next);
  };
  const commitPreview=()=>{
    const next=pendingCamera.current;
    if(!next)return;
    pendingCamera.current=null;committingCamera.current=next;
    setFocus({e:next.e,n:next.n});setZoom(next.zoom);
  };
  useMapGestures(svgRef,{
    onPan:(dx,dy,rect)=>previewMove(1,rect.width/2,rect.height/2,rect,dx,dy),
    onZoom:previewMove,
    onEnd:commitPreview
  },points.length>0);
  const indexedRoads=useMemo(()=>roadData.map(road=>{
    let minE=Infinity,maxE=-Infinity,minN=Infinity,maxN=-Infinity;
    for(const [e,n] of road[2]){minE=Math.min(minE,e);maxE=Math.max(maxE,e);minN=Math.min(minN,n);maxN=Math.max(maxN,n);}
    return {road,minE,maxE,minN,maxN};
  }),[roadData]);
  // Retain a small margin of already loaded streets for drag previews.
  const visibleRoads=useMemo(()=>indexedRoads.filter(r=>r.minE<=center.e+span*.7&&r.maxE>=center.e-span*.7&&r.minN<=center.n+vertical*.7&&r.maxN>=center.n-vertical*.7).map(r=>r.road),[indexedRoads,center.e,center.n,span,vertical]);
  const px=e=>W/2+(e-center.e)*W/span,py=n=>H/2-(n-center.n)*H/vertical;
  const projected=useMemo(()=>points.map(p=>({...p,x:W/2+(p.e-center.e)*W/span,y:H/2-(p.n-center.n)*H/vertical})),[points,center.e,center.n,span,vertical,H]);
  const field=useMemo(()=>concessionDensity(projected.map(p=>({x:p.x,y:p.y,count:p.current})),{width:W,height:H,rows:Math.round(128*H/W),bandwidth:densityBandwidth(span)}),[projected,H,span]);
  const viewport=useMemo(()=>viewportHotspots(projected,{width:W,height:H,cellSize:H===MOBILE_HEIGHT?58:42}),[projected,H]);
  const active=points.find(p=>p.postcode===selected);
  const tip=active&&px(active.e)>=0&&px(active.e)<=W&&py(active.n)>=0&&py(active.n)<=H?active:null;
  const mapped=points.reduce((n,p)=>n+p.current,0),total=units.reduce((n,p)=>n+p.current,0);
  const reset=()=>{pendingCamera.current=null;committingCamera.current=null;setFocus(null);setZoom(1);setOwnSelected("");onSelect?.("");};
  const chooseGroup=g=>{if(g.points.length===1){choose(g.points[0]);return;}dismissTip();setFocus(clampCenter(center.e+(g.x-W/2)*span/W,center.n-(g.y-H/2)*vertical/H));setZoom(Math.min(maxZoom,effectiveZoom*2));};
  const choose=p=>{if(selected===p.postcode){dismissTip();return;}setOwnSelected(p.postcode);onSelect?.(p.postcode);setFocus(p);setZoom(z=>Math.max(z??initialZoom,Math.min(maxZoom,base.span/1000)));};
  // Follow selections made outside the map (for example from the hotspot ranking).
  useEffect(()=>{
    if(!controlled)return;
    const p=points.find(x=>x.postcode===controlled);
    if(p){setFocus(p);setZoom(z=>Math.max(z??initialZoom,Math.min(maxZoom,base.span/1000)));}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[controlled]);
  const metres=niceDistance(span*80/W),barWidth=metres*W/span;
  const major=kind=>/motorway|a road/i.test(kind);
  const streetPaths=useMemo(()=>{const paths={minor:[],major:[]};for(const [,kind,coords] of visibleRoads){const d=coords.map(([e,n],i)=>(i?"L":"M")+(W/2+(e-center.e)*W/span).toFixed(1)+","+(H/2-(n-center.n)*H/vertical).toFixed(1)).join("");paths[major(kind)?"major":"minor"].push(d);}return {minor:paths.minor.join(" "),major:paths.major.join(" ")};},[visibleRoads,center.e,center.n,span,vertical,H]);
  const roadWidth=span<1500?1.6:span<3000?1.2:.8;
  return <div className="hm-map-wrap">
    {state.loading||state.key!==requested?<div className="hm-skeleton hm-skeleton-map" role="status"><span>Loading postcode reference coordinates…</span></div>:<>
      {state.error&&<div className="hm-inline-alert" role="status"><span>{state.error}</span><button className="btn" onClick={()=>setRetry(n=>n+1)}>Retry coordinates</button></div>}
      {points.length>0&&<>
        <div className="hm-area-summary" aria-label="Visible area totals">
          <div><strong data-testid="heatmap-visible-events">{formatNumber(viewport.events)}</strong><span>Concessions in view</span></div>
          <div><strong>{formatNumber(viewport.locations)}</strong><span>Postcode / sector locations</span></div>
          <div><strong>{formatNumber(mapped)}</strong><span>{filtered?"Matched & located":"Located concessions"}</span></div>
        </div>
        <div className="hm-density-toolbar" aria-label="Map display">
          <div className="hm-display-toggle" role="group" aria-label="Concession map mode">
            <button type="button" aria-pressed={mapMode==="heat"} onClick={()=>setMapMode("heat")}>Heatmap</button>
            <button type="button" aria-pressed={mapMode==="hotspots"} onClick={()=>setMapMode("hotspots")}>Hotspots</button>
          </div><small>{mapMode==="heat"?"Colour intensity shows recorded concession concentration (sectors are approximate)":"Numbered clusters show recorded counts"}</small>
        </div>
        <div className="hm-map hm-street-map">
          <svg ref={svgRef} viewBox={"0 0 "+W+" "+H} role="group" aria-label="Postcode reference location plot" data-map-zoom={effectiveZoom} data-map-span={span} className="hm-map-svg" onClick={dismissTip} onKeyDown={event=>{if(event.key==="Escape")dismissTip();}}>
            <rect width={W} height={H} fill="#f3f0e8"/>
            <g ref={frameRef} data-testid="street-camera-frame">
            <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
              <path d={streetPaths.minor} stroke="#e1dbcd" strokeWidth={roadWidth*3+1.4}/>
              <path d={streetPaths.minor} stroke="#fff" strokeWidth={roadWidth*3}/>
              <path d={streetPaths.major} stroke="#f2c06a" strokeWidth={roadWidth*4.5}/>
              <path d={streetPaths.major} stroke="#fde3a7" strokeWidth={roadWidth*2.6}/>
            </g>
            {mapMode==="heat"&&<ConcessionDensityLayer field={field} width={W} height={H}/>}
            {span<=3000&&(()=>{const labels=[],used=new Set(),cells=new Set();for(const [name,,coords] of visibleRoads){if(!name||used.has(name))continue;const [e,n]=coords[Math.floor(coords.length/2)],x=px(e),y=py(n);const cell=Math.floor(x/95)+":"+Math.floor(y/25);if(x<35||x>W-35||y<12||y>H-15||cells.has(cell))continue;cells.add(cell);used.add(name);labels.push(<text key={name} x={x} y={y} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#5f5848" stroke="#f3f0e8" strokeWidth="3" paintOrder="stroke" pointerEvents="none">{name}</text>);if(labels.length>=65)break;}return labels;})()}
            {viewport.groups.map(g=>{
              const p=g.points.length===1?g.points[0]:null;
              const label=p?p.postcode+(p.precision==="sector"?" approximate sector centre: ":" postcode reference: ")+g.count+" current events":g.count+" concessions across "+g.points.length+" postcode locations; zoom in";
              const radius=(H===MOBILE_HEIGHT?17:12)+Math.min(10,Math.sqrt(g.count)*2.5);
              const color=g.count>=5?"#a8192d":g.count>=2?"#e35b36":"#bc7711";
              return <g key={g.key} role="button" tabIndex={0} aria-label={label} data-hotspot-count={g.count} onClick={event=>{event.stopPropagation();chooseGroup(g);}} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();chooseGroup(g);}}} className="hm-hotspot">
                <title>{label}</title><circle cx={g.x} cy={g.y} r={radius} fill={mapMode==="heat"?"#fff":color} fillOpacity={mapMode==="heat"?.82:1} stroke={mapMode==="heat"?color:"#fff"} strokeWidth={mapMode==="heat"?1.8:2.5}/>
                {p&&active?.postcode===p.postcode&&<circle cx={g.x} cy={g.y} r={radius+3} fill="none" stroke="#0b1f33" strokeWidth={2}/>}
                <text x={g.x} y={g.y} textAnchor="middle" dominantBaseline="central" fontSize={H===MOBILE_HEIGHT?17:12} fontWeight="800" fill={mapMode==="heat"?"#25334a":"#fff"} pointerEvents="none">{g.count}</text>
              </g>;
            })}
            </g>
            <g transform="translate(16 26)" pointerEvents="none"><path d={"M0 0H"+barWidth} stroke="#334155" strokeWidth="2"/><path d={"M0 -4V0M"+barWidth+" -4V0"} stroke="#334155" strokeWidth="2"/><text x="0" y="-7" fontSize="10" fontWeight="700" fill="#334155">{metres>=1000?metres/1000+" km":metres+" m"}</text></g>
          </svg>
          <div className="hm-map-controls" data-export-exclude="true">
            <button type="button" aria-label="Zoom in postcode map" disabled={effectiveZoom>=maxZoom} onClick={()=>{dismissTip();pendingCamera.current=null;committingCamera.current=null;setFocus(center);setZoom(Math.min(maxZoom,effectiveZoom*2));}}>+</button>
            <button type="button" aria-label="Zoom out postcode map" disabled={effectiveZoom<=minZoom} onClick={()=>{dismissTip();pendingCamera.current=null;committingCamera.current=null;setFocus(center);setZoom(Math.max(minZoom,effectiveZoom/2));}}>−</button>
            <span className="hm-zoom-label" aria-hidden="true">{effectiveZoom<1?effectiveZoom.toFixed(2):effectiveZoom.toFixed(1)}×</span>
            <button type="button" aria-label="Reset postcode map" title="Fit all hotspots" onClick={reset}>⟲</button>
          </div>
          {tip&&<div className="hm-tip" role="group" aria-label="Hotspot details" style={{pointerEvents:"auto",paddingRight:36,left:"min(max(8px,calc("+(px(tip.e)/W*100)+"% + 14px)),calc(100% - 190px))",top:"min(max(8px,calc("+(py(tip.n)/H*100)+"% - 20px)),calc(100% - 110px))"}}>
            <button type="button" aria-label="Close hotspot details" onClick={dismissTip} style={{position:"absolute",right:4,top:4,width:30,height:30,border:0,borderRadius:6,color:"#fff",background:"transparent",fontSize:22,cursor:"pointer"}}>×</button><b>{tip.postcode}</b>{tip.precision==="sector"&&<div>Approximate sector centre</div>}
            <div>{tip.current} current · {tip.previous} previous</div>
            <span className={"hm-change "+changeTone(tip.change)}>{changeLabel(tip.change)}</span>
          </div>}
          <div className="hm-legend hm-count-legend">{mapMode==="heat"?<><span>Local concession concentration</span><div className="hm-density-ramp" aria-hidden="true"/><div className="hm-density-labels"><span>Low</span><span>High</span></div></>:<><span>Recorded concessions</span><div className="hm-count-key"><span><i style={{background:"#bc7711"}}/>1</span><span><i style={{background:"#e35b36"}}/>2–4</span><span><i style={{background:"#a8192d"}}/>5+</span></div></>}</div>
          <div className="hm-attribution">Contains OS data © Crown copyright 2026</div>
        </div>
        <div className="hm-map-status">
          <span>Pinch or scroll to zoom · tap a numbered hotspot</span>
          <span role="status">{streetMode?(street.key!==tileKey||street.loading?"Loading streets…":street.missing.length?"Some street data unavailable":roadData.length?"OS Open Roads":"No street geometry here"):"Regional overview · zoom in for streets"}</span>
        </div>
        <div className="hm-map-coverage">{formatNumber(mapped)} of {formatNumber(filtered?total:(totalConcessions??total))} concessions located{filtered?" in search results":" in selected period"}. Locations use postcode references or approximate sector centres, not exact properties.</div>
      </>}
      {!points.length&&<div className="hm-empty">No supported postcode coordinates for this selection. Try another period or postcode.</div>}
    </>}
  </div>;
}
