"use client";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchAppPerformance } from "../../lib/data/appPerformance";
const LABELS={workspace_open:"Workspace initialisation",workspace_switch:"Workspace switch",scorecards_ready:"Scorecards data ready",history_ready:"History data ready",navigation_shell:"Navigation shell paint",import_save:"Import persistence + processing",password_signin:"Password sign-in (homepage)"};
const duration=ms=>ms>=1000?(ms/1000).toFixed(2)+" s":Math.round(ms)+" ms";
export function AppPerformanceMonitor(){
  const [data,setData]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let alive=true,inFlight=false;
    const load=async()=>{
      if(inFlight||document.visibilityState!=="visible")return;
      inFlight=true;setBusy(true);
      try{const snapshot=await fetchAppPerformance(getSupabaseBrowserClient());if(alive){setData(snapshot);setError("");}}
      catch(e){if(alive)setError(e?.message||"Unable to load performance metrics.");}
      finally{inFlight=false;if(alive)setBusy(false);}
    };
    load();const timer=window.setInterval(load,60000);
    document.addEventListener("visibilitychange",load);
    return()=>{alive=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",load);};
  },[]);
  const rows=data?.rows||[];
  const samples=rows.reduce((total,row)=>total+Number(row.samples),0);
  const slow=rows.reduce((total,row)=>total+Number(row.slow_samples),0);
  return <section className="panel ap-monitor" aria-label="Application performance">
    <div className="ap-head"><div><span className="page-kicker">PERFORMANCE MONITOR</span><h2>Real user timings</h2><p>Last 7 UTC calendar days · aggregated browser measurements</p></div><small>{busy?"Updating…":"Refresh every 60s"}</small></div>
    {error&&<p role="alert">{error}</p>}
    <div className="ap-summary"><div><small>Timing samples</small><strong>{samples.toLocaleString("en-GB")}</strong></div><div><small>Samples ≥ 3 seconds</small><strong>{samples?((slow/samples)*100).toFixed(1)+"%":"—"}</strong></div></div>
    <div className="ap-rows">{rows.map(row=><article key={[row.metric,row.module,row.device].join(":")}><div><strong>{LABELS[row.metric]||row.metric}</strong><small>{row.module} · {row.device} · {row.samples} samples</small></div><div className="ap-value"><strong>{duration(Number(row.avg_ms))}</strong><small>Average · max {duration(Number(row.max_ms))}</small></div></article>)}
    {!rows.length&&<p>{busy?"Loading timings…":"No measurements yet. Timings appear as authenticated users operate the updated application."}</p>}</div>
    <p className="ap-note">Navigation measures the first shell paint, not all module data. Workspace timings exclude login-page time; homepage password sign-in is measured separately. Import timing covers persistence and processing after parsing. Samples are best-effort, not a complete record or a synthetic speed test.</p>
    <style jsx>{`
      .ap-monitor{padding:18px;margin-bottom:18px}.ap-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}.ap-head h2{margin:6px 0;font-size:21px}.ap-head p,.ap-note{color:#64748b;font-size:12px}.ap-head small{color:#64748b}.ap-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:15px 0}.ap-summary div{border:1px solid #e2e8f0;border-radius:12px;padding:12px}.ap-summary strong{display:block;font-size:25px;margin-top:6px;color:#173b56}.ap-summary small{color:#64748b}.ap-rows{max-height:440px;overflow:auto;border:1px solid #e2e8f0;border-radius:10px}.ap-rows article{padding:12px;display:flex;justify-content:space-between;gap:12px;align-items:center;border-bottom:1px solid #e2e8f0}.ap-rows article:last-child{border-bottom:0}.ap-rows strong,.ap-rows small{display:block}.ap-rows small{font-size:11px;color:#64748b;margin-top:4px}.ap-value{text-align:right;flex-shrink:0}.ap-rows p{padding:12px;color:#64748b}.ap-note{line-height:1.5}@media(max-width:760px){.ap-monitor{padding:12px}.ap-rows article{font-size:12px}}
    `}</style>
  </section>;
}
