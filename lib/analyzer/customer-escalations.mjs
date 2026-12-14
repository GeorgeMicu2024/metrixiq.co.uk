import { normalizeTrid, isValidTrid } from "../identity.js";

// PDF coordinates are retained so violations and defects are never inferred
// from the number of occurrences of a transporter ID.
export function parseEscalationPages(pages) {
  const lines = pages.flatMap((page, pageIndex) => {
    const grouped = [];
    for (const item of page.items) {
      if (!item.str?.trim()) continue;
      const x = item.transform[4] / page.width, y = item.transform[5];
      let line = grouped.find(l => Math.abs(l.y-y) < 2.5);
      if (!line) { line = {y, items:[], pageIndex}; grouped.push(line); }
      line.items.push({x, text:item.str.trim()});
    }
    return grouped.sort((a,b)=>b.y-a.y).map(l=>({...l,items:l.items.sort((a,b)=>a.x-b.x),text:l.items.sort((a,b)=>a.x-b.x).map(i=>i.text).join(" ")}));
  });
  const text = lines.map(l=>l.text).join("\n");
  if (!/Weekly Customer Escalations DPMO Summary/i.test(text)) throw Error("Not an Amazon weekly customer escalations report.");
  const header = text.match(/\b([A-Z0-9]{2,12})\s+at\s+station\s+([A-Z]{3}\d{1,2})\s*[-–]\s*week\s+(\d{1,2})\b/i);
  const event = text.match(/Escalations occurred in Week\s+(\d{1,2})/i);
  const weeks = lines.find(l=>/Year\s*-\s*Week/i.test(l.text))?.text.match(/20\d{2}-\d{1,2}/g) || [];
  const values = lines.find(l=>/^CE\s+DPMO\b/i.test(l.text))?.text.replace(/^CE\s+DPMO\s*/i,"").trim().split(/\s+/) || [];
  if (!header || !event || weeks.length!==5 || values.length!==5 || values.some(v=>!/^\d[\d,]*(?:\.\d+)?$/.test(v))) throw Error("Incomplete report summary; nothing saved.");
  const trend = weeks.map((w,i)=>({week:w.replace(/-(\d)$/,"-0$1"),dpmo:Number(values[i].replace(/,/g,""))}));
  const eventWeek = Number(event[1]), reportWeek = Number(header[3]);
  const eventYear = Number(trend.at(-1).week.slice(0,4));
  if (Number(trend.at(-1).week.slice(5))!==eventWeek || ![eventWeek,reportWeek].every(w=>w>=1&&w<=53) || new Set(trend.map(t=>t.week)).size!==5) throw Error("Inconsistent report weeks.");
  const reportYear = eventYear + (reportWeek < eventWeek ? 1 : 0);
  const start = lines.findIndex(l=>/Transporter/i.test(l.text)&&/Violations/i.test(l.text)&&/Defects/i.test(l.text));
  if(start<0) throw Error("Driver table not found.");
  const rows=[];
  let row=null;
  const flush=()=>{
    if(!row)return;
    const [feedback,violations,defects,details]=row.cells.map(c=>c.join(" ").trim());
    if(!/^\d+$/.test(feedback)) throw Error("Unrecognised feedback count for "+row.trid+"; review PDF.");
    const ids = s=>[...new Set(s.match(/\b[A-Z]{2}\d{8,}\b/gi)||[])].map(v=>v.toUpperCase());
    const v=ids(violations), d=ids(defects);
    if([violations,defects].some((s,i)=>s && !/^(?:[-–—]|0|none|n\/a)$/i.test(s) && !(i?d:v).length)) throw Error("Unrecognised tracking IDs for "+row.trid+"; review PDF.");
    rows.push({trid:row.trid,feedback:Number(feedback),violations:v,defects:d,details});
    row=null;
  };
  for(const line of lines.slice(start+1)){
    if(/Amazon\.com Confidential|Report created by/i.test(line.text))continue;
    if(/^(?:ID\s+feedbacks\s+IDs\)?\s+IDs\)?|Details|Transporter\b|Page\s+\d+)\s*$/i.test(line.text) || /^Transporter\b.*Violations.*Defects/i.test(line.text))continue;
    // Boundaries derived from the five columns in the supplied Amazon template.
    const cols=[[],[],[],[],[]];
    for(const item of line.items){const x=item.x; cols[x<.237?0:x<.485?1:x<.665?2:x<.835?3:4].push(item.text);}
    const trid=normalizeTrid(cols[0].join(" "));
    if(isValidTrid(trid)){flush(); row={trid,cells:cols.slice(1)};}
    else if(row && !cols[0].length){cols.slice(1).forEach((c,i)=>row.cells[i].push(...c));}
    else if(line.text.trim())throw Error("Unrecognised driver table content; nothing saved: "+line.text.slice(0,80));
  }
  flush();
  if(new Set(rows.map(r=>r.trid)).size!==rows.length)throw Error("Repeated driver rows require review.");
  if(!rows.length && trend.at(-1).dpmo>0)throw Error("Positive DPMO with no readable drivers; review source.");
  return {dsp:header[1].toUpperCase(),site:header[2].toUpperCase(),report_year:reportYear,report_week:reportWeek,event_year:eventYear,event_week:eventWeek,trend,driver_rows:rows};
}
export async function readEscalationPdf(file){
  const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs";
  const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())});
  try{
    const doc=await task.promise, pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const p=await doc.getPage(i);
      try{pages.push({width:p.getViewport({scale:1}).width,items:(await p.getTextContent()).items});}
      finally{p.cleanup();}
    }
    return parseEscalationPages(pages);
  }finally{await task.destroy().catch(()=>{});}
}
export function rankEscalations(reports, drivers){
  const names=new Map();
  for(const d of drivers){const k=normalizeTrid(d.trid); if(!isValidTrid(k))continue; if(names.has(k)&&names.get(k)?.id!==d.id)names.set(k,null); else if(!names.has(k))names.set(k,d);}
  const map=new Map();
  // One latest report per DSP/site/event week; overlapping trend points are
  // not incident counts. Distinct tracking IDs are counted once per driver.
  const byPeriod=new Map();
  for(const r of reports){const k=[r.dsp,r.site,r.event_year,r.event_week].join(":");const prev=byPeriod.get(k);if(!prev||r.report_year*100+r.report_week>prev.report_year*100+prev.report_week)byPeriod.set(k,r);}
  for(const r of byPeriod.values())for(const row of r.driver_rows||[]){
    const trid=normalizeTrid(row.trid);
    if(!isValidTrid(trid))continue;
    if(!map.has(trid))map.set(trid,{trid,driver:names.get(trid)||null,feedback:0,violations:new Set(),defects:new Set(),history:[]});
    const item=map.get(trid);item.feedback+=Number(row.feedback)||0;
    (row.violations||[]).forEach(v=>item.violations.add(v));
    (row.defects||[]).forEach(v=>item.defects.add(v));
    item.history.push({...row,site:r.site,week:r.event_year+"-W"+String(r.event_week).padStart(2,"0")});
  }
  return [...map.values()].map(d=>({...d,cases:new Set([...d.violations,...d.defects]).size})).sort((a,b)=>b.cases-a.cases||b.feedback-a.feedback||a.trid.localeCompare(b.trid));
}
