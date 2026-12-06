"use client";
import {useEffect,useRef,useState} from "react";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {OWNER_RANGES} from "../../lib/analytics/ownerAnalytics";

function sessionId(session){
  try{
    const s=session.access_token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
    return JSON.parse(atob(s)).session_id||null;
  }catch{return null;}
}
const display=n=>n==null?"—":Number(n).toLocaleString("en-GB");

export default function OwnerAnalyticsBriefing({onOpenMonitor}){
  const [data,setData]=useState(null),[range,setRange]=useState("today"),[open,setOpen]=useState(false);
  const dialog=useRef(null);
  useEffect(()=>{
    let alive=true,controller=null,lastSession=null;
    const supabase=getSupabaseBrowserClient();
    const load=async session=>{
      const id=sessionId(session);
      if(!id||id===lastSession||!alive)return;
      lastSession=id;
      controller?.abort();
      controller=new AbortController();
      const signal=controller.signal;
      const marker="metrixiq.ownerBriefing.seen";
      try{
        const response=await fetch("/api/admin/owner-analytics",{headers:{authorization:"Bearer "+session.access_token},cache:"no-store",signal});
        if(!response.ok||!alive||signal.aborted)return;
        const payload=await response.json();
        if(!alive||signal.aborted)return;
        setData(payload);
        let seen=false;
        try{seen=localStorage.getItem(marker)===id;if(!seen)localStorage.setItem(marker,id);}catch{}
        if(!seen)setOpen(true);
      }catch{}
    };
    supabase.auth.getSession().then(({data})=>{if(data.session)void load(data.session);}).catch(()=>{});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"){controller?.abort();lastSession=null;setData(null);setOpen(false);}
      else if(event==="SIGNED_IN"&&session)queueMicrotask(()=>{if(alive)void load(session);});
    });
    return()=>{alive=false;controller?.abort();subscription.unsubscribe();};
  },[]);
  useEffect(()=>{
    const el=dialog.current;
    if(open&&el&&!el.open)el.showModal();
    else if(!open&&el?.open)el.close();
  },[open,data]);
  if(!data)return null;
  const traffic=data.traffic?.ranges?.[range];
  const card=(label,value)=><div style={{border:"1px solid #dce7ee",borderRadius:12,padding:14,background:"#f8fafc"}}><small style={{display:"block",color:"#52677a",fontWeight:600}}>{label}</small><strong style={{display:"block",fontSize:27,color:"#163148",marginTop:4}}>{display(value)}</strong></div>;
  return <>
    <button type="button" className="btn ghost compact" onClick={()=>setOpen(true)} style={{position:"fixed",bottom:"max(78px,calc(env(safe-area-inset-bottom) + 16px))",right:16,zIndex:70,background:"#fff"}}>Owner analytics</button>
    <dialog ref={dialog} onClose={()=>setOpen(false)} aria-labelledby="owner-briefing-title" style={{width:"min(570px,calc(100% - 28px))",maxHeight:"88dvh",overflow:"auto",border:"1px solid #dce7ee",borderRadius:18,padding:20,color:"#163148",background:"#fff",boxShadow:"0 24px 80px #07192e50"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"start",gap:12}}>
        <div><small style={{color:"#087b78",fontWeight:700}}>PRIVATE · PLATFORM OWNER</small><h2 id="owner-briefing-title" style={{margin:"6px 0"}}>Owner Analytics Briefing</h2><p style={{margin:"4px 0 14px",color:"#52677a"}}>Welcome back. Here is your website and registration activity.</p></div>
        <button type="button" autoFocus className="btn ghost compact" aria-label="Close analytics" onClick={()=>setOpen(false)}>×</button>
      </div>
      <label style={{display:"block",marginBottom:14}}>Reporting period <select value={range} onChange={e=>setRange(e.target.value)}>{OWNER_RANGES.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10}}>
        {card("Website visitors (GA4)",traffic?.visitors)}
        {card("Page views",traffic?.pageViews)}
        {card("New registrations",data.registrations?.[range])}
        {card("Active trials · now",data.activeTrials)}
        {card("Registered users · total",data.registeredUsers)}
        {card("Paid Stripe workspaces · now",data.paidWorkspaces)}
      </div>
      {data.traffic?.status!=="ok"&&<p role="status" style={{fontSize:13,color:"#52677a"}}>Website traffic is unavailable until the Google Analytics reporting connection is configured or restored. Missing values are not zero. {data.traffic?.diagnostic && <span>Diagnostic: {data.traffic.diagnostic}</span>}</p>}
      <p style={{fontSize:12,color:"#52677a"}}>GA4 counts consented tracked users and may have reporting delays. Registrations count profiles created in UK calendar periods; GA4 uses its property timezone. Snapshot: {new Date(data.generatedAt).toLocaleString("en-GB",{timeZone:"Europe/London"})} UK time.</p>
      <div style={{display:"flex",justifyContent:"flex-end",gap:8,flexWrap:"wrap"}}><button type="button" className="btn ghost" onClick={()=>setOpen(false)}>Close</button><button type="button" className="btn primary" onClick={()=>{setOpen(false);onOpenMonitor?.();}}>Open platform monitor</button></div>
    </dialog>
  </>;
}
