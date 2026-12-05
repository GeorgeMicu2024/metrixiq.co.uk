"use client";
import {useEffect,useState} from "react";
import {getSupabaseBrowserClient} from "../../lib/supabase/client";
import {fetchSiteCards} from "../../lib/data/scorecardData";
import useSyncedPreference from "../hooks/useSyncedPreference";
import {
  GETTING_STARTED_KEY,
  buildGettingStartedSteps,
  normalizeGettingStarted,
  shouldShowGettingStarted,
} from "../../lib/onboarding/gettingStarted";

const EMPTY = { dismissed: false, visited: {} };

export default function GettingStarted({ organizationId, hasReports, driverCount, canOpen, onNavigate, dedicated = false, sites = [], refreshKey = 0 }) {
  const [state, setState] = useSyncedPreference({
    organizationId,
    key: GETTING_STARTED_KEY,
    storageKey: "metrixiq:getting-started:" + (organizationId || ""),
    fallback: EMPTY,
    normalize: normalizeGettingStarted,
  });
  const [reportEvidence,setReportEvidence]=useState(null);
  const sitesKey=JSON.stringify(sites);
  useEffect(()=>{
    let current=true;
    if(!dedicated||!organizationId)return;
    const allowed=new Set(JSON.parse(sitesKey).map(site=>String(site).trim().toUpperCase()));
    fetchSiteCards(getSupabaseBrowserClient(),organizationId).then(cards=>{if(current)setReportEvidence({organizationId,sitesKey,found:(cards||[]).some(card=>allowed.has(String(card.site||"").trim().toUpperCase()))});}).catch(()=>{if(current)setReportEvidence(null);});
    return()=>{current=false;};
  },[dedicated,organizationId,sitesKey,refreshKey]);
  const steps = buildGettingStartedSteps({ hasReports:hasReports||Boolean(reportEvidence?.organizationId===organizationId&&reportEvidence?.sitesKey===sitesKey&&reportEvidence?.found), driverCount, canOpen, visited: state.visited });
  if (!dedicated && !shouldShowGettingStarted(state, steps)) return null;
  const doneCount = steps.filter((step) => step.done).length;
  const open = (step) => {
    setState((current) => ({ ...current, visited: { ...current.visited, [step.id]: true } }));
    onNavigate?.(step.target);
  };
  return (
    <section className="mx-getting-started" aria-label="First steps">
      <header>
        <div>
          <small>FIRST STEPS</small>
          <h2>Get MetrixIQ ready for your team</h2>
          <p>{doneCount} of {steps.length} done</p>
        </div>
        {!dedicated && <button type="button" className="mx-gs-hide" onClick={() => setState((current) => ({ ...current, dismissed: true }))}>Hide</button>}
      </header>
      <div className="mx-gs-bar" aria-hidden="true"><i style={{ width: `${Math.round((doneCount / steps.length) * 100)}%` }} /></div>
      <ol>
        {steps.map((step) => (
          <li key={step.id} className={step.done ? "done" : ""}>
            <span className="mx-gs-check" aria-hidden="true">{step.done ? "✓" : ""}</span>
            <div><b>{step.title}</b><small>{step.detail}</small></div>
            {!step.done && <button type="button" onClick={() => open(step)}>{step.action} →</button>}
          </li>
        ))}
      </ol>
      <style>{`
        .mx-getting-started{background:#fff;border:1px solid #dbe5ee;border-radius:14px;padding:18px 20px;margin:0 0 16px;color:#10263a}
        .mx-getting-started header{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
        .mx-getting-started header small{font-size:10px;font-weight:800;letter-spacing:.12em;color:#2f6fe4}
        .mx-getting-started h2{margin:4px 0 2px;font-size:18px}
        .mx-getting-started header p{margin:0;font-size:12px;color:#5f6f80}
        .mx-gs-hide{background:none;border:0;color:#5f6f80;font-size:12px;cursor:pointer;text-decoration:underline}
        .mx-gs-bar{height:6px;background:#eef3f7;border-radius:99px;margin:12px 0 6px;overflow:hidden}
        .mx-gs-bar i{display:block;height:100%;background:linear-gradient(90deg,#3478ff,#39c8f5)}
        .mx-getting-started ol{list-style:none;margin:0;padding:0}
        .mx-getting-started li{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #eef3f7}
        .mx-getting-started li>div{flex:1;min-width:0}
        .mx-getting-started li b{display:block;font-size:14px}
        .mx-getting-started li small{display:block;font-size:12px;color:#5f6f80;margin-top:2px}
        .mx-getting-started li.done b{color:#5f6f80;text-decoration:line-through}
        .mx-gs-check{flex:0 0 22px;height:22px;border-radius:50%;border:2px solid #c9d6e2;display:grid;place-items:center;font-size:12px;font-weight:900;color:#fff}
        .mx-getting-started li.done .mx-gs-check{background:#16a36a;border-color:#16a36a}
        .mx-getting-started li button{flex:0 0 auto;background:#2f6fe4;color:#fff;border:0;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer}
        @media(max-width:640px){.mx-getting-started li{flex-wrap:wrap}.mx-getting-started li button{margin-left:34px}}
      `}</style>
    </section>
  );
}
