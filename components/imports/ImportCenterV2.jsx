"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ConcessionIntelligence from "../customer-feedback/ConcessionIntelligence";
import { scanDestinationEvidenceFiles } from "../../lib/analytics/destinationEvidenceImport";
import { analyseFiles } from "../../lib/imports/workerAnalysis";
import { validateFreePdfQueue } from "../../lib/imports/serverPdfValidation";
import {
  IMPORT_ACCEPT,
  fileFingerprint,
  prepareImportFiles,
  summarizePreflight,
} from "../../lib/imports/preflight";
import { buildImportIntelligence } from "../../lib/imports/analysisSummary";
import { inspectImportHistory } from "../../lib/imports/historyMonitor";
import { normalizeSiteCode } from "../../lib/analyzer/core";
import { dateFromFileName, prepareMentorAnalysis, weekInputFromDate } from "../../lib/imports/mentorPeriod";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { IMPORT_GUIDES } from "../../lib/config/importGuides";
import { freeImportMessage, nonScorecardFiles } from "../../lib/config/plans";
import {
  duplicateMatchesForFile,
  fetchImportChangePreview,
  fetchImportHistoryV2,
  findPotentialDuplicateImports,
  rollbackImportV2,
} from "../../lib/data/importCenterV2";

const MENTOR_FILE_HINT=/mentor|e-?mentor|driver.?report|vrm|edriving/i;

function detectedSitesForAnalysis(result){
  const sites=new Set();
  for(const item of result?.fileResults||[]){
    const direct=normalizeSiteCode(item?.site);
    if(direct)sites.add(direct);
    for(const value of item?.detectedSites||[]){
      const site=normalizeSiteCode(value);
      if(site)sites.add(site);
    }
  }
  for(const period of result?.periods||[]){
    for(const driver of period?.drivers||[]){
      const site=normalizeSiteCode(driver?.site);
      if(site)sites.add(site);
    }
  }
  for(const scorecard of result?.siteScorecards||[]){
    const site=normalizeSiteCode(scorecard?.site);
    if(site)sites.add(site);
  }
  return [...sites].sort();
}

function filesNeedingFallbackSite(result){
  return (result?.fileResults||[]).filter((item)=>{
    if(!item?.recognized)return false;
    if(normalizeSiteCode(item?.site))return false;
    return !(item?.detectedSites||[]).some((value)=>normalizeSiteCode(value));
  });
}

function phaseLabel(phase){
  if(phase==="analysing")return"Analysing";
  if(phase==="review")return"Ready to save";
  if(phase==="saving")return"Saving";
  if(phase==="done")return"Complete";
  if(phase==="error")return"Action required";
  return"Queue";
}

function statusLabel(status){
  if(status==="parsed")return"Recognised";
  if(status==="read")return"Needs review";
  if(status==="error")return"Error";
  if(status==="unsupported")return"Unsupported";
  return status||"Read";
}

function importDate(value){
  if(!value)return"—";
  const date=new Date(value);
  return Number.isFinite(date.getTime())?date.toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}):"—";
}

