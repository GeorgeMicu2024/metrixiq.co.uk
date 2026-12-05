"use client";
import {useEffect,useState} from "react";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {HEALTH_METRICS,WEEK_LABELS,scopeHealthSites,summarizeHealth,healthStatus,compareWeeklyHealth} from "../../lib/governance/weeklyHealth.mjs";

const LABELS=["DCR","POD","IADC","CDF DPMO","Concessions"];
async function loadSite(client,organizationId,site,signal){
  const base=()=>client.from("driver_metrics");
  const latest=await base().select("week_label,period_end")
    .eq("organization_id",organizationId).eq("site",site).in("week_label",WEEK_LABELS)
    .not("period_end","is",null).order("period_end",{ascending:false}).order("week_label",{ascending:false}).limit(1).abortSignal(signal);
  if(latest.error)throw latest.error;
  const period=latest.data?.[0];
  if(!period)return {site,records:0,counts:{},missing:HEALTH_METRICS,partial:false};
  async function readPeriod(period){
  const result=await base().select(HEALTH_METRICS.join(","),{count:"exact"})
    .eq("organization_id",organizationId).eq("site",site).eq("week_label",period.week_label)
    .eq("period_end",period.period_end).limit(1000).abortSignal(signal);
  if(result.error||result.count==null)throw result.error||new Error("Count unavailable");
  return {site,week:period.week_label,end:period.period_end,...summarizeHealth(result.data||[],result.count)};
  }
  const current=await readPeriod(period);
  try {
    const earlier=await base().select("week_label,period_end")
      .eq("organization_id",organizationId).eq("site",site).in("week_label",WEEK_LABELS)
      .neq("week_label",period.week_label).lt("period_end",period.period_end)
      .order("period_end",{ascending:false}).order("week_label",{ascending:false}).limit(1).abortSignal(signal);
    if(earlier.error)throw earlier.error;
    const previous=earlier.data?.[0]?await readPeriod(earlier.data[0]):null;
    return {...current,previous,comparison:compareWeeklyHealth(current,previous)};
  } catch { return {...current,comparison:{comparable:false,reason:"Previous period unavailable",changes:[]}}; }
}
export default function WeeklyDataHealth({organizationId,sites=[],siteFilter="all",refreshKey=0,onOpen,expanded=false}){
  const scope=JSON.stringify(scopeHealthSites(sites,siteFilter));
  const requestKey=JSON.stringify([organizationId,scope,refreshKey]);
  const [state,setState]=useState({key:"",loading:true,periods:[]});
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!organizationId)return;
    const abort=new AbortController();
    const client=getSupabaseBrowserClient();
    setState({key:requestKey,loading:true,periods:[]});
    (async()=>{
      const periods=[];
      for(const site of JSON.parse(scope)){
        if(abort.signal.aborted)return;
        try{periods.push(await loadSite(client,organizationId,site,abort.signal));}
        catch{periods.push({site,error:true});}
      }
      if(!abort.signal.aborted)setState({key:requestKey,loading:false,periods});
    })();
    return()=>abort.abort();
  },[organizationId,scope,requestKey,retry]);
  if(!organizationId||scope==="[]")return null;
  const loading=state.key!==requestKey||state.loading;
  const periods=loading?[]:state.periods;
  return <section className="panel" style={{padding:16,marginBottom:12,minWidth:0}} aria-label="Weekly data health">
    <div className="panel-head" style={{flexWrap:"wrap",gap:8}}><div><h2>Data Health</h2><p role="status">{loading?"Checking latest weekly evidence…":healthStatus(periods)}</p></div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="btn ghost compact" disabled={loading} onClick={()=>setRetry(n=>n+1)}>Refresh</button>{onOpen&&<button className="btn ghost compact" onClick={onOpen}>View data quality</button>}</div>
    </div>
    {!loading&&<details open={expanded||undefined}><summary>Metric coverage by site and recent history</summary>
      <div className="table-wrap" style={{overflowX:"auto"}}><table className="data-table"><thead><tr><th>Site</th><th>Period ending</th><th>Records</th>{LABELS.map(l=><th key={l}>{l}</th>)}</tr></thead><tbody>
        {periods.map(p=><tr key={p.site}><td><b>{p.site}</b></td><td>{p.week?p.week+" · "+p.end:"—"}</td><td>{p.error?"Unavailable":p.records}</td>{HEALTH_METRICS.map(k=><td key={k}>{p.error||p.partial?"Unknown":!p.records?"No evidence":p.counts[k]===0?"Missing":p.counts[k]+"/"+p.records}</td>)}</tr>)}
      </tbody></table></div><div style={{display:"grid",gap:8,marginTop:12}}>{periods.filter(p=>p.week).map(p=><div key={p.site}><b>{p.site} · {p.previous?p.previous.week+" → ":""}{p.week}</b>{p.comparison?.comparable?<ul>{p.comparison.changes.map((change,i)=><li key={change.metric}>{LABELS[i]}: {change.before}/{p.previous.records} → {change.after}/{p.records} ({change.coverageDeltaPp>0?"+":""}{change.coverageDeltaPp} pp){change.lostEvidence?" · Evidence lost":""}</li>)}</ul>:<p className="mx2-caption">{p.comparison?.reason||"No comparable previous period"}</p>}</div>)}</div><p className="mx2-caption">Latest accessible W-number period and previous distinct weekly label, separately for each site. Comparisons show changes in the share of populated source rows, not changes in KPI performance. Counts represent source rows, not unique drivers; mixed report types may legitimately omit metrics. Missing is not zero performance. Results over the retrieval limit are marked unknown; report completeness and freshness are not guaranteed.</p></details>}
  </section>;
}