export default function ImportCenterV2({
  organizationId,
  sites = [],
  allowedSiteScope = [],
  siteFilter = "all",
  onImported,
  analysis:latestAnalysis,
  canManage=true,
  canReviewConcessions=false,
  initialMentorMode="daily",
  initialMentorDate="",
  initialMentorWeek="",
  scorecardOnly=false,
  onUpgrade=null,
}){
  const input=useRef(null);
  const [tab,setTab]=useState("queue");
  const [files,setFiles]=useState([]);
  const [evidenceBatch,setEvidenceBatch]=useState([]);
  const [evidenceIndex,setEvidenceIndex]=useState(0);
  const [evidenceNotice,setEvidenceNotice]=useState("");
  const evidenceScope=JSON.stringify([organizationId,siteFilter,allowedSiteScope.slice().sort(),canReviewConcessions]);
  const currentEvidenceScope=useRef(evidenceScope);
  currentEvidenceScope.current=evidenceScope;
  const [phase,setPhase]=useState("idle");
  const [operationDetail,setOperationDetail]=useState("");
  const [lastDuration,setLastDuration]=useState(null);
  const [message,setMessage]=useState("");
  const [dragActive,setDragActive]=useState(false);
  const [duplicateCount,setDuplicateCount]=useState(0);
  const [preview,setPreview]=useState(null);
  const [duplicates,setDuplicates]=useState(new Map());
  const [actions,setActions]=useState({});
  const [history,setHistory]=useState([]);
  const [historyLoading,setHistoryLoading]=useState(false);
  const [historyError,setHistoryError]=useState("");
  const [historyReady,setHistoryReady]=useState(false);
  const [monitorSite,setMonitorSite]=useState("");
  const [expectedEnd,setExpectedEnd]=useState("");
  const scopedSites=sites.map(normalizeSiteCode).filter(site=>site&&(!allowedSiteScope.length||allowedSiteScope.map(normalizeSiteCode).includes(site)));
  const selectedMonitorSite=siteFilter!=="all"?normalizeSiteCode(siteFilter):scopedSites.includes(monitorSite)?monitorSite:scopedSites[0]||"";
  const monitor=historyReady&&!historyError&&!historyLoading?inspectImportHistory(history,{site:selectedMonitorSite,expectedEnd,allowedSites:allowedSiteScope}):null;
  const [busyImport,setBusyImport]=useState("");
  const today=()=>new Date().toISOString().slice(0,10);
  const [mentorMode,setMentorMode]=useState(initialMentorMode==="weekly"?"weekly":"daily");
  const [mentorDate,setMentorDate]=useState(()=>initialMentorDate||today());
  const [activitySite,setActivitySite]=useState(()=>siteFilter!=="all"?siteFilter:"");
  const [mentorWeek,setMentorWeek]=useState(()=>initialMentorWeek||weekInputFromDate(initialMentorDate||today()));

  useEffect(()=>{if(siteFilter!=="all")setActivitySite(siteFilter);setEvidenceBatch([]);setEvidenceIndex(0);setEvidenceNotice("");},[siteFilter,organizationId,evidenceScope]);
  useEffect(()=>{
    if(initialMentorMode==="weekly"||initialMentorMode==="daily")setMentorMode(initialMentorMode);
    if(initialMentorDate){setMentorDate(initialMentorDate);if(!initialMentorWeek)setMentorWeek(weekInputFromDate(initialMentorDate));}
    if(initialMentorWeek)setMentorWeek(initialMentorWeek);
  },[initialMentorMode,initialMentorDate,initialMentorWeek]);
  const busy=["analysing","saving"].includes(phase);
  const preflight=useMemo(()=>summarizePreflight(files),[files]);
  const analysis=preview||latestAnalysis;
  const intelligence=useMemo(()=>buildImportIntelligence(analysis),[analysis]);
  const importableFiles=useMemo(()=>preflight.items.filter((item)=>item.assessment.status!=="blocked").map((item)=>item.file),[preflight]);
  const mentorCandidate=useMemo(()=>files.some((file)=>MENTOR_FILE_HINT.test(file.name)),[files]);
  const mentorBatchWeeks=useMemo(()=>[...new Set(files.map((file)=>dateFromFileName(file.name)).filter(Boolean).map(weekInputFromDate).filter(Boolean))].sort(),[files]);
  const multiWeekMentorBatch=mentorMode==="weekly"&&mentorBatchWeeks.length>1;

  async function loadHistory(){
    if(!organizationId)return;
    setHistoryLoading(true);setHistoryError("");setHistoryReady(false);
    try{setHistory(await fetchImportHistoryV2(getSupabaseBrowserClient(),organizationId,100));setHistoryReady(true);}
    catch(e){setHistoryError(e?.message||"Could not load import history.");setHistory([]);setMessage(e?.message||"Could not load import history.");}
    finally{setHistoryLoading(false);}
  }
  useEffect(()=>{loadHistory();},[organizationId]);

  function addFiles(incoming){
    if(busy)return;
    const prepared=prepareImportFiles(files,incoming);
    setFiles(prepared.files);setDuplicateCount(prepared.duplicates);setMessage("");setPreview(null);setDuplicates(new Map());setActions({});
    const inferred=prepared.files.map((file)=>dateFromFileName(file.name)).find(Boolean);
    if(inferred){setMentorDate(inferred);setMentorWeek(weekInputFromDate(inferred));}
    setPhase("idle");
  }

  function removeFile(file){
    if(busy)return;
    const fp=fileFingerprint(file);
    setFiles((current)=>current.filter((item)=>fileFingerprint(item)!==fp));
    setPreview(null);setPhase("idle");
  }

  function clear(){
    setEvidenceBatch([]);setEvidenceIndex(0);setEvidenceNotice("");
    setFiles([]);setPreview(null);setDuplicates(new Map());setActions({});setMessage("");setPhase("idle");setDuplicateCount(0);
    if(input.current)input.current.value="";
  }

  async function analyseQueue(){
    if(!importableFiles.length||busy)return;
    setPhase("analysing");setMessage("");setLastDuration(null);
    setOperationDetail("Reading reports and checking duplicates…");
    const started=performance.now();
    try{
      // Destination-bearing reports are separated before the ordinary ingestion path.
      if(!scorecardOnly&&importableFiles.some(f=>/\.(csv|xlsx)$/i.test(f.name)&&f.size<=5*1024*1024)){
        const XLSX=await import("xlsx");
        const scan=await scanDestinationEvidenceFiles(importableFiles,XLSX,{allowedSites:siteFilter==="all"?allowedSiteScope:[siteFilter]});
        if(currentEvidenceScope.current!==evidenceScope){setPhase("idle");setMessage("Workspace scope changed. Analyse the queue again.");return;}
        if(scan.routed.length||scan.errors.length){
          const routedFiles=new Set([...scan.routed,...scan.errors].map(x=>fileFingerprint(x.file)));
          setFiles(current=>current.filter(f=>!routedFiles.has(fileFingerprint(f))));
          setEvidenceBatch(canReviewConcessions?scan.routed.map(({file,...entry})=>entry):[]);setEvidenceIndex(0);
          const notice=(scan.routed.length?scan.routed.length+" destination evidence file(s) separated for manager review. ":"")+(scan.errors.length?scan.errors.length+" evidence file(s) rejected for review. ":"")+(canReviewConcessions?"":"Incident-management permission is required to review destination evidence. ")+(scan.accepted.length?"Analyse the remaining operational queue separately. ":"")+"If a workbook also contains operational totals, import those sheets separately without address evidence.";
          setEvidenceNotice(notice);setMessage(notice);setPhase("idle");
          if(canReviewConcessions&&scan.routed.length)setTab("evidence");
          return;
        }
      }
      // Duplicate lookup needs only filenames; run it alongside local parsing.
      const [parsed,dup]=await Promise.all([
        analyseFiles(importableFiles),
        findPotentialDuplicateImports(getSupabaseBrowserClient(),organizationId,importableFiles),
      ]);
      let result=parsed;
      if(!result.recognizedFiles)throw new Error("No supported report structure was detected in the selected files.");
      if(scorecardOnly){const other=nonScorecardFiles(result);if(other.length)throw new Error(freeImportMessage(other));}
      if(mentorCandidate)result=prepareMentorAnalysis(result,mentorMode,mentorDate,mentorWeek);
      const detectedSites=detectedSitesForAnalysis(result);
      const missingSiteFiles=filesNeedingFallbackSite(result);
      if(detectedSites.length===1&&missingSiteFiles.length===0){
        setActivitySite(detectedSites[0]);
      }else if(detectedSites.length>1&&missingSiteFiles.length===0){
        setActivitySite("");
      }
      const nextActions={};
      for(const file of importableFiles){
        const matches=duplicateMatchesForFile(dup,file);
        nextActions[fileFingerprint(file)]=matches.length?"merge":"merge";
      }
      setDuplicates(dup);setActions(nextActions);setPreview(result);setPhase("review");
      const duplicateFiles=importableFiles.filter((file)=>duplicateMatchesForFile(dup,file).length).length;
      const routeText=detectedSites.length
        ?" Detected site"+(detectedSites.length===1?" ":"s ")+detectedSites.join(", ")+"."
        :" No site detected yet.";
      const fallbackText=missingSiteFiles.length
        ?" "+missingSiteFiles.length+" recognised file"+(missingSiteFiles.length===1?" needs":"s need")+" a fallback site."
        :"";
      setMessage(
        (duplicateFiles
          ? duplicateFiles+" existing file match"+(duplicateFiles===1?"":"es")+" found. Choose Merge, Replace or Ignore before saving."
          : "Analysis complete. No stored file duplicates found.")+
        routeText+fallbackText
      );
    }catch(e){setMessage(e?.message||"Import analysis failed.");setPhase("error");}
    finally{setOperationDetail("");setLastDuration({label:"Analysis",ms:performance.now()-started});}
  }

  async function saveQueue(){
    if(!preview||busy||!canManage)return;
    // A mixed-site file must never be imported by a site-restricted manager.
    const allowed = new Set(allowedSiteScope.map(normalizeSiteCode).filter(Boolean));
    if(allowed.size){
      const detected = detectedSitesForAnalysis(preview);
      const selected = normalizeSiteCode(activitySite);
      if(detected.some(site=>!allowed.has(site)) || (selected && !allowed.has(selected)) ||
        (!detected.length && !selected)){
        setMessage("Import blocked: this report includes sites outside your assigned site scope, or its site could not be verified.");
        setPhase("error");
        return;
      }
    }
    const missingSiteFiles=filesNeedingFallbackSite(preview);
    if(missingSiteFiles.length&&!activitySite){
      setMessage("Choose a fallback site for "+missingSiteFiles.length+" recognised file"+(missingSiteFiles.length===1?"":"s")+" where no station could be detected.");
      setPhase("error");
      return;
    }
    const accepted=importableFiles.filter((file)=>actions[fileFingerprint(file)]!=="ignore");
    if(!accepted.length){setMessage("All files are set to Ignore.");return;}
    setPhase("saving");setMessage("");setLastDuration(null);
    setOperationDetail("Validating approved files…");
    const started=performance.now();
    try{
      const supabase=getSupabaseBrowserClient();
      const replaced=[];
      const acceptedNames=new Set(accepted.map(file=>file.name));
      const invalid=(preview.fileResults||[]).filter(file=>acceptedNames.has(file.name)&&file.status==="error"&&(/scorecard/i.test(file.name)||/scorecard integrity/i.test(file.error||"")));
      if(invalid.length)throw new Error(invalid.map(file=>file.error||file.name).join("; "));
      await validateFreePdfQueue({supabase,organizationId,files:accepted,scorecardOnly});
      if(currentEvidenceScope.current!==evidenceScope)throw new Error("Workspace scope changed. Analyse the queue again.");
      for(const file of accepted){
        if(actions[fileFingerprint(file)]!=="replace")continue;
        if(/scorecard/i.test(file.name)||preview.fileResults?.some(row=>row.name===file.name&&/scorecard/i.test(row.reportType||"")))continue;
        const matches=duplicateMatchesForFile(duplicates,file).filter((item)=>!item.metadata?.rolled_back);
        for(const match of matches.slice(0,1)){
          const result=await rollbackImportV2(supabase,match.id,"Replaced from Import Center V2");
          replaced.push({file:file.name,result});
        }
      }

      const reusePreview=accepted.length===importableFiles.length&&accepted.every((file,index)=>fileFingerprint(file)===fileFingerprint(importableFiles[index]));
      setOperationDetail(reusePreview?"Preparing verified preview…":"Reanalysing approved files…");
      let result=reusePreview?preview:await analyseFiles(accepted);
      if(!reusePreview&&mentorCandidate&&accepted.some((file)=>MENTOR_FILE_HINT.test(file.name))){
        result=prepareMentorAnalysis(result,mentorMode,mentorDate,mentorWeek);
      }
      if(scorecardOnly){const other=nonScorecardFiles(result);if(other.length)throw new Error(freeImportMessage(other));}
      result={...result,importContext:{...(result.importContext||{}),activitySite:activitySite||null,fallbackSite:activitySite||null,detectedSites:detectedSitesForAnalysis(result)}};
      setOperationDetail("Saving records, verifying integrity and refreshing dashboard…");
      const saved=await onImported(result,accepted,activitySite||null);
      setPreview(result);
      setPhase("done");
      const integrityText=(saved?.scorecardIntegrity||[]).map(card=>" · "+card.site+" "+card.week+": "+card.imported+"/"+(card.expected??card.parsed)+" drivers saved and verified"+(card.expected==null?" (PDF total unverified)":" ✓")).join("");
      const rec=saved?.reconciliation;
      const reconciliationText=rec
        ?" · "+rec.accountedRows+"/"+rec.sourceRows+" accounted"+(rec.balanced?" ✓":" ⚠")+
          " ("+rec.matchedRows+" matched · "+rec.unmatchedRows+" need review"+
          (rec.skippedWithoutScore?" · "+rec.skippedWithoutScore+" without score":"")+")"
        :"";
      setMessage(
        "Saved "+(saved?.savedMetrics??saved?.savedDaily??0)+" metric / daily records · "+
        (saved?.savedScorecards??0)+" site scorecards · "+
        (saved?.savedFeedback??0)+" feedback events · "+
        (saved?.unmatched??0)+" unmatched"+reconciliationText+integrityText+(saved?.mentorConflicts?" · "+saved.mentorConflicts+" driver score conflicts held for review":"")+
        (replaced.length?" · "+replaced.length+" previous import replaced":"")+"."
      );
      await loadHistory();
    }catch(e){setMessage(e?.message||"Could not save import.");setPhase("error");}
    finally{setOperationDetail("");setLastDuration({label:"Save",ms:performance.now()-started});}
  }

  async function rollback(item){
    if(!canManage)return;
    if(allowedSiteScope.length){setMessage("Rollback is restricted to workspace owners/admins to prevent cross-site changes.");return;}
    setBusyImport(item.id);setMessage("");
    try{
      const previewRollback=await fetchImportChangePreview(getSupabaseBrowserClient(),item.id);
      const detail=[
        (previewRollback.driver_rows_safe||0)+" driver rows",
        (previewRollback.direct_artifacts||0)+" linked evidence rows",
        (previewRollback.merged_driver_rows||0)+" merged rows preserved",
      ].join(", ");
      if(!window.confirm("Rollback "+item.file_name+"?\n\n"+detail+"\n\nThis action is audited.")){setBusyImport("");return;}
      const result=await rollbackImportV2(getSupabaseBrowserClient(),item.id,"Manual rollback from Import Center V2");
      setMessage("Rollback completed: "+(result.deleted_rows||0)+" rows removed · "+(result.skipped_merged||0)+" merged rows preserved.");
      await loadHistory();
    }catch(e){setMessage(e?.message||"Rollback failed.");}
    finally{setBusyImport("");}
  }

  return <div className="importv2-root">
    <div className="importv2-heading">
      <div><span className="page-kicker">IMPORT CENTER V2</span><h1>Smart Data Ingestion</h1><p>Analyse first, review duplicates and data quality, then write trusted evidence to the workspace.</p></div>
      <div><button className="btn ghost" onClick={()=>setTab("history")}>Import history</button><button className="btn primary" onClick={()=>input.current?.click()} disabled={busy}>Add files</button></div>
    </div>
    <div className="importv2-tabs"><button className={tab==="queue"?"active":""} onClick={()=>setTab("queue")}>Import Queue</button><button className={tab==="history"?"active":""} onClick={()=>setTab("history")}>History & Rollback</button>{canReviewConcessions&&<button className={tab==="evidence"?"active":""} disabled={busy} onClick={()=>setTab("evidence")}>Destination Evidence{evidenceBatch.length?" ("+evidenceBatch.length+")":""}</button>}</div>
    {evidenceNotice&&<div role="status" className="importv2-notice">{evidenceNotice}</div>}
    {tab==="evidence"&&canReviewConcessions&&<><section className="panel" style={{padding:16,marginBottom:12}}><h2>Restricted evidence review</h2><p>Destination evidence is not an ordinary scorecard import. Confirm the source and review exact shipment matches before saving opaque references.</p>{evidenceBatch.length>0&&<><label>Detected evidence file <select aria-label="Detected evidence file" value={evidenceIndex} onChange={e=>setEvidenceIndex(Number(e.target.value))}>{evidenceBatch.map((entry,i)=><option key={i} value={i}>{entry.name} · {entry.rows.length} rows</option>)}</select></label><button className="btn" onClick={()=>{setEvidenceBatch([]);setEvidenceIndex(0);setEvidenceNotice("");}}>Clear detected evidence</button></>}</section><ConcessionIntelligence key={JSON.stringify([organizationId,siteFilter,evidenceIndex,evidenceBatch[evidenceIndex]?.name,evidenceBatch.length])} organizationId={organizationId} siteFilter={siteFilter} allowedSites={allowedSiteScope} canReviewConcessions={canReviewConcessions} initialEvidence={evidenceBatch[evidenceIndex]||null}/></>}
    {tab==="queue"&&scorecardOnly&&<div role="note" className="importv2-notice importv2-free-note"><b>Free plan:</b> upload your weekly DSP scorecard (PDF) to get site and driver scorecards. CDF, POD, eMentor and the other reports come with Starter.{onUpgrade&&<> <button type="button" className="btn ghost" onClick={onUpgrade}>See plans</button></>}</div>}
    {tab==="queue"&&<details className="panel importv2-guides" style={{marginBottom:12}}><summary><b>How do I get these reports?</b> <span>Step-by-step guides for each Amazon and eDriving report</span></summary><ul>{IMPORT_GUIDES.map(guide=><li key={guide.path}><a href={guide.path} target="_blank" rel="noopener">{guide.report} →</a></li>)}</ul></details>}
    {tab==="queue"&&<section className="panel" style={{marginBottom:16}}><div className="panel-head"><div><span className="page-kicker">SMART SITE ROUTING</span><h2>Automatic site detection</h2><p>Each file is routed to the station detected from its filename or report content. The selector is only a fallback for files with no detectable site.</p></div><select aria-label="Fallback Site" value={activitySite} onChange={(e)=>{setActivitySite(e.target.value);setMessage("");}} disabled={busy}><option value="">Auto-detect per file</option>{sites.map((site)=><option key={site} value={site}>{site}</option>)}</select></div>{preview&&<div className="importv2-notice">{detectedSitesForAnalysis(preview).length?"Detected: "+detectedSitesForAnalysis(preview).join(" · "):"No station detected in the analysed files yet."}{filesNeedingFallbackSite(preview).length?" · "+filesNeedingFallbackSite(preview).length+" file"+(filesNeedingFallbackSite(preview).length===1?" needs":"s need")+" the fallback selector.":" · All recognised files are site-routed automatically."}</div>}</section>}
    <input ref={input} type="file" multiple hidden accept={IMPORT_ACCEPT} onChange={(event)=>{addFiles(event.target.files||[]);event.target.value="";}}/>

    {tab==="queue"&&<>
      {busy&&<div role="status" className="importv2-notice"><span className="auth-spinner" aria-hidden="true"/> {operationDetail||phaseLabel(phase)}</div>}
      {!busy&&lastDuration&&<div className="importv2-notice">{lastDuration.label} duration: {(lastDuration.ms/1000).toFixed(2)}s</div>}
      <section aria-disabled={busy} className={"importv2-drop "+(dragActive?"active":"")} onDragEnter={(e)=>{e.preventDefault();setDragActive(true);}} onDragOver={(e)=>{e.preventDefault();setDragActive(true);}} onDragLeave={(e)=>{e.preventDefault();if(e.currentTarget===e.target)setDragActive(false);}} onDrop={(e)=>{e.preventDefault();setDragActive(false);addFiles(e.dataTransfer?.files||[]);}} onClick={()=>{if(!busy)input.current?.click();}}>
        <span>⇧</span><div><b>{dragActive?"Drop files here":"Drop operational reports here"}</b><p>Excel, CSV, HTML, PDF, JSON, XML and text · Multi-file · report detection · duplicate review</p></div><em>Browse</em>
      </section>

      {duplicateCount>0&&<div className="importv2-notice">{duplicateCount} exact local duplicate file{duplicateCount===1?" was":"s were"} ignored from the queue.</div>}

      {files.length>0&&<>
        <section className="importv2-kpis"><article><span>Selected</span><strong>{files.length}</strong><small>{importableFiles.length} importable</small></article><article className={preflight.blocked?"warn":""}><span>Preflight</span><strong>{preflight.blocked?preflight.blocked+" blocked":"Ready"}</strong><small>{preflight.warnings} warnings</small></article><article><span>Total size</span><strong>{(preflight.totalBytes/1024/1024).toFixed(2)} MB</strong><small>Browser analysis</small></article><article className={phase==="error"?"bad":phase==="done"?"good":""}><span>Pipeline</span><strong>{phaseLabel(phase)}</strong><small>Analyse → review → save</small></article>{phase==="done"&&analysis?.reconciliation&&<article className={analysis.reconciliation.balanced?"good":"bad"}><span>Reconciliation</span><strong>{analysis.reconciliation.accountedRows}/{analysis.reconciliation.sourceRows}</strong><small>{analysis.reconciliation.balanced?"All source rows accounted":"Review missing source rows"}</small></article>}</section>

        {mentorCandidate&&<section className="panel importv2-mentor"><div><span className="page-kicker">EMENTOR DETECTED</span><h2>Storage mode</h2><p>Daily history and weekly scorecard FICO remain separate.</p></div><div className="importv2-mentor-controls"><select value={mentorMode} onChange={(e)=>{setMentorMode(e.target.value);setPreview(null);setPhase("idle");}}><option value="daily">Daily history</option><option value="weekly">Weekly scorecard FICO</option></select>{mentorMode==="daily"?<input type="date" value={mentorDate} onChange={(e)=>{setMentorDate(e.target.value);setMentorWeek(weekInputFromDate(e.target.value));setPreview(null);setPhase("idle");}}/>:multiWeekMentorBatch?<span className="importv2-notice">Auto weeks · {mentorBatchWeeks.join(" · ")}</span>:<input type="week" value={mentorWeek} onChange={(e)=>{setMentorWeek(e.target.value);setPreview(null);setPhase("idle");}}/>}</div></section>}

        <section className="panel importv2-queue">
          <div className="panel-head"><div><h2>File queue</h2><p>Analyse before save. Stored duplicates can be merged, replaced or ignored.</p></div><div className="importv2-head-actions"><button className="btn ghost" onClick={clear} disabled={busy}>Clear</button>{phase==="review"||phase==="done"?<button className="btn primary" onClick={saveQueue} disabled={busy||!canManage}>{phase==="saving"?"Saving…":"Save approved files"}</button>:<button className="btn primary" onClick={analyseQueue} disabled={busy||!importableFiles.length}>{phase==="analysing"?"Analysing…":"Analyse queue"}</button>}</div></div>
          <div className="importv2-file-list">
            {preflight.items.map((item)=>{
              const matches=duplicateMatchesForFile(duplicates,item.file);
              const result=preview?.fileResults?.find((row)=>row.name===item.file.name);
              const fp=fileFingerprint(item.file);
              return <article key={fp} className={"importv2-file "+item.assessment.status}>
                <span>{item.extension.toUpperCase()}</span>
                <div><b>{item.file.name}</b><small>{item.sizeLabel} · {item.assessment.message}</small>{result&&<em>{normalizeSiteCode(result.site)||(result.detectedSites||[]).map(normalizeSiteCode).filter(Boolean).join("+")||"SITE ?"} · {result.reportType||statusLabel(result.status)} · {result.rows??0} rows</em>}</div>
                <div className="importv2-file-state"><b>{matches.length?matches.length+" stored match"+(matches.length===1?"":"es"):item.assessment.label}</b>{matches.length>0&&<select value={actions[fp]||"merge"} onChange={(e)=>setActions((current)=>({...current,[fp]:e.target.value}))}><option value="merge">Merge</option><option value="replace">Replace previous</option><option value="ignore">Ignore</option></select>}</div>
                <button onClick={(e)=>{e.stopPropagation();removeFile(item.file);}} disabled={busy}>×</button>
              </article>;
            })}
          </div>
          {message&&<div className={"importv2-message "+(phase==="error"?"error":"good")}>{message}</div>}
        </section>

        {preview&&<section className="importv2-preview-grid">
          <article className="panel"><div className="panel-head"><div><h2>Analysis preview</h2><p>No additional write occurs until Save approved files.</p></div><span className={"importv2-readiness "+intelligence.tone}>{intelligence.readiness}/100</span></div><div className="importv2-result-grid"><div><span>Drivers</span><strong>{preview.driverCount||0}</strong></div><div><span>Periods</span><strong>{preview.periods?.length||0}</strong></div><div><span>Recognised</span><strong>{preview.recognizedFiles||0}/{preview.fileResults?.length||0}</strong></div><div className={preview.unmatchedDrivers?"warn":""}><span>Unmatched</span><strong>{preview.unmatchedDrivers||0}</strong></div></div><div className="importv2-tags">{intelligence.reportTypes.map((type)=><span key={type}>{type}</span>)}</div></article>
          <article className="panel"><div className="panel-head"><div><h2>Data-quality gate</h2><p>Recommended checks before persistence.</p></div></div><div className="importv2-actions-list">{intelligence.strengths.map((text)=><div className="good" key={text}><b>✓</b><p>{text}</p></div>)}{intelligence.actions.map((text,index)=><div key={text}><b>{String(index+1).padStart(2,"0")}</b><p>{text}</p></div>)}</div></article>
        </section>}
      </>}
    </>}

    {tab==="history"&&<section className="panel importv2-history">
      <div className="panel-head"><div><h2>Import history</h2><p>Every stored source file with rollback controls. Merged evidence is preserved when removal would be unsafe.</p></div><button className="btn ghost" onClick={loadHistory}>Refresh</button></div>
      <details className="mx2-detail"><summary>Smart Import Monitor</summary>
        <div className="panel-head"><div><h3>Report coverage by station</h3><p>Review the latest 100 stored imports. Choose the expected report end date; absence here does not prove a report was never uploaded.</p></div></div>
        <div className="importv2-head-actions" style={{flexWrap:"wrap"}}><label>Station <select aria-label="Monitor station" value={selectedMonitorSite} onChange={e=>setMonitorSite(e.target.value)} disabled={siteFilter!=="all"}>{!scopedSites.length&&<option value="">No station</option>}{scopedSites.map(site=><option key={site} value={site}>{site}</option>)}</select></label><label>Expected report end <input type="date" aria-label="Expected report end" value={expectedEnd} onChange={e=>setExpectedEnd(e.target.value)}/></label></div>
        {historyError?<p role="alert">Import history unavailable. Refresh before checking coverage.</p>:!monitor?<p className="mx2-caption">Select an available station or wait for import history to load.</p>:<>
          <div className="importv2-kpis"><article><span>Records in scope</span><strong>{monitor.records}</strong></article><article><span>Needs review</span><strong>{monitor.review}</strong><small>Failed, unrecognised or empty evidence</small></article><article><span>Possible duplicate groups</span><strong>{monitor.possibleDuplicates}</strong><small>Matching name, size, report type and period</small></article></div>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Report family</th><th>Latest recorded end</th><th>Selected period</th></tr></thead><tbody>{monitor.reports.map(row=><tr key={row.label}><td>{row.label}</td><td>{row.latest||"—"}</td><td>{row.status}</td></tr>)}</tbody></table></div><p className="mx2-caption">Coverage is based on recognised non-empty import audit records, not a guarantee of metric completeness. Report families may contain daily or weekly data; select the appropriate end date. Generic or unclassified reports (including unclassified DCR) are not inferred.</p>
        </>}
      </details>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Imported</th><th>File</th><th>Detected report</th><th>Period</th><th>Status</th><th>Mode</th><th>Action</th></tr></thead><tbody>
        {history.map((item)=><tr key={item.id}><td>{importDate(item.created_at)}</td><td><b>{item.file_name}</b><small className="history-date">{item.file_size_bytes?Math.round(item.file_size_bytes/1024)+" KB":"—"}</small></td><td>{item.detected_report_type||"—"}</td><td>{item.period_start||"—"} → {item.period_end||"—"}</td><td><span className={"import-status "+(item.metadata?.rolled_back?"read":item.status)}>{item.metadata?.rolled_back?"rolled back":item.status}</span></td><td>{item.metadata?.import_mode||"standard"}</td><td><button className="btn ghost compact" disabled={!canManage||busyImport===item.id||item.metadata?.rolled_back} onClick={()=>rollback(item)}>{busyImport===item.id?"Checking…":"Rollback"}</button></td></tr>)}
        {!historyLoading&&!history.length&&<tr><td colSpan="7"><div className="mgrv2-empty">No imports recorded yet.</div></td></tr>}
      </tbody></table></div>
      {historyLoading&&<div className="mgrv2-empty compact"><div className="auth-spinner"/><span>Loading import history…</span></div>}
      {message&&<div className="importv2-message good">{message}</div>}
    </section>}
  </div>;
}
