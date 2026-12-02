"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";

const DCSL_LOGO_SRC="data:image/webp;base64,UklGRqQFAABXRUJQVlA4IJgFAACQKQCdASrvAPAAPikSh0KhoQslogAMAUJZW7gK30Pu/fdKvTkwbmn5M8onovmX/T/cB9APS1t/vNZ+t/7Y+6V0gH7HdeRoquqThJokxelxtfYwZJK+4QIbOE8xW3Yu6GarNqklw3S9GS/ap7XLH4+eMzxnRR5aEIKElspcN0vRkv2gBSbO3VjXNTdVohYa8CVqjG4Df2fmaJyQ6BN2aHbDKCERqgp/cSNuS2rnX314kHDYjWtw70c25Qbt4CIb27fjsD+QBGQXPCdwnOi2ES3zvV0ut2IdsUjbktsRHX3Yh2xSNuS2xEdfdiHa9VIXMeRJwd/qBWlgD8vg+CsNTK0qwHjhPLwI2b/1MjUQbs6e7D6hIM6rxL6s5EaaciMrq/VzjjMHcEuen2Lu8w/q+Le32iX2YPB1KSX7GFh+ABkSiQSawqUKUzDKdTDydU5GeKhb42yeeAD++Ob7c/kM+wNcfHxANZsNFef1e67o1HQeE25rEv//YaL7qH+3QT/7iN/dAlT/7tYy33/0PxAsuploGAwgVJFK2G0FbSzV4SzuKeeuAwZwiAM/KxHC4DhuB9gAoQiyQHmGHATYaYkDkv8Bfqfmh3UL+otk5FP8PqQZBV1qKr9f8Vn+x1T17MMvAvellLag464LR3V5rjVLS3GEaDdghCQj4snAx2mnHPTX9Ns4veX69gn3gXJlbG2wj8cBQ3eOPSmSH4F6QXz3SZqIxFvig0+2gE9Y/p5lTmD6nSz2/rN9IpURcHlJ4TVEYNG9qar9cVJZZdABm/YKIT5BMS3uCOCf3nOg+5IRIzsgYBdi4A79obpcthagc90xDPfTI5yVhvAcsx+CPO8WH+/BLIqbElza2lIvYlSYjW5nZex3NbkGCPu3brvt6OYHHWpL67/iofOveLqW/BpmMINllH7xJOqZ3HjoX+IMWUUAjeGGCHRtwW1QzJ7Ep/1egDNvet7T563QvrnTxFb3itY6qvyn4UtU4RrP37sMAB0kFT9oRszykxqhOn8mFG2vGV1/+SbkH/Zdn8RquHJd//J1EIzYf42wFPnfBAA2vW3ylkt4RkKRoEMGqXZLHVyD3mRQ305CYJZDWEH+snUv9s4aU5JwDkemJjb1Bf45DNYew76f/WIF9r+d0svBhifujsqQQEiF/4d0x6Fgdue/t8cVKM4IwCvqx2Sn8r6Nvp7bMb0G/pBbc5QRQ7f6oXjzL/zJrh2dbcQ6d/v5L7G1kjHNbpPfjj25zJ1KADJpvoY4Cc9OsenCmJobhXv/aZiHXDS5ulSBGnY2rKcXSVkoNULTL4Yga5EXMu5PY2sW9UjEKU11uYyXVAA/aXIAmR/ys//l6cQdZdaHaa0gww50XrGxhJK+TP0RI+0L/F6bfC8GFZw5OEwBCwG17N2byIioT/chWqYvZPzcg8i8nrIStk1dnLxUwDVzj1AAFaZHgYvpZFAxbyNrWk2+t/XrTx6tKBTHpwpiaG4V/OdeGtaMC3mUirQeYXRcFKGnJZizuph2cp0awL99YpoDYrgJVjn9e5Gu1QifxuqcVkR1hz7gmqRdEMzbSqtk6V77TtuapJIi3ycLZ8w2TtsY7eFui+t6pD2tNmOPNHyxMLEqfd/9rsiE61H1I8cU3V6t0e3vqPl7dEfKtMXdHckPF17/1Bn3/q9qJFIvn/Pue9qTLnFFT5OaxB3eYfSNfMCuhJ/+DMrbPPxtTWZUc7SyNHzyf60eFOCPTTNhCeT4VYG/Odv96GKUgD7ZsGWXPS99ml6x+Z8QVQS5vkZzTnXBrRKRLJhMeyrhb8Wh2oamZOLMHbRwT5Qfn/mIGYl/++gyD5r4p6oJdXHJM+xmTaUQaqAv9feXBiVjbA9S4OmNI+sVBZ0aqMDm4wHEdwht4ETnIY0tzq/8qiC03odBWYAA";

const COLORS={PURPLE:"#762db3",BLUE:"#087fcf",GREEN:"#05ad58",RED:"#d62828",YELLOW:"#d7ad00",ORANGE:"#e67e22",WAVE1:"#35b51b",WAVE2:"#f5a000",WAVE3:"#a63db8",WAVE6:"#e05252",WAVE7:"#2f9e68"};
const normaliseHex=value=>{const raw=String(value||"").replace(/^#/,"").toUpperCase();const hex=raw.length===8?raw.slice(2):raw.length===6?raw:"";return /^[0-9A-F]{6}$/.test(hex)?"#"+hex:""};
const rgbFromHex=value=>{const hex=normaliseHex(value);return hex?{r:parseInt(hex.slice(1,3),16),g:parseInt(hex.slice(3,5),16),b:parseInt(hex.slice(5,7),16)}:null};
const colourStats=value=>{const rgb=rgbFromHex(value);if(!rgb)return null;const max=Math.max(rgb.r,rgb.g,rgb.b),min=Math.min(rgb.r,rgb.g,rgb.b),sat=max?((max-min)/max):0,luma=(.2126*rgb.r+.7152*rgb.g+.0722*rgb.b)/255;return{...rgb,sat,luma}};
const usefulWaveColour=value=>{const stats=colourStats(value);return !!stats&&stats.luma>=.12&&stats.luma<=.94};
const quantiseColour=value=>{const rgb=rgbFromHex(value);if(!rgb)return"";const q=n=>Math.max(0,Math.min(255,Math.round(n/16)*16));return "#"+[q(rgb.r),q(rgb.g),q(rgb.b)].map(n=>n.toString(16).padStart(2,"0")).join("").toUpperCase()};
const waveTextColour=value=>{const stats=colourStats(value);return stats&&stats.luma>.62?"#06130A":"#FFFFFF"};
const waveLabel=wave=>wave==="SAMEDAY"?"Sameday":/^WAVE\d+$/.test(wave)?`Wave ${wave.slice(4)}`:/^COLOR_[0-9A-F]{6}$/.test(wave)?`Detected ${wave.slice(6)}`:`${wave?.[0]||""}${String(wave||"").slice(1).toLowerCase()} Wave`;
const excelCellColour=cell=>normaliseHex(cell?.s?.fill?.fgColor?.rgb||cell?.s?.fill?.bgColor?.rgb);
const dominantColour=values=>{const counts=new Map();for(const raw of values||[]){const colour=normaliseHex(raw);if(!usefulWaveColour(colour))continue;counts.set(colour,(counts.get(colour)||0)+1)}return [...counts.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||""};
const excelRowColour=(sheet,rowIndex,range)=>{const colours=[];for(let col=range.s.c;col<=range.e.c;col++){const cell=sheet[XLSX.utils.encode_cell({r:rowIndex,c:col})];const colour=excelCellColour(cell);if(colour)colours.push(colour)}return dominantColour(colours)};
const colourForRows=(wave,rows)=>dominantColour((rows||[]).map(row=>row.sourceColour))||(/^COLOR_([0-9A-F]{6})$/.test(wave)?("#"+wave.slice(6)):COLORS[wave])||"#475569";
const clean=v=>String(v??"").trim();
const norm=v=>clean(v).toUpperCase().replace(/\s+/g," ");
const routeOf=c=>{const m=c.map(clean).join(" ").match(/\b(?:CA|CB|SA|AA)[_\s-]*A?[0-9O]{1,4}\b/i);return m?m[0].replace(/\s+/g,"_").replace(/O/g,"0").toUpperCase():""};
const timeOf=c=>{let t=c.map(clean).join(" ").toUpperCase().replace(/O/g,"0");const m=t.match(/\b(\d{1,2})\s*[:.]\s*(\d{2})\s*(AM|PM)?\b/i)||t.match(/\b(\d{1,2})(\d{2})\s*(AM|PM)\b/i);return m?`${m[1]}:${m[2]} ${m[3]||""}`.trim():""};
const stageOf=c=>{const t=c.map(clean).join(" ");const colour=t.match(/\b(PURPLE|BLUE|GREEN|RED|YELLOW|ORANGE)\s*[. -]?\s*(\d{1,2})\b/i);const base=t.match(/\bSTG\s*[-.]?\s*([A-Z])\b/i);if(colour)return `STG-${base?.[1]?.toUpperCase()||"A"} ${colour[1].toUpperCase()}.${colour[2]}`;const numbered=t.match(/\bSTG\s*[-.]?\s*([A-Z])\s*[. -]?\s*(\d{1,2})\b/i);if(numbered)return `STG-${numbered[1].toUpperCase()}.${numbered[2]}`;return base?`STG-${base[1].toUpperCase()}`:""};
const stageLoose=t=>{const s=clean(t).toUpperCase().replace(/\s+/g,"").replace(/O/g,"0");const m=s.match(/STG[-.]?([A-Z])[.-]?(\d{1,2})\b/);if(m)return `STG-${m[1]}.${m[2]}`;const w=s.match(/(PURPLE|BLUE|GREEN|RED|YELLOW|ORANGE)[.-]?(\d{1,2})\b/);return w?`STG-A ${w[1]}.${w[2]}`:""};
const waveOf=(stage,c,route="",explicitWave="",sourceColour="")=>{const waveText=norm(`${explicitWave} ${c.join(" ")}`);const numbered=waveText.match(/\bWAVE\s*([1-9]\d*)\b/);if(numbered)return `WAVE${numbered[1]}`;if(/^SA_/i.test(route))return "SAMEDAY";const named=Object.keys(COLORS).filter(x=>!/^WAVE/.test(x)).find(x=>norm(stage+" "+c.join(" ")).includes(x));if(named)return named;const detected=normaliseHex(sourceColour);if(detected)return `COLOR_${detected.slice(1)}`;return (()=>{
 const n=Number(clean(stage).match(/(?:\.|-|\s)(\d+)$/)?.[1]);
 if(!Number.isFinite(n))return "OTHER";
 if(n>=15&&n<=20)return "PURPLE";
 if(n>=1&&n<=14)return "BLUE";
 return "OTHER";
})()};
const companyLike=s=>/\b(DANUBE|COURIER|SERVICES|LIMITED|LTD|DCSL|DSP)\b/i.test(s);
const serviceLike=s=>/\b(REMOTE\s+DEBRIEF|NURSERY\s+ROUTE|RIDE\s+ALONG|IRONHIDE|STANDARD\s+PARCEL|LARGE\s+VAN|SMALL\s+VAN|SERVICE\s+TYPE)\b/i.test(String(s||""));
const tidyDriverName=value=>clean(value).replace(/\s*\/\s*/g," / ").replace(/\s{2,}/g," ").trim();
const nameIdentityKey=value=>{const parts=tidyDriverName(value).toUpperCase().replace(/[^A-Z0-9' -]/g," ").split(/\s+/).filter(Boolean);return parts.length?parts[0]+"|"+parts[parts.length-1]:""};
const uniqueDriverNames=values=>{const seen=new Set(),out=[];for(const raw of values){const value=tidyDriverName(raw);if(!value||serviceLike(value)||companyLike(value))continue;const key=nameIdentityKey(value)||norm(value);if(seen.has(key))continue;seen.add(key);out.push(value)}return out;};
const candidate=(c,route,time,stage)=>c.map(clean).find(x=>x&&x!==route&&x!==time&&x!==stage&&/[A-Za-z]/.test(x)&&!/^A[A-Z0-9]{8,}$/i.test(x)&&!companyLike(x)&&!serviceLike(x)&&!/STG|WAVE|ROUTE|DRIVER|TIME|LOCATION|STATION|SAMEDAY|PARCEL|VEHICLE/i.test(x)&&!/^(STANDARD|LARGE|SMALL)\b/i.test(x)&&!/^\d+$/.test(x))||"";
const toMinutes=v=>{const m=clean(v).match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);if(!m)return null;let h=+m[1],n=+m[2],a=(m[3]||"").toUpperCase();if(a==="PM"&&h<12)h+=12;if(a==="AM"&&h===12)h=0;return h*60+n};
const formatMinutes=n=>{n=(n+1440)%1440;let h=Math.floor(n/60),m=n%60,a=h>=12?"PM":"AM";return `${h%12||12}:${String(m).padStart(2,"0")} ${a}`};
const adjustTime=(v,delta)=>{const n=toMinutes(v);return n==null?clean(v):formatMinutes(n+delta)};
const deh1GateFallback=v=>{const n=toMinutes(v);if(n==null)return"";const m=(n-25+1440)%1440;return `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`};
async function workbookRows(file){const isTsv=/\.tsv$/i.test(file.name||"");const wb=isTsv?XLSX.read(await file.text(),{type:"string",FS:"\t"}):XLSX.read(await file.arrayBuffer(),{type:"array",cellStyles:true}),rows=[];for(const sheetName of wb.SheetNames){const sheet=wb.Sheets[sheetName],range=XLSX.utils.decode_range(sheet["!ref"]||"A1");XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:false}).forEach((cells,i)=>rows.push({sheet:sheetName,row:i+1,cells,rowColour:excelRowColour(sheet,range.s.r+i,range)}))}return rows}
// DZM1 Amazon matrix contains two independent route tables (B:I and M:T).
// Only DCSL rows are eligible; never infer a missing route's load time.
// DZM1 alternate Amazon dispatch format: three side-by-side launch-pad blocks
// A:D, F:I, K:N. Each block carries DSP, route, loading time, staging.
function dzm1YardSectionRows(rows){
 const states=new Map(),out=[];
 for(const row of rows){
  const c=row.cells||[];
  for(const [offset,pad,lane] of [[0,"A","E-G"],[6,"B","C-D"],[12,"C","A-B"]]){
   const key=(row.sheet||"Wave")+"|"+pad;
   const heading=clean(c[offset]);
   const match=heading.match(/^Wave\s+(\d+)\s*:\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
   if(match){states.set(key,{wave:"WAVE"+Number(match[1]),time:match[2].trim()});continue;}
   if(/^Launchpad\b|^DSP$/i.test(heading)){states.delete(key);continue;}
   const state=states.get(key),route=routeOf([c[offset+1]]),stage=clean(c[offset+4]);
   if(!state||!dcslDsp(heading)||!route||!/^STG[- ]?[A-Z]\.\d+$/i.test(stage))continue;
   out.push({...row,cells:[route,state.time,stage,state.wave,"DCSL"],directLoadTime:true,explicitWave:state.wave,launchPad:pad,holdingLane:lane,sourceY:row.row*3+offset/6,dcslHint:true});
  }
 }
 return out;
}
function dzm1ThreePadRows(rows){
 // Amazon exports may start each five-column launch-pad block at A/F/K or B/H/N.
 // Select the layout using actual DCSL route + time pairs, not merely route text.
 const layouts=[
  [{pad:"A",dsp:0,route:1,time:2,stage:3},{pad:"B",dsp:5,route:6,time:7,stage:8},{pad:"C",dsp:10,route:11,time:12,stage:13}],
  [{pad:"A",dsp:1,route:2,time:3,stage:4},{pad:"B",dsp:7,route:8,time:9,stage:10},{pad:"C",dsp:13,route:14,time:15,stage:16}]
 ];
 const score=pads=>rows.reduce((count,row)=>count+pads.filter(pad=>dcslDsp(row.cells?.[pad.dsp])&&routeOf([row.cells?.[pad.route]])&&timeOf([row.cells?.[pad.time]])).length,0);
 const pads=layouts.sort((a,b)=>score(b)-score(a))[0];
 const candidates=[];
 const allTimes=new Set();
 for(const row of rows){
  const c=row.cells||[];
  for(const pad of pads){
   const route=routeOf([c[pad.route]]),time=timeOf([c[pad.time]]);
   if(!route||!time)continue;
   const minutes=toMinutes(time);
   if(minutes==null)continue;
   allTimes.add(minutes);
   if(!dcslDsp(c[pad.dsp]))continue;
   candidates.push({row,route,time,minutes,pad:pad.pad,staging:clean(c[pad.stage])});
  }
 }
 if(!candidates.length)return[];
 const sorted=[...allTimes].sort((a,b)=>a-b);
 return candidates.map(({row,route,time,minutes,pad,staging})=>{
  const wave=String(sorted.indexOf(minutes)+1);
  return {...row,cells:[route,time,staging,wave,"DCSL"],
   directLoadTime:true,explicitWave:"WAVE"+wave,launchPad:pad,
   holdingLane:pad==="A"?"E-G":pad==="B"?"C-D":"A-B",
   sourceY:row.row,dcslHint:true};
 });
}
function dzm1WorkbookRows(rows){
 // Amazon has both a single B:I block and a two-block B:I / M:T export.
 // Wave and launch-pad headings are independently merged in each block.
 const blocks=[{offset:0,dsp:1,route:2,start:4,finish:5,holding:6,wave:7,stage:8},
  {offset:11,dsp:12,route:13,start:15,finish:16,holding:17,wave:18,stage:19}];
 const out=[],states=new Map();
 for(const row of rows){
  const c=row.cells||[],sheet=row.sheet||"Wave";
  for(const block of blocks){
   const key=sheet+"|"+block.offset,previous=states.get(key)||{wave:"",pad:""};
   const waveToken=clean(c[block.wave]).match(/^(?:WAVE\s*)?(\d{1,2})$/i);
   if(waveToken&&Number(waveToken[1])>0)previous.wave=String(Number(waveToken[1]));
   const pad=clean(c[block.offset]).toUpperCase();if(/^[ABC]$/.test(pad))previous.pad=pad;
   states.set(key,previous);
   if(!dcslDsp(c[block.dsp]))continue;
   const route=routeOf([c[block.route]]),start=timeOf([c[block.start]]),finish=timeOf([c[block.finish]]);
   if(!route||!start||!previous.wave)continue;
   out.push({...row,cells:[route,start,clean(c[block.stage]),previous.wave,"DCSL"],
    directLoadTime:true,explicitWave:"WAVE"+previous.wave,
    launchPad:previous.pad,holdingLane:clean(c[block.holding]),waveFinish:finish,
    sourceY:row.row*2+(block.offset?1:0),dcslHint:true});
  }
 }
 return out;
}
// DZM1 DCSL allocation exports: DSP | Route Code | Staging Loc | Wave Time.
// Wave Time is the actual loading time; derive wave numbers from unique clock
// times rather than requiring a separate Wave column.
function dzm1AllocationWorkbookRows(rows){
 const candidates=[],headersBySheet=new Map();
 for(const row of rows){
  const sheet=row.sheet||"Wave",cells=row.cells||[],names=cells.map(v=>norm(v).replace(/\s+/g," "));
  const indexOf=(...aliases)=>names.findIndex(v=>aliases.includes(v));
  const routeIndex=indexOf("ROUTE CODE","ROUTE ID"),timeIndex=indexOf("WAVE TIME","LOADING TIME");
  const stageIndex=indexOf("STAGING LOC","STAGING LOCATION","STAGING");
  const dspIndex=indexOf("DSP","DSP NAME");
  if(routeIndex>=0&&timeIndex>=0&&stageIndex>=0&&dspIndex>=0){
   headersBySheet.set(sheet,{route:routeIndex,time:timeIndex,stage:stageIndex,dsp:dspIndex});continue;
  }
  const h=headersBySheet.get(sheet);if(!h||!dcslDsp(cells[h.dsp]))continue;
  const route=routeOf([cells[h.route]]),time=timeOf([cells[h.time]]),stage=stageOf([cells[h.stage]])||stageLoose(cells[h.stage]);
  if(!route||!time||!stage)continue;
  const minutes=toMinutes(time);if(minutes==null)continue;
  candidates.push({row,route,time,stage,minutes});
 }
 const unique=[...new Set(candidates.map(c=>c.minutes))].sort((a,b)=>a-b);
 return candidates.map(({row,route,time,stage,minutes})=>{
  const wave="WAVE"+(unique.indexOf(minutes)+1);
  return {...row,cells:[route,time,stage,wave,"DCSL"],directLoadTime:true,
   explicitWave:wave,sourceY:row.row,dcslHint:true};
 });
}
function parseDls4PastedRows(text){
   const source=String(text||"").split(/\r?\n/),records=[],invalid=[],seen=new Set();
   for(let index=0;index<source.length;index++){
     const line=source[index].trim();
     if(!line)continue;
     const columns=line.split(line.includes("|")?"|":/\t/).map(v=>v.trim());
     if(!dcslDsp(columns[0]))continue;
     const code=routeOf([columns[1]||""]);
     const time=timeOf([columns[3]||""]);
     const stage=stageOf([columns[4]||""])||stageLoose(columns[4]||"");
     if(!code||!time||!stage){invalid.push(index+1);continue}
     const key=norm(code);
     if(seen.has(key)){invalid.push(index+1);continue}
     seen.add(key);
     records.push({cells:["DCSL",code,columns[2]||"",time,stage,columns[5]||""],sheet:"DLS4 Pasted Wave",row:index+1,sourceY:index+1});
   }
   return {records,invalid};
}

// DLS4 wave allocation exported as TSV/XLSX: DSP, Route Code, Wave (load clock), Staging Location.
function dls4AllocationRows(rows){
 // Accept both headed exports and Amazon's headerless six-column TSV:
 // DSP | Route Code | Service Type | Loading Time | Staging | Parcel Count.
 const headers=new Map(),found=[];
 for(const row of rows){
  const sheet=row.sheet||"Wave",c=row.cells||[],names=c.map(v=>norm(v).replace(/\s+/g," "));
  const at=(...options)=>names.findIndex(v=>options.includes(v));
  const route=at("ROUTE CODE","ROUTE ID"),wave=at("WAVE","WAVE TIME","LOADING TIME"),
   staging=at("STAGING LOCATION","STAGING LOC","STAGING"),dsp=at("DSP","DSP NAME");
  if(route>=0&&wave>=0&&staging>=0&&dsp>=0){headers.set(sheet,{route,wave,staging,dsp});continue}
  const h=headers.get(sheet);
  const headerless=!h&&c.length>=5&&dcslDsp(c[0])&&routeOf([c[1]])&&timeOf([c[3]]);
  if(!h&&!headerless)continue;
  const dspValue=headerless?c[0]:c[h.dsp];
  if(!dcslDsp(dspValue))continue;
  const code=routeOf([headerless?c[1]:c[h.route]]),time=timeOf([headerless?c[3]:c[h.wave]]),
   rawStage=headerless?c[4]:c[h.staging],
   stage=stageOf([rawStage])||stageLoose(rawStage),minutes=toMinutes(time);
  if(code&&time&&stage&&minutes!=null)found.push({row,code,time,stage,minutes});
 }
 const uniqueTimes=[...new Set(found.map(item=>item.minutes))].sort((a,b)=>a-b);
 return found.map(({row,code,time,stage,minutes})=>{
  const wave="WAVE"+(uniqueTimes.indexOf(minutes)+1);
  return {...row,cells:[code,time,stage,wave,"DCSL"],
   directLoadTime:true,explicitWave:wave,
   sourceY:row.row,dcslHint:true};
 });
}
// DCSL-specific spreadsheets can have a conventional header table instead of
// the Amazon matrix. Read named columns; never infer a load time from parking.
function dzm1HeaderWorkbookRows(rows){
 const out=[],stateBySheet=new Map();
 for(const row of rows){
  const cells=row.cells||[],sheet=row.sheet||"Wave",state=stateBySheet.get(sheet)||{headers:null,wave:"",dsp:"",groupLoad:""};
  const names=cells.map(v=>norm(v).replace(/\s+/g," "));
  const routeIndex=names.findIndex(v=>/^(?:ROUTE|ROUTE CODE|ROUTE ID|ROUTE NUMBER|ROUTE NO\.?)/.test(v));
  const loadIndex=names.findIndex(v=>/^(?:LOAD(?:ING)?(?: TIME)?|LOADING \(STAGING LANE\)|TIME)$/.test(v));
  if(routeIndex>=0&&loadIndex>=0){
   state.headers={route:routeIndex,load:loadIndex,
    dsp:names.findIndex(v=>/^(?:DSP|DSP NAME|COMPANY|CONTRACTOR)$/.test(v)),
    wave:names.findIndex(v=>/^WAVE(?: NUMBER| NO\.?| ID)?$/.test(v)),
    staging:names.findIndex(v=>/^STAGING(?: LOCATION| LANE)?$/.test(v)),
    holding:names.findIndex(v=>/^HOLDING(?: LANE| LOCATION| \(0 FLOOR\))?$/.test(v)),
    pad:names.findIndex(v=>/^LAUNCH PAD$/.test(v))};
   state.dsp="";state.groupLoad="";stateBySheet.set(sheet,state);continue;
  }
  const waveText=cells.map(clean).find(v=>/^WAVE\s*([1-9]\d?)$/i.test(v));
  if(waveText){const wave=String(Number(waveText.match(/\d+/)[0]));if(state.wave!==wave)state.groupLoad="";state.wave=wave}
  const h=state.headers;
  if(!h){stateBySheet.set(sheet,state);continue}
  const route=routeOf([cells[h.route]]),load=timeOf([cells[h.load]]);
  if(h.dsp>=0&&clean(cells[h.dsp])){state.dsp=clean(cells[h.dsp]);if(!dcslDsp(state.dsp))state.groupLoad=""}
  const dsp=h.dsp>=0?state.dsp:"DCSL";
  const rowWave=h.wave>=0?clean(cells[h.wave]).match(/^(?:WAVE\s*)?(\d{1,2})$/i):null;
  if(rowWave&&Number(rowWave[1])>0){const wave=String(Number(rowWave[1]));if(state.wave!==wave)state.groupLoad="";state.wave=wave}
  if(load&&dcslDsp(dsp))state.groupLoad=load;
  const resolvedLoad=load||state.groupLoad;
  stateBySheet.set(sheet,state);
  if(!dcslDsp(dsp)||!route||!resolvedLoad||!state.wave)continue;
  out.push({...row,cells:[route,resolvedLoad,h.staging>=0?clean(cells[h.staging]):"",state.wave,"DCSL"],
   directLoadTime:true,explicitWave:"WAVE"+state.wave,
   launchPad:h.pad>=0?clean(cells[h.pad]).toUpperCase():"",
   holdingLane:h.holding>=0?clean(cells[h.holding]):"",
   sourceY:row.row,dcslHint:true});
 }
 return out;
}
// DZM1's DCSL-only weekly sheet lists loading time once in each section title:
// "Wave 4 - 11:45 AM - Launchpad A (Holding Lane E-G) - 17 routes".
// Subsequent Route Code / Bags / OVs / Staging rows inherit only that explicit
// wave context; no loading time is guessed from the Route Plan.
function dzm1DCSLSectionRows(rows){
 const dcslSheets=new Set(rows.filter(row=>row.row<=5&&(row.cells||[]).some(cell=>/\bWAVE\s+PLAN\b.*\bDCSL\b/i.test(clean(cell)))).map(row=>row.sheet||"Wave"));
 const contexts=new Map(),out=[];
 for(const row of rows){
  const sheet=row.sheet||"Wave";if(!dcslSheets.has(sheet))continue;
  const cells=row.cells||[],title=clean(cells[0]);
  const heading=title.match(/\bWAVE\s+([1-9]\d*)\s*[-–—]\s*(\d{1,2}[:.]\d{2}\s*(?:AM|PM)?)\b/i);
  if(heading){
   const load=timeOf([heading[2]]),pad=title.match(/\bLAUNCH\s*PAD\s*([A-C])\b/i),holding=title.match(/\bHOLDING\s+LANE\s+([A-Z])\s*[-–]\s*([A-Z])\b/i);
   contexts.set(sheet,load?{wave:"WAVE"+Number(heading[1]),time:load,pad:pad?.[1]?.toUpperCase()||"",holding:holding?holding[1].toUpperCase()+"-"+holding[2].toUpperCase():""}:null);
   continue;
  }
  const context=contexts.get(sheet),route=routeOf([cells[0]]),stage=clean(cells[3]||cells[2]);
  if(!context||!route||!stageLoose(stage)&&!stageOf([stage]))continue;
  out.push({...row,cells:[route,context.time,stage,context.wave,"DCSL"],
   directLoadTime:true,explicitWave:context.wave,launchPad:context.pad,
   holdingLane:context.holding,sourceY:row.row,dcslHint:true});
 }
 return out;
}
async function imageCanvas(file){const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("Canvas unavailable");if(typeof createImageBitmap==="function"){const bitmap=await createImageBitmap(file);canvas.width=bitmap.width;canvas.height=bitmap.height;ctx.drawImage(bitmap,0,0);bitmap.close?.();return{ctx,width:canvas.width,height:canvas.height}}const url=URL.createObjectURL(file);try{const img=await new Promise((resolve,reject)=>{const node=new Image();node.onload=()=>resolve(node);node.onerror=reject;node.src=url});canvas.width=img.naturalWidth||img.width;canvas.height=img.naturalHeight||img.height;ctx.drawImage(img,0,0);return{ctx,width:canvas.width,height:canvas.height}}finally{URL.revokeObjectURL(url)}}
function sampledRowColour(ctx,width,height,bbox){if(!ctx||!bbox||!width||!height)return"";const center=Math.max(0,Math.min(height-1,Math.round((bbox.y0+bbox.y1)/2))),rowHeight=Math.max(2,Math.round((bbox.y1-bbox.y0)/2)),ys=[center,Math.max(0,center-rowHeight),Math.min(height-1,center+rowHeight)],step=Math.max(3,Math.floor(width/220)),colours=[];for(const y of ys){let data;try{data=ctx.getImageData(0,y,width,1).data}catch{return""}for(let x=Math.floor(width*.03);x<Math.floor(width*.97);x+=step){const i=x*4,r=data[i],g=data[i+1],b=data[i+2],a=data[i+3];if(a<180)continue;const max=Math.max(r,g,b),min=Math.min(r,g,b),sat=max?((max-min)/max):0,luma=(.2126*r+.7152*g+.0722*b)/255;if(luma<.12||luma>.94)continue;colours.push(quantiseColour("#"+[r,g,b].map(n=>n.toString(16).padStart(2,"0")).join("")))}}return dominantColour(colours)}
function ocrRouteColours(blocks,ctx,width,height){const out=new Map();for(const block of blocks||[])for(const paragraph of block?.paragraphs||[])for(const line of paragraph?.lines||[]){const route=routeOf([line?.text||""]);if(!route)continue;const colour=sampledRowColour(ctx,width,height,line?.bbox);if(colour)out.set(norm(route),colour)}return out}
const dcslDsp=s=>/\b(?:DCSL|DANUBE\s+COURIER\s+SERVICES\s+LTD)\b/i.test(String(s||""));
const dcslOcrLabel=s=>clean(s).toUpperCase().replace(/5/g,"S").replace(/[1I|]/g,"L").replace(/[^A-Z]/g,"")==="DCSL";
const deh1RouteOf=values=>{
 const text=(values||[]).map(clean).join(" ").toUpperCase().replace(/C4/g,"CA").replace(/S4/g,"SA").replace(/\bC\s+A\b/g,"CA").replace(/\bS\s+A\b/g,"SA");
 const m=text.match(/(?:CA|SA)[_\s-]*A?[_\s-]*[0-9OQDILSAZGTB]{2,4}/i);if(!m)return"";
 const raw=m[0].replace(/\s+/g,"_").replace(/-+/g,"_").toUpperCase(),prefix=raw.startsWith("SA")?"SA":"CA";
 const digits=raw.replace(/^(?:CA|SA)_?A?_?/,"").replace(/[OQD]/g,"0").replace(/[IL]/g,"1").replace(/Z/g,"2").replace(/E/g,"3").replace(/A/g,"4").replace(/S/g,"5").replace(/G/g,"6").replace(/T/g,"7").replace(/B/g,"8").replace(/\D/g,"");
 return digits?prefix+"_A"+digits:"";
};
const deh1Time=value=>{const m=clean(value).toUpperCase().replace(/O/g,"0").match(/\b(\d{1,2})\s*[:.]\s*(\d{2})\b/);return m?m[1]+":"+m[2]:""};
const bboxX=b=>b?((Number(b.x0)||0)+(Number(b.x1)||0))/2:0;
const bboxY=b=>b?((Number(b.y0)||0)+(Number(b.y1)||0))/2:0;
const bboxH=b=>b?Math.max(1,(Number(b.y1)||0)-(Number(b.y0)||0)):1;
const nearestByX=(items,x)=>items.reduce((best,item)=>!best||Math.abs(item.x-x)<Math.abs(best.x-x)?item:best,null);

async function deh1RawCanvas(file){
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
 let source=null;
 if(typeof createImageBitmap==="function"){source=await createImageBitmap(file);canvas.width=source.width;canvas.height=source.height;ctx.drawImage(source,0,0);source.close?.()}
 else{const url=URL.createObjectURL(file);try{source=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url});canvas.width=source.naturalWidth||source.width;canvas.height=source.naturalHeight||source.height;ctx.drawImage(source,0,0)}finally{URL.revokeObjectURL(url)}}
 return canvas;
}
const deh1GreenLeftOf=(canvas,bbox)=>{
 if(!canvas||!bbox)return false;
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return false;
 const h=Math.max(1,(Number(bbox.y1)||0)-(Number(bbox.y0)||0)),right=Math.max(0,Math.floor(Number(bbox.x0)||0)-2),width=Math.min(right,Math.max(46,Math.min(95,Math.round(h*6))));
 const left=Math.max(0,right-width),top=Math.max(0,Math.floor((Number(bbox.y0)||0)+h*.08)),bottom=Math.min(canvas.height,Math.ceil((Number(bbox.y1)||0)-h*.08));
 if(right<=left||bottom<=top)return false;
 let image;try{image=ctx.getImageData(left,top,right-left,bottom-top)}catch{return false}
 let green=0,total=0;for(let i=0;i<image.data.length;i+=4){const r=image.data[i],g=image.data[i+1],b=image.data[i+2];total++;if(g>=90&&g-r>=35&&g-b>=20)green++}
 return total>0&&green/total>=.08;
};
const deh1RouteDistance=(a,b)=>{
 const ad=(clean(a).match(/(\d+)$/)||[])[1]||"",bd=(clean(b).match(/(\d+)$/)||[])[1]||"";if(!ad||ad.length!==bd.length)return 99;
 let d=0;for(let i=0;i<ad.length;i++)if(ad[i]!==bd[i])d++;return d;
};

const deh1WordKey=word=>{const b=word?.bbox||{};return [Math.round(Number(b.x0)||0),Math.round(Number(b.y0)||0),Math.round(Number(b.x1)||0),Math.round(Number(b.y1)||0)].join(":")};
const deh1WaveNumberToken=value=>{
 const raw=clean(value).toUpperCase().replace(/O/g,"0").replace(/[IL|]/g,"1").replace(/[^0-9]/g,"");
 if(!/^\d{1,2}$/.test(raw))return"";
 const n=Number(raw);return n>=1&&n<=30?String(n):"";
};
const deh1LaunchPadToken=value=>{
 const raw=clean(value).toUpperCase().replace(/O/g,"0").replace(/[IL|]/g,"1").replace(/[^0-9]/g,"");
 if(!/^\d$/.test(raw))return"";
 const n=Number(raw);return n>=1&&n<=8?String(n):"";
};
const normaliseDeh1Headers=headers=>{
 const sorted=[...(headers||[])].sort((a,b)=>a.x-b.x);
 if(sorted.length<2)return sorted;
 const nums=sorted.map(h=>Number(String(h.wave||"").replace(/\D/g,""))),mins=sorted.map(h=>toMinutes(h.time));
 if(nums.some(n=>!Number.isFinite(n))||mins.some(n=>n==null))return sorted;
 const chronological=mins.every((n,i)=>i===0||(n>mins[i-1]&&n-mins[i-1]<=45));
 const consecutive=nums.every((n,i)=>i===0||n===nums[i-1]+1);
 if(!chronological||consecutive)return sorted;
 const last=nums[nums.length-1],start=last-sorted.length+1;
 if(start<1)return sorted;
 return sorted.map((h,i)=>({...h,wave:"WAVE"+(start+i)}));
};
const deh1OcrWords=data=>{
 const words=[];
 for(const block of data?.blocks||[])for(const paragraph of block?.paragraphs||[])for(const line of paragraph?.lines||[]){
   for(const word of line?.words||[]){const text=clean(word?.text);if(text)words.push({text,bbox:word?.bbox,x:bboxX(word?.bbox),y:bboxY(word?.bbox),h:bboxH(word?.bbox)})}
 }
 return words;
};
const deh1WaveAnchors=words=>{
 const anchors=[];
 for(const word of words){
   if(!/^WAVE/i.test(word.text))continue;
   const embedded=deh1WaveNumberToken(word.text.replace(/^WAVE/i,""));
   const band=words.filter(w=>w.x>word.x&&w.x-word.x<Math.max(120,word.h*12)&&Math.abs(w.y-word.y)<=Math.max(16,word.h*1.6)).sort((a,b)=>a.x-b.x);
   const numberWord=band.find(w=>!deh1Time(w.text)&&deh1WaveNumberToken(w.text));
   const timeWord=band.find(w=>deh1Time(w.text));
   anchors.push({word,numberWord,number:embedded||deh1WaveNumberToken(numberWord?.text),timeWord});
 }
 return anchors;
};
function deh1NumberCrop(canvas,bbox,threshold=null){
 if(!canvas||!bbox)return null;
 const h=Math.max(1,(Number(bbox.y1)||0)-(Number(bbox.y0)||0)),pad=Math.max(2,Math.round(h*.45));
 const left=Math.max(0,Math.floor((Number(bbox.x0)||0)-pad)),top=Math.max(0,Math.floor((Number(bbox.y0)||0)-pad));
 const right=Math.min(canvas.width,Math.ceil((Number(bbox.x1)||0)+pad)),bottom=Math.min(canvas.height,Math.ceil((Number(bbox.y1)||0)+pad));
 if(right<=left||bottom<=top)return null;
 const scale=6,out=document.createElement("canvas"),ctx=out.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
 out.width=(right-left)*scale;out.height=(bottom-top)*scale;ctx.imageSmoothingEnabled=false;ctx.drawImage(canvas,left,top,right-left,bottom-top,0,0,out.width,out.height);
 if(threshold!=null){const img=ctx.getImageData(0,0,out.width,out.height),d=img.data;for(let i=0;i<d.length;i+=4){const gray=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2],v=gray<threshold?0:255;d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=255}ctx.putImageData(img,0,0)}
 return out;
}
async function deh1RefinedWaveNumbers(worker,rawCanvas,data){
 const words=deh1OcrWords(data),anchors=deh1WaveAnchors(words),overrides=new Map();
 try{await worker.setParameters({tessedit_pageseg_mode:"8",tessedit_char_whitelist:"0123456789"})}catch{}
 for(const anchor of anchors.slice(0,12)){
   if(!anchor.numberWord?.bbox)continue;
   const votes=[];
   for(const threshold of [null,175]){
     const crop=deh1NumberCrop(rawCanvas,anchor.numberWord.bbox,threshold);if(!crop)continue;
     try{const {data:digitData}=await worker.recognize(crop,{}, {text:true});const n=deh1WaveNumberToken(digitData?.text);if(n)votes.push(n)}catch{}
   }
   if(!votes.length)continue;
   const counts=new Map();for(const n of votes)counts.set(n,(counts.get(n)||0)+1);
   let best=[...counts.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||"";
   const b=anchor.numberWord.bbox,ratio=((Number(b.x1)||0)-(Number(b.x0)||0))/Math.max(1,(Number(b.y1)||0)-(Number(b.y0)||0));
   const single=votes.find(n=>n.length===1),double=votes.find(n=>n.length===2);
   if(single&&double)best=ratio<.9?single:double;
   if(best)overrides.set(deh1WordKey(anchor.word),best);
 }
 return overrides;
}

function deh1RowsFromOcr(data,colourCanvas,waveNumberOverrides=new Map()){
 const words=deh1OcrWords(data),anchors=deh1WaveAnchors(words),rawHeaders=[],times=[];
 for(const word of words){const t=deh1Time(word.text);if(t)times.push({time:t,x:word.x,y:word.y})}
 for(const anchor of anchors){
   const number=waveNumberOverrides.get(deh1WordKey(anchor.word))||anchor.number;
   const load=anchor.timeWord?deh1Time(anchor.timeWord.text):"";
   if(number&&load)rawHeaders.push({wave:"WAVE"+number,time:load,x:(anchor.word.x+(anchor.timeWord?.x||anchor.word.x))/2,y:anchor.word.y});
 }
 const uniqueHeaders=[];for(const header of rawHeaders){if(!uniqueHeaders.some(h=>h.time===header.time&&Math.abs(h.x-header.x)<90))uniqueHeaders.push(header)}
 const headers=normaliseDeh1Headers(uniqueHeaders);
 if(!headers.length)return[];
 const gateFor=header=>{
   const candidates=times.filter(t=>t.y<header.y-8&&Math.abs(t.x-header.x)<Math.max(220,header.x*.7)).sort((a,b)=>Math.abs(a.x-header.x)-Math.abs(b.x-header.x)||Math.abs(a.y-header.y)-Math.abs(b.y-header.y));
   return candidates[0]?.time||"";
 };
 const launchPadBetween=(left,right)=>{
   if(!right)return"";
   const minX=left?.x??Math.max(0,right.x-120),maxX=right.x,rowTol=Math.max(7,right.h*.72);
   const candidates=words.filter(w=>w.x>minX&&w.x<maxX&&Math.abs(w.y-right.y)<=rowTol&&deh1LaunchPadToken(w.text)).sort((a,b)=>Math.abs(a.y-right.y)-Math.abs(b.y-right.y)||(right.x-a.x)-(right.x-b.x));
   return deh1LaunchPadToken(candidates[0]?.text);
 };
 const out=[];
 const pushRoute=(route,anchor,dcslHint=false,launchPad="",sourceY=null)=>{
   if(!route||!anchor)return;
   const header=nearestByX(headers,anchor.x);if(!header)return;
   out.push({sheet:"Image",row:out.length+1,cells:[route,header.time,header.wave,dcslHint?"DCSL":""],directLoadTime:true,explicitWave:header.wave,gateTime:gateFor(header),dcslHint:Boolean(dcslHint),launchPad:deh1LaunchPadToken(launchPad),sourceY:sourceY??anchor.y??null});
 };
 for(const word of words){
   let route=deh1RouteOf([word.text]),hint=deh1GreenLeftOf(colourCanvas,word.bbox);
   if(!route&&hint){
     const numeric=clean(word.text).replace(/[OQD]/g,"0").replace(/[IL|]/g,"1").replace(/Z/g,"2").replace(/E/g,"3").replace(/A/g,"4").replace(/S/g,"5").replace(/G/g,"6").replace(/T/g,"7").replace(/B/g,"8");
     if(/^\d{2,4}$/.test(numeric))route="CA_A"+numeric;
   }
   if(!route)continue;
   const dcslWord=words.filter(w=>dcslOcrLabel(w.text)&&w.x<word.x&&word.x-w.x<260&&Math.abs(w.y-word.y)<=Math.max(10,word.h*.9)).sort((a,b)=>b.x-a.x)[0];
   if(dcslWord)hint=true;
   const launchPad=launchPadBetween(dcslWord,word)||launchPadBetween(null,word);
   pushRoute(route,word,hint,launchPad,word.y);
 }
 for(const word of words){
   if(!dcslOcrLabel(word.text))continue;
   const band=words.filter(w=>w.x>word.x&&w.x-word.x<420&&Math.abs(w.y-word.y)<=Math.max(28,word.h*2.2)).sort((a,b)=>a.x-b.x);
   const padWord=band.find(w=>deh1LaunchPadToken(w.text)),launchPad=deh1LaunchPadToken(padWord?.text);
   const routeBand=padWord?band.filter(w=>w.x>padWord.x):band;
   let route="",anchor=null;
   for(let i=0;i<routeBand.length;i++){route=deh1RouteOf(routeBand.slice(i,i+5).map(w=>w.text));if(route){anchor=routeBand[i];break}}
   if(route)pushRoute(route,anchor||word,true,launchPad,word.y);
 }
 const merged=new Map();
 for(const row of out){
   const key=norm(row.cells[0])+"|"+row.explicitWave,prev=merged.get(key);
   if(!prev){merged.set(key,row);continue}
   merged.set(key,{...prev,launchPad:prev.launchPad||row.launchPad,dcslHint:prev.dcslHint||row.dcslHint,sourceY:prev.sourceY??row.sourceY});
 }
 const all=[...merged.values()],byWave=new Map();
 for(const row of all){const key=row.explicitWave+"|"+row.cells[1],arr=byWave.get(key)||[];arr.push(row);byWave.set(key,arr)}
 const normalised=[];
 for(const rows of byWave.values()){
   const ordered=[...rows].sort((a,b)=>(a.sourceY??999999)-(b.sourceY??999999)),starts=new Map();
   ordered.forEach((row,i)=>{const pad=Number(row.launchPad);if(pad>=1&&pad<=8){const start=((pad-1-(i%8))+80)%8+1;starts.set(start,(starts.get(start)||0)+1)}});
   const startPad=[...starts.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||1;
   ordered.forEach((row,i)=>normalised.push({...row,launchPad:String(((startPad-1+i)%8)+1)}));
 }
 return normalised.sort((a,b)=>(a.sourceY??999999)-(b.sourceY??999999));
}

const deh1ConsecutiveGroups=values=>{
 const out=[];if(!values?.length)return out;let start=values[0],prev=values[0];
 for(const value of values.slice(1)){if(value<=prev+1){prev=value;continue}out.push([start,prev]);start=prev=value}
 out.push([start,prev]);return out;
};
function deh1GridStructure(canvas,headerCount){
 if(!canvas||headerCount<1)return null;
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
 const {width,height}=canvas,image=ctx.getImageData(0,0,width,height).data,dark=(x,y)=>{const i=(y*width+x)*4;return image[i]<85&&image[i+1]<85&&image[i+2]<85};
 const horizontal=[];
 for(let y=Math.floor(height*.24);y<height;y++){let count=0;for(let x=0;x<width;x++)if(dark(x,y))count++;if(count>width*.55)horizontal.push(y)}
 const hGroups=deh1ConsecutiveGroups(horizontal),hLines=hGroups.map(([a])=>a);
 let best=[];
 for(let i=0;i<hLines.length;i++){const run=[hLines[i]];for(let j=i+1;j<hLines.length;j++){const gap=hLines[j]-run[run.length-1];if(gap>=14&&gap<=32)run.push(hLines[j]);else if(gap>32)break}if(run.length>best.length)best=run}
 if(best.length<6)return null;
 const top=best[0],bottom=best[best.length-1],bodyHeight=Math.max(1,bottom-top),vertical=[];
 for(let x=0;x<width;x++){let count=0;for(let y=top;y<=bottom;y++)if(dark(x,y))count++;if(count>bodyHeight*.55)vertical.push(x)}
 const xGroups=deh1ConsecutiveGroups(vertical),xLines=xGroups.map(([a,b])=>Math.round((a+b)/2)).filter(x=>x>=0&&x<width);
 if(xLines.length&&xLines[0]>6)xLines.unshift(0);
 if(!xLines.length||width-1-xLines[xLines.length-1]>20)xLines.push(width-1);
 if(xLines.length<4)return null;
 let chosen=null,score=Infinity;
 for(let start=0;start<xLines.length;start++){
   const need=headerCount*3+1,end=start+need;if(end>xLines.length)break;
   const candidate=xLines.slice(start,end),widths=candidate.slice(1).map((x,i)=>x-candidate[i]);
   if(widths.some(v=>v<12||v>Math.max(220,width*.6)))continue;
   let s=0;for(let i=0;i<headerCount;i++){const a=candidate[i*3],b=candidate[i*3+3];s+=Math.abs((b-a)-width/headerCount)}
   if(s<score){score=s;chosen=candidate}
 }
 if(!chosen&&xLines.length>=headerCount*3+1)chosen=xLines.slice(0,headerCount*3+1);
 if(!chosen)return null;
 const blocks=[];for(let i=0;i<headerCount;i++)blocks.push([chosen[i*3],chosen[i*3+1],chosen[i*3+2],chosen[i*3+3]]);
 return{rowLines:best,blocks};
}
const deh1InkRatio=(canvas,x0,x1,y0,y1)=>{
 const ctx=canvas?.getContext("2d",{willReadFrequently:true});if(!ctx||x1<=x0||y1<=y0)return 0;
 let image;try{image=ctx.getImageData(Math.max(0,Math.floor(x0)),Math.max(0,Math.floor(y0)),Math.max(1,Math.floor(x1-x0)),Math.max(1,Math.floor(y1-y0)))}catch{return 0}
 let dark=0,total=0;for(let i=0;i<image.data.length;i+=4){total++;if(image.data[i]<145&&image.data[i+1]<145&&image.data[i+2]<145)dark++}
 return total?dark/total:0;
};
function deh1RouteComposite(canvas,block,rowLines){
 const [, ,routeLeft,routeRight]=block,rowIndexes=[];
 for(let i=0;i<rowLines.length-1;i++){
   const y0=rowLines[i]+2,y1=rowLines[i+1]-2;
   if(deh1InkRatio(canvas,routeLeft+2,routeRight-2,y0,y1)>.012)rowIndexes.push(i);
 }
 if(!rowIndexes.length)return null;
 const scale=4,rowHeight=74,width=Math.max(260,Math.round((routeRight-routeLeft-4)*scale)),out=document.createElement("canvas"),ctx=out.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
 out.width=width;out.height=rowIndexes.length*rowHeight;ctx.fillStyle="#fff";ctx.fillRect(0,0,out.width,out.height);ctx.imageSmoothingEnabled=false;
 rowIndexes.forEach((rowIndex,i)=>{const y0=rowLines[rowIndex]+2,y1=rowLines[rowIndex+1]-2,srcW=Math.max(1,routeRight-routeLeft-4),srcH=Math.max(1,y1-y0),destH=Math.min(58,rowHeight-10),destW=Math.min(out.width-8,Math.round(srcW*(destH/srcH)));ctx.drawImage(canvas,routeLeft+2,y0,srcW,srcH,4,i*rowHeight+6,destW,destH)});
 const img=ctx.getImageData(0,0,out.width,out.height),d=img.data;for(let i=0;i<d.length;i+=4){const gray=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2],v=gray<180?0:255;d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=255}ctx.putImageData(img,0,0);
 return{canvas:out,rowIndexes};
}
async function deh1GridImageRows(worker,rawCanvas,sparse){
 const words=deh1OcrWords(sparse),anchors=deh1WaveAnchors(words),rawHeaders=[],times=[];
 for(const word of words){const t=deh1Time(word.text);if(t)times.push({time:t,x:word.x,y:word.y})}
 for(const anchor of anchors){const number=anchor.number,load=anchor.timeWord?deh1Time(anchor.timeWord.text):"";if(number&&load)rawHeaders.push({wave:"WAVE"+number,time:load,x:(anchor.word.x+(anchor.timeWord?.x||anchor.word.x))/2,y:anchor.word.y})}
 const unique=[];for(const header of rawHeaders){if(!unique.some(h=>h.time===header.time&&Math.abs(h.x-header.x)<90))unique.push(header)}
 const headers=normaliseDeh1Headers(unique);if(!headers.length)return[];
 const grid=deh1GridStructure(rawCanvas,headers.length);if(!grid)return[];
 const sortedHeaders=[...headers].sort((a,b)=>a.x-b.x),rows=[];
 const gateFor=header=>{const candidates=times.filter(t=>t.y<header.y-12&&Math.abs(t.x-header.x)<Math.max(180,rawCanvas.width/headers.length*.7)&&t.time!==header.time).sort((a,b)=>Math.abs(a.x-header.x)-Math.abs(b.x-header.x)||Math.abs(a.y-header.y)-Math.abs(b.y-header.y));return candidates[0]?.time||adjustTime(header.time,-25)};
 try{await worker.setParameters({tessedit_pageseg_mode:"6",tessedit_char_whitelist:"CA_0123456789",preserve_interword_spaces:"1"})}catch{}
 for(let blockIndex=0;blockIndex<Math.min(grid.blocks.length,sortedHeaders.length);blockIndex++){
   const block=grid.blocks[blockIndex],header=sortedHeaders[blockIndex],composite=deh1RouteComposite(rawCanvas,block,grid.rowLines);if(!composite)continue;
   const {data}=await worker.recognize(composite.canvas,{}, {text:true});
   let lines=String(data?.text||"").split(/\r?\n/).map(clean).filter(Boolean);
   if(lines.length!==composite.rowIndexes.length){
     lines=[];try{await worker.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:"CA_0123456789"})}catch{}
     for(const rowIndex of composite.rowIndexes){const y0=grid.rowLines[rowIndex]+2,y1=grid.rowLines[rowIndex+1]-2,routeLeft=block[2]+2,routeRight=block[3]-2,crop=document.createElement("canvas"),ctx=crop.getContext("2d",{willReadFrequently:true});if(!ctx){lines.push("");continue}crop.width=Math.max(280,(routeRight-routeLeft)*5);crop.height=90;ctx.fillStyle="#fff";ctx.fillRect(0,0,crop.width,crop.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(rawCanvas,routeLeft,y0,routeRight-routeLeft,Math.max(1,y1-y0),4,8,crop.width-8,crop.height-16);try{const single=await worker.recognize(crop,{}, {text:true});lines.push(clean(single.data?.text||""))}catch{lines.push("")}}
     try{await worker.setParameters({tessedit_pageseg_mode:"6",tessedit_char_whitelist:"CA_0123456789",preserve_interword_spaces:"1"})}catch{}
   }
   composite.rowIndexes.forEach((rowIndex,i)=>{const raw=lines[i]||"",route=deh1RouteOf([raw]);if(!route)return;rows.push({sheet:"Image",row:rowIndex+1,cells:[route,header.time,header.wave,""],directLoadTime:true,explicitWave:header.wave,gateTime:gateFor(header),launchPad:String((rowIndex%8)+1),sourceY:(grid.rowLines[rowIndex]+grid.rowLines[rowIndex+1])/2,gridCandidate:true,ocrRouteRaw:raw})});
 }
 return rows;
}

function deh1ScreenshotRowsFromOcr(data){
 const lines=String(data?.text||"").split(/\r?\n/).map(clean).filter(Boolean);
 if(!lines.length)return[];
 const header=lines.find(line=>/W[A4]V[E3]/i.test(line)&&deh1Time(line))||lines.find(line=>/W[A4]V[E3]/i.test(line))||"";
 const waveMatch=header.toUpperCase().replace(/[IL|]/g,"1").match(/W[A4]V[E3]\s*[-:]?\s*([1-9]\d*)/i);
 const headerWave=waveMatch?"WAVE"+Number(waveMatch[1]):"";
 const loadTime=timeOf([header])||deh1Time(header);
 if(!headerWave||!loadTime)return[];
 const rows=[],seen=new Set();
 for(const [index,line] of lines.entries()){
   // Amazon's web table font can OCR the final 7 as '/'. Correct that only in
   // this clean screenshot fallback; exact Route Plan matching still decides
   // whether the route is accepted.
   const route=deh1RouteOf([line.replace(/\//g,"7")]);
   if(!route)continue;
   const rowWaveMatch=line.toUpperCase().replace(/[IL|]/g,"1").match(/\bW\s*([1-9]\d*)\b/);
   const explicitWave=rowWaveMatch?"WAVE"+Number(rowWaveMatch[1]):headerWave;
   const key=norm(route)+"|"+explicitWave;if(seen.has(key))continue;seen.add(key);
   const staging=stageOf([line])||stageLoose(line);
   rows.push({
     sheet:"Image",
     row:index+1,
     cells:[route,loadTime,explicitWave,"",staging],
     directLoadTime:true,
     explicitWave,
     gateTime:"",
     launchPad:"",
     sourceY:index+1,
     screenshotFallback:true
   });
 }
 return rows;
}

function mergeDeh1ImageRows(...sets){
 const merged=new Map();
 for(const row of sets.flat()){
   const route=deh1RouteOf(row?.cells||[]),wave=norm(row?.explicitWave||"");
   if(!route||!wave)continue;
   const key=norm(route)+"|"+wave,prev=merged.get(key);
   if(!prev){merged.set(key,row);continue}
   const prevStage=stageOf(prev.cells||[])||stageLoose((prev.cells||[]).join(" "));
   const nextStage=stageOf(row.cells||[])||stageLoose((row.cells||[]).join(" "));
   const preferNext=Boolean(row.dcslHint&&!prev.dcslHint)||Boolean(row.launchPad&&!prev.launchPad)||Boolean(nextStage&&!prevStage);
   if(preferNext)merged.set(key,{...prev,...row,sourceY:prev.sourceY??row.sourceY});
 }
 return [...merged.values()].sort((a,b)=>(a.sourceY??999999)-(b.sourceY??999999));
}

async function deh1ImageRows(file,onProgress){
 const {createWorker}=await import("tesseract.js");
 const worker=await createWorker("eng",1,{logger:m=>m.status==="recognizing text"&&onProgress?.(Math.round((m.progress||0)*100))});
 const rawCanvas=await deh1RawCanvas(file);
 try{await worker.setParameters({tessedit_pageseg_mode:"11",tessedit_char_whitelist:"",preserve_interword_spaces:"1"})}catch{}
 const {data:sparse}=await worker.recognize(file,{}, {text:true,blocks:true});
 const sparseScreenshotRows=deh1ScreenshotRowsFromOcr(sparse);
 const gridRows=await deh1GridImageRows(worker,rawCanvas,sparse);
 const refined=await deh1RefinedWaveNumbers(worker,rawCanvas,sparse);
 try{await worker.setParameters({tessedit_pageseg_mode:"6",tessedit_char_whitelist:"",preserve_interword_spaces:"1"})}catch{}
 const {data:dense}=await worker.recognize(file,{}, {text:true,blocks:true});
 const denseScreenshotRows=deh1ScreenshotRowsFromOcr(dense);
 const combined={blocks:[...(sparse?.blocks||[]),...(dense?.blocks||[])]};
 const structuredRows=deh1RowsFromOcr(combined,rawCanvas,refined);
 const rows=mergeDeh1ImageRows(gridRows,structuredRows,sparseScreenshotRows,denseScreenshotRows);
 await worker.terminate();return rows;
}

function deh1WorkbookRows(rows){
 const out=[];
 for(const sheet of [...new Set((rows||[]).map(r=>r.sheet))]){
  const sheetRows=(rows||[]).filter(r=>r.sheet===sheet),headers=[],gates=[];
  for(const row of sheetRows)row.cells.forEach((value,col)=>{
   const text=norm(value),m=text.match(/\bWAVE\s*([1-9]\d*)\b[\s\S]{0,50}?(\d{1,2})\s*[:.]\s*(\d{2})/);
   if(m)headers.push({wave:"WAVE"+m[1],time:m[2]+":"+m[3],x:col});
   if(/GATE\s*\/?\s*HOLDING\s+AREA/.test(text)){const time=deh1Time(text);if(time)gates.push({time,x:col})}
  });
  const fixedHeaders=normaliseDeh1Headers(headers);
  if(!fixedHeaders.length)continue;
  for(const row of sheetRows)for(let col=0;col<row.cells.length;col++){
   if(!/^DCSL\b/i.test(clean(row.cells[col])))continue;
   const launchPad=deh1LaunchPadToken(row.cells[col+1]),route=deh1RouteOf(row.cells.slice(col+2,col+6))||deh1RouteOf(row.cells.slice(col,col+5));if(!route)continue;
   const header=nearestByX(fixedHeaders,col);if(!header)continue;
   out.push({sheet,row:row.row,cells:[route,header.time,header.wave,"DCSL"],directLoadTime:true,explicitWave:header.wave,gateTime:nearestByX(gates,col)?.time||"",launchPad,sourceY:row.row});
  }
 }
 return out;
}


async function imageRows(file,onProgress){
 const {createWorker}=await import("tesseract.js");
 const worker=await createWorker("eng",1,{logger:m=>m.status==="recognizing text"&&onProgress?.(Math.round((m.progress||0)*100))});
 let canvasInfo=null;try{canvasInfo=await imageCanvas(file)}catch(e){console.warn("Wave colour scan unavailable",e)}
 const {data}=await worker.recognize(file,{}, {text:true,blocks:true}); await worker.terminate();
 const routeColours=canvasInfo?ocrRouteColours(data.blocks,canvasInfo.ctx,canvasInfo.width,canvasInfo.height):new Map();
 const rows=[];
 const lines=data.text.split(/\r?\n/).map(x=>x.replace(/[|]/g," ").replace(/\s+/g," ").trim()).filter(Boolean);
 for(const [i,raw] of lines.entries()){
   const upper=raw.toUpperCase();
   const routeMatch=upper.match(/\b[CS][A4]\s*[_-]?\s*A\s*[_-]?\s*[0-9O]{2,4}\b/)||upper.match(/\b(?:CA|SA)\s*[_-]?\s*[0-9O]{2,4}\b/);
   const route=routeMatch?routeMatch[0].replace(/\s+/g,"").replace(/-/g,"_").replace(/^C4/,"CA").replace(/^S4/,"SA").replace(/O/g,"0").replace(/^(CA|SA)(?!_)/,"$1_").replace(/^(CA|SA)_?(\d)/,"$1_A$2"):"";
   const time=timeOf([upper]);
   const staging=stageOf([upper])||stageLoose(upper);
   if(route) rows.push({sheet:"Image",row:i+1,cells:[route,time,staging,upper],rowColour:routeColours.get(norm(route))||""});
 }
 return rows;
}

const atlasTrackingOf=value=>{
 const compact=clean(value).toUpperCase().replace(/\s+/g,"").replace(/[^A-Z0-9]/g,"");
 const m=compact.match(/U[KX]([0-9OQDILSZGBT]{9,12})/);if(!m)return"";
 const digits=m[1].replace(/[OQD]/g,"0").replace(/[IL]/g,"1").replace(/Z/g,"2").replace(/E/g,"3").replace(/S/g,"5").replace(/G/g,"6").replace(/T/g,"7").replace(/B/g,"8").replace(/\D/g,"");
 return digits.length>=9&&digits.length<=12?"UK"+digits:"";
};
const atlasWaveOf=value=>{
 const text=clean(value).toUpperCase().replace(/O/g,"0").replace(/[IL|]/g,"1");
 const m=text.match(/W[A4]V[E3]\s*[-:]?\s*(\d{1,2})/i);return m?"Wave "+Number(m[1]):"";
};
function atlasRowsFromOcrData(data){
 const out=new Map();
 const add=(text,sourceY=0)=>{
   const tracking=atlasTrackingOf(text),route=deh1RouteOf([text])||routeOf([text]),wave=atlasWaveOf(text);
   if(!tracking||!route)return;
   const prev=out.get(tracking);
   out.set(tracking,{tracking,route:prev?.route||route,wave:prev?.wave||wave,sourceY:prev?.sourceY??sourceY});
 };
 const candidates=[];
 for(const block of data?.blocks||[])for(const paragraph of block?.paragraphs||[])for(const line of paragraph?.lines||[]){
   const text=clean(line?.text||(line?.words||[]).map(w=>w?.text||"").join(" "));
   if(text)candidates.push({text,y:bboxY(line?.bbox)});
 }
 for(const line of String(data?.text||"").split(/\r?\n/)){const text=clean(line);if(text)candidates.push({text,y:0})}
 candidates.forEach(x=>add(x.text,x.y));

 // Rebuild table rows spatially. Tesseract often splits Tracking ID, Route and Wave
 // into separate cells/lines on photographed sheets.
 const words=deh1OcrWords(data).sort((a,b)=>a.y-b.y||a.x-b.x),bands=[];
 for(const word of words){
   let best=null,bestD=Infinity;
   for(const band of bands){
     const d=Math.abs(word.y-band.y),tol=Math.max(12,Math.min(30,(word.h+band.h)*.85));
     if(d<=tol&&d<bestD){best=band;bestD=d}
   }
   if(best){best.words.push(word);best.y=(best.y*(best.words.length-1)+word.y)/best.words.length;best.h=Math.max(best.h,word.h)}
   else bands.push({y:word.y,h:word.h,words:[word]});
 }
 bands.sort((a,b)=>a.y-b.y);
 for(const band of bands){
   const row=band.words.sort((a,b)=>a.x-b.x).map(w=>w.text).join(" ");
   add(row,band.y);
 }

 // Anchor on every Tracking ID and look right across the same visual row.
 for(const band of bands){
   const ordered=band.words.sort((a,b)=>a.x-b.x),rowText=ordered.map(w=>w.text).join(" ");
   const tracking=atlasTrackingOf(rowText);
   if(!tracking)continue;
   let route=deh1RouteOf([rowText])||routeOf([rowText]),wave=atlasWaveOf(rowText);
   if(!route){
     const trackingIndex=ordered.findIndex((_,i)=>atlasTrackingOf(ordered.slice(Math.max(0,i-1),Math.min(ordered.length,i+3)).map(w=>w.text).join(" ")));
     if(trackingIndex>=0){
       const right=ordered.slice(trackingIndex).map(w=>w.text).join(" ");
       route=deh1RouteOf([right])||routeOf([right]);wave=wave||atlasWaveOf(right);
     }
   }
   if(route){
     const prev=out.get(tracking);
     out.set(tracking,{tracking,route:prev?.route||route,wave:prev?.wave||wave,sourceY:prev?.sourceY??band.y});
   }
 }
 return [...out.values()].sort((a,b)=>(a.sourceY||999999)-(b.sourceY||999999));
}
// Amazon Transfer Sheet: Route Code and Tracking ID are in separate columns.
// Match using their original vertical positions rather than assigning by list order.
// Strict positional OCR for the Amazon Transfer Sheet (route column left of tracking).
// Never match independent route and tracking lists by ordinal position.
const atlasTransferRoute=value=>{
 const m=clean(value).toUpperCase().match(/\b(CA|CB|SA)[_\s-]*A?[_\s-]*(\d{1,3})\b/);
 return m?m[1]+"_A"+Number(m[2]):"";
};
const atlasTransferTracking=value=>{
 const compact=clean(value).toUpperCase().replace(/\s+/g,"");
 const m=compact.match(/\bU[KX]([0-9OQDILSZGBT]{10})\b/);
 if(!m)return"";
 const digits=m[1].replace(/[OQD]/g,"0").replace(/[IL]/g,"1").replace(/Z/g,"2").replace(/E/g,"3").replace(/S/g,"5").replace(/G/g,"6").replace(/T/g,"7").replace(/B/g,"8");
 return /^\d{10}$/.test(digits)?"UK"+digits:"";
};
const atlasTransferExpected=data=>{
 const v=String(data?.text||"");
 const m=v.match(/\bTOTAL\s*(?:PACKAGES\s*)?[:\-]\s*(\d{1,3})\s*PACKAGES?\b/i)||v.match(/\bTOTAL\s+PACKAGES\s*[:\-]\s*(\d{1,3})\b/i);
 return m?Number(m[1]):null;
};
const atlasIsTransferSheet=data=>/TRANSFER\s*SHEET|PRESENCE\s*CONFIRMATION|PACKAGES?\s*ON\s*THIS\s*ROUTE/i.test(String(data?.text||""));
function atlasTransferSheetRowsFromOcrData(data){
 if(!atlasIsTransferSheet(data))return [];
 const routes=[],trackings=[],lines=[];
 for(const block of data?.blocks||[])for(const paragraph of block?.paragraphs||[])for(const line of paragraph?.lines||[]){
  const value=clean(line?.text||(line?.words||[]).map(w=>w?.text||"").join(" "));
  const bbox=line?.bbox,words=line?.words||[];
  if(!bbox)continue;
  lines.push({value,y:bboxY(bbox),x:bboxX(bbox),h:bboxH(bbox)});
  // Use actual word coordinates where available, not the centre of the entire
  // OCR line (which may contain both table columns).
  const byWord=words.filter(w=>w?.bbox).map(w=>({value:clean(w.text),x:bboxX(w.bbox),y:bboxY(w.bbox),h:bboxH(w.bbox)}));
  const tokens=byWord.length?byWord:[{value,x:bboxX(bbox),y:bboxY(bbox),h:bboxH(bbox)}];
  for(const token of tokens){
   const route=atlasTransferRoute(token.value),id=atlasTransferTracking(token.value);
   if(route)routes.push({...token,route});
   if(id)trackings.push({...token,id});
  }
  // A line can contain whole column values when words were not segmented.
  if(!byWord.length){
   const route=atlasTransferRoute(value),id=atlasTransferTracking(value);
   if(route&&!routes.some(r=>r.route===route&&Math.abs(r.y-bboxY(bbox))<3))routes.push({route,x:bboxX(bbox)-70,y:bboxY(bbox),h:bboxH(bbox)});
   if(id&&!trackings.some(t=>t.id===id&&Math.abs(t.y-bboxY(bbox))<3))trackings.push({id,x:bboxX(bbox)+70,y:bboxY(bbox),h:bboxH(bbox)});
  }
 }
 // If line-level OCR split route tokens ("CA_" and "A31"), join neighbours
 // on the same text baseline, but not across rows.
 for(const line of lines){
  const route=atlasTransferRoute(line.value),id=atlasTransferTracking(line.value);
  if(route&&!routes.some(r=>r.route===route&&Math.abs(r.y-line.y)<7))routes.push({route,x:line.x-40,y:line.y,h:line.h});
  if(id&&!trackings.some(t=>t.id===id&&Math.abs(t.y-line.y)<7))trackings.push({id,x:line.x+40,y:line.y,h:line.h});
 }
 const distinctRoutes=[...new Map(routes.map(r=>[r.route+"|"+Math.round(r.y/8),r])).values()];
 const distinctIds=[...new Map(trackings.map(t=>[t.id+"|"+Math.round(t.y/8),t])).values()];
 const out=[];
 for(const t of distinctIds.sort((a,b)=>a.y-b.y)){
  const candidates=distinctRoutes.filter(r=>Math.abs(r.y-t.y)<=Math.max(14,Math.min(28,(r.h+t.h)*.8))&&r.x<t.x+5)
   .sort((a,b)=>Math.abs(a.y-t.y)-Math.abs(b.y-t.y)||a.x-b.x);
  // Amazon Transfer Sheets may print several Tracking IDs under a single
  // Route Code. The route cell is populated only on the first package row.
  // Inherit the preceding route ONLY within its visual group, before the next
  // distinct route heading; never pair unrelated routes by ordinal position.
  let assigned=candidates[0]?.route||"";
  if(candidates.length>1&&candidates[0].route!==candidates[1].route&&Math.abs(candidates[0].y-t.y)+4>=Math.abs(candidates[1].y-t.y))assigned="";
  if(!assigned){
   const headings=distinctRoutes.filter(r=>r.x<t.x+5).sort((a,b)=>a.y-b.y);
   const previous=[...headings].reverse().find(r=>r.y<=t.y+Math.max(5,r.h*.3));
   const next=headings.find(r=>previous&&r.y>previous.y+Math.max(10,previous.h*.4));
   const priorIds=distinctIds.filter(other=>other.y>=((previous?.y??Infinity)-8)&&other.y<t.y-5);
   // A grouped route may span two package rows; reject long-distance
   // inheritance or ambiguous/missing headings rather than invent a match.
   const rowSpacing=distinctIds.map((other,i,arr)=>i?other.y-arr[i-1].y:0).filter(v=>v>8).sort((a,b)=>a-b);
   const typicalGap=rowSpacing[Math.floor(rowSpacing.length/2)]||Math.max(24,t.h*1.6);
   const withinGroup=previous&&t.y-previous.y<=Math.max(typicalGap*1.65,t.h*2.1)&&(!next||t.y<next.y-Math.max(4,t.h*.2));
   if(withinGroup&&priorIds.length<=1)assigned=previous.route;
  }
  if(!assigned)continue;
  out.push({tracking:t.id,route:assigned,wave:"",sourceY:t.y,transferSheet:true});
 }
 return [...new Map(out.map(r=>[r.tracking+"|"+r.route,r])).values()];
}
const atlasColumnRowsFromOcrData=data=>{
 const chunks=[];
 const push=value=>{const text=clean(value);if(text)chunks.push(text)};
 push(data?.text||"");
 for(const block of data?.blocks||[])for(const paragraph of block?.paragraphs||[])for(const line of paragraph?.lines||[])push(line?.text||(line?.words||[]).map(w=>w?.text||"").join(" "));
 const tracking=[],routes=[],waves=[],seenT=new Set();
 for(const chunk of chunks){
   const compact=chunk.toUpperCase().replace(/\s+/g," ");
   const tMatches=compact.match(/U\s*[KX]\s*[0-9OQDILSZGBT\s-]{9,20}/g)||[];
   for(const raw of tMatches){const t=atlasTrackingOf(raw);if(t&&!seenT.has(t)){seenT.add(t);tracking.push(t)}}
   const rMatches=compact.match(/(?:C\s*A|S\s*A|C4|S4)[_\s-]*A?[_\s-]*[0-9OQDILSAZGTB]{2,4}/g)||[];
   for(const raw of rMatches){const r=deh1RouteOf([raw])||routeOf([raw]);if(r)routes.push(r)}
   const wMatches=compact.match(/W[A4]V[E3]\s*[-:]?\s*\d{1,2}/g)||[];
   for(const raw of wMatches){const w=atlasWaveOf(raw);if(w)waves.push(w)}
 }
 const cleanRoutes=[];for(const route of routes){if(!cleanRoutes.length||cleanRoutes[cleanRoutes.length-1]!==route)cleanRoutes.push(route)}
 const count=Math.min(tracking.length,cleanRoutes.length);
 if(count<2)return[];
 return tracking.slice(0,count).map((trackingId,i)=>({tracking:trackingId,route:cleanRoutes[i],wave:waves[i]||"",sourceY:i+1,columnFallback:true}));
};
const mergeAtlasRows=(...sets)=>{
 const out=new Map();
 for(const row of sets.flat()){
   if(!row?.tracking||!row?.route)continue;
   const prev=out.get(row.tracking);
   out.set(row.tracking,{tracking:row.tracking,route:prev?.route||row.route,wave:prev?.wave||row.wave||"",sourceY:Math.min(prev?.sourceY??999999,row.sourceY??999999)});
 }
 return [...out.values()].sort((a,b)=>(a.sourceY||999999)-(b.sourceY||999999));
};
function atlasEnhancedCanvas(source){
 if(!source?.width||!source?.height)return null;
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
 const scale=Math.max(1.5,Math.min(2.5,1800/source.width));canvas.width=Math.round(source.width*scale);canvas.height=Math.round(source.height*scale);
 ctx.drawImage(source,0,0,canvas.width,canvas.height);
 const img=ctx.getImageData(0,0,canvas.width,canvas.height),d=img.data;
 for(let i=0;i<d.length;i+=4){
   const gray=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
   const v=gray<205?Math.max(0,gray*.72):255;
   d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=255;
 }
 ctx.putImageData(img,0,0);return canvas;
}
// Detect the blue header and horizontal row dividers in an Amazon Transfer Sheet.
// OCR the two cells independently; the page-wide OCR often merges neighbouring rows.
function atlasTransferCellBounds(canvas){
 const width=canvas?.width||0,height=canvas?.height||0;if(width<450||height<200)return [];
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return [];
 const img=ctx.getImageData(0,0,width,height).data;
 const rgb=(x,y)=>{const p=(y*width+x)*4;return [img[p],img[p+1],img[p+2]]};
 const blueScore=y=>{
  let hits=0,n=0;
  for(let x=Math.floor(width*.08);x<width*.94;x+=Math.max(2,Math.floor(width/150))){
   const [r,g,b]=rgb(x,y);n++;if(b>125&&b>r*1.5&&b>g*1.15&&r<110)hits++;
  }
  return n?hits/n:0;
 };
 let blueEnd=-1;
 for(let y=0;y<height*.78;y+=2){
  if(blueScore(y)>.42)blueEnd=y;
  if(blueEnd>=0&&y-blueEnd>12)break;
 }
 if(blueEnd<0)return [];
 const darkRatio=y=>{
  let dark=0,n=0;
  for(let x=Math.floor(width*.035);x<width*.97;x+=Math.max(2,Math.floor(width/180))){
   const [r,g,b]=rgb(x,y);n++;if(Math.max(r,g,b)<110)dark++;
  }
  return n?dark/n:0;
 };
 const separators=[];
 for(let y=blueEnd+5;y<Math.min(height-4,blueEnd+height*.7);y++){
  if(darkRatio(y)<.58)continue;
  if(separators.length&&y-separators[separators.length-1]<4)continue;
  separators.push(y);
 }
 const edges=[blueEnd,...separators],cells=[];
 for(let i=1;i<edges.length;i++){
  const top=edges[i-1],bottom=edges[i],rh=bottom-top;
  if(rh<22||rh>Math.max(150,height*.18))continue;
  const inset=Math.max(3,Math.round(rh*.1));
  cells.push({top:top+inset,bottom:bottom-inset,routeLeft:Math.floor(width*.029),routeRight:Math.floor(width*.125),trackingLeft:Math.floor(width*.33),trackingRight:Math.floor(width*.69)});
 }
 return cells.length>=2&&cells.length<=100?cells:[];
}
function atlasTransferCellCanvas(canvas,left,right,top,bottom){
 const out=document.createElement("canvas"),w=Math.max(1,right-left),h=Math.max(1,bottom-top),scale=3;
 out.width=w*scale;out.height=h*scale;const ctx=out.getContext("2d",{willReadFrequently:true});
 if(!ctx)return null;ctx.fillStyle="#fff";ctx.fillRect(0,0,out.width,out.height);
 ctx.imageSmoothingEnabled=true;ctx.drawImage(canvas,left,top,w,h,0,0,out.width,out.height);
 const pixels=ctx.getImageData(0,0,out.width,out.height),d=pixels.data;
 for(let i=0;i<d.length;i+=4){
  const gray=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
  const v=gray<175?Math.max(0,gray*.72):255;
  d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=255;
 }
 ctx.putImageData(pixels,0,0);return out;
}
async function atlasTransferCellsOcr(canvas,worker,onProgress){
 const cells=atlasTransferCellBounds(canvas),rows=[],warnings=[];
 if(!cells.length)return {rows,warnings,detected:false};
 for(let i=0;i<cells.length;i++){
  const c=cells[i],routeCanvas=atlasTransferCellCanvas(canvas,c.routeLeft,c.routeRight,c.top,c.bottom),
   idCanvas=atlasTransferCellCanvas(canvas,c.trackingLeft,c.trackingRight,c.top,c.bottom);
  const read=async(source,whitelist)=>{
   if(!source)return "";
   await worker.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:whitelist,preserve_interword_spaces:"0"});
   const result=await worker.recognize(source,{}, {text:true,blocks:false});
   return clean(result.data?.text);
  };
  try{
   const rawRoute=await read(routeCanvas,"CASB_0123456789"),rawId=await read(idCanvas,"UK0123456789");
   const route=atlasTransferRoute(rawRoute),tracking=atlasTransferTracking(rawId);
   if(route&&tracking)rows.push({route,tracking,wave:"",sourceY:c.top,transferSheet:true,cellOcr:true});
   else warnings.push("Row "+(i+1)+": "+(!route?"route":"")+( !route&&!tracking?" and ":"")+(!tracking?"tracking ID":"")+" not recognised");
  }catch(e){warnings.push("Row "+(i+1)+": cell scan failed")}
  onProgress?.(70+Math.round((i+1)/cells.length*25));
 }
 return {rows,warnings,detected:true};
}
async function atlasImageRows(file,onProgress){
 const {createWorker}=await import("tesseract.js");
 const worker=await createWorker("eng",1,{logger:m=>m.status==="recognizing text"&&onProgress?.(Math.round((m.progress||0)*100))});
 const passes=[],transferPasses=[];let rawCanvas=null,lastError=null,transferDetected=false,expectedCount=null;
 const run=async(source,mode)=>{
  try{
   try{await worker.setParameters({tessedit_pageseg_mode:mode,tessedit_char_whitelist:"",preserve_interword_spaces:"1"})}catch{}
   const result=await worker.recognize(source,{}, {text:true,blocks:true});
   const data=result.data,transfer=atlasIsTransferSheet(data);
   if(transfer){transferDetected=true;transferPasses.push(atlasTransferSheetRowsFromOcrData(data));expectedCount=atlasTransferExpected(data)??expectedCount}
   else passes.push(atlasRowsFromOcrData(data),atlasColumnRowsFromOcrData(data));
  }catch(e){lastError=e;console.warn("Atlas OCR pass failed",mode,e)}
 };
 try{
  try{rawCanvas=await deh1RawCanvas(file)}catch(e){lastError=e;console.warn("Atlas canvas prep failed",e)}
  await run(file,"6");await run(file,"11");
  const enhanced=rawCanvas?atlasEnhancedCanvas(rawCanvas):null;
  if(enhanced)await run(enhanced,"6");
 }finally{}
 if(transferDetected&&rawCanvas){
  const cropped=await atlasTransferCellsOcr(rawCanvas,worker,onProgress);
  if(cropped.detected){
   const warnings=[...cropped.warnings],rows=cropped.rows;
   // Use only matching, independently scanned cells; no full-page guessed ID
   // can overwrite a cell result or add a phantom package.
   if(expectedCount!=null&&rows.length!==expectedCount)warnings.push("Transfer Sheet total "+expectedCount+" packages; "+rows.length+" matched");
   rows.warnings=warnings;rows.expectedCount=expectedCount;rows.transferSheet=true;
   await worker.terminate();return rows;
  }
 }
 if(transferDetected){
  // Reconcile OCR passes by route, never append conflicting readings as extra
  // packages. If OCR proposes competing tracking numbers, require review.
  const votes=new Map(),routes=new Set();
  for(const pass of transferPasses){
   for(const r of pass){routes.add(r.route);const k=r.route+"|"+r.tracking;votes.set(k,(votes.get(k)||0)+1)}
  }
  const byRoute=new Map();
  for(const [key,n] of votes){
   const split=key.indexOf("|"),route=key.slice(0,split),tracking=key.slice(split+1),arr=byRoute.get(route)||[];
   arr.push({route,tracking,votes:n});byRoute.set(route,arr);
  }
  const rows=[],warnings=[];
  for(const [route,choices] of byRoute){
   choices.sort((a,b)=>b.votes-a.votes);
   if(choices.length>1&&choices[0].votes===choices[1].votes){warnings.push(route+": conflicting tracking IDs across OCR passes");continue}
   if(choices.length>1)warnings.push(route+": multiple tracking IDs detected; check the original");
   rows.push({route,tracking:choices[0].tracking,wave:"",sourceY:0,transferSheet:true});
  }
  if(expectedCount!=null&&rows.length!==expectedCount)warnings.push("Transfer Sheet total "+expectedCount+" packages, but only "+rows.length+" verified");
  if(!rows.length&&lastError)throw lastError;
  rows.warnings=warnings;rows.expectedCount=expectedCount;rows.transferSheet=true;
  await worker.terminate();return rows;
 }
 const rows=mergeAtlasRows(...passes);
 if(!rows.length&&lastError)throw lastError;
 await worker.terminate();return rows;
}
export default function WavePlanView({site="DLS2",drivers=[]}){
 const [tab,setTab]=useState("wave"),[routeFile,setRouteFile]=useState(null),[waveFile,setWaveFile]=useState(null),[routeRows,setRouteRows]=useState([]),[waveRows,setWaveRows]=useState([]),[generated,setGenerated]=useState(false),[atlasTemplate,setAtlasTemplate]=useState("Atlas Transfer Details – DCSL\nTotal packages: {count}\n\nTracking ID - Route Code - Driver Name\n\n{rows}\n\nIMPORTANT: All Atlas packages must be manually scanned in the Amazon Flex app before leaving the station. Do not leave the site until every Atlas package has been scanned and confirmed in the app.\n\nPlease confirm receipt."),[history,setHistory]=useState([]),[atlasText,setAtlasText]=useState(""),[atlasImageName,setAtlasImageName]=useState(""),[atlasExpectedCount,setAtlasExpectedCount]=useState(null),[atlasOcrProgress,setAtlasOcrProgress]=useState(null),[atlasStatus,setAtlasStatus]=useState({type:"idle",message:"Upload a photo or paste an Atlas message."}),[atlasLastFile,setAtlasLastFile]=useState(null),[adjust,setAdjust]=useState(-20),[overrides,setOverrides]=useState({}),[dismissedConflicts,setDismissedConflicts]=useState(new Set()),[ocrProgress,setOcrProgress]=useState(null),[hiddenWaves,setHiddenWaves]=useState(new Set()),[planFontSize,setPlanFontSize]=useState("medium"),[dehTimeOverrides,setDehTimeOverrides]=useState({}),[dehEditorWave,setDehEditorWave]=useState("WAVE6"),[dehFontPx,setDehFontPx]=useState(13),[dehFontFamily,setDehFontFamily]=useState("Inter"),[dehBold,setDehBold]=useState(false),[dehItalic,setDehItalic]=useState(false),[dehUnderline,setDehUnderline]=useState(false);
 const routeInput=useRef(null),waveInput=useRef(null),smartInput=useRef(null),atlasImageInput=useRef(null),atlasRouteInput=useRef(null),sheetRef=useRef(null);
 const [dragging,setDragging]=useState(false),[uploadStatus,setUploadStatus]=useState([]),[editorTab,setEditorTab]=useState("waves");
 const [editNamesOpen,setEditNamesOpen]=useState(false),[editDraft,setEditDraft]=useState({});
 const [dls4Paste,setDls4Paste]=useState(""),[dls4PasteOpen,setDls4PasteOpen]=useState(false);
 useEffect(()=>{
   setRouteFile(null);setWaveFile(null);setRouteRows([]);setWaveRows([]);setGenerated(false);setDls4Paste("");setDls4PasteOpen(false);
   setOverrides({});setDismissedConflicts(new Set());setHiddenWaves(new Set());setUploadStatus([]);
   setAdjust(norm(site)==="DDD2"?0:-20);
   setEditNamesOpen(false);setEditDraft({});
   setOcrProgress(null);setAtlasOcrProgress(null);setAtlasImageName("");setAtlasStatus({type:"idle",message:"Upload a photo or paste an Atlas message."});setAtlasLastFile(null);setDehTimeOverrides({});setDehEditorWave("WAVE6");
   if(atlasImageInput.current)atlasImageInput.current.value="";
   if(routeInput.current)routeInput.current.value="";
   if(waveInput.current)waveInput.current.value="";
   if(smartInput.current)smartInput.current.value="";
 },[site]);
 const classifyFile=async(file)=>{
   const name=norm(file?.name);
   if(/ATLAS/.test(name))return "atlas";
   if(/ROUTE|ROUTING|DA.?ROUTE/.test(name))return "route";
   if(/WAVE|STAGING|DISPATCH/.test(name)||file?.type?.startsWith("image/"))return "wave";
   if(/\.TXT$/i.test(file?.name||""))return "atlas";
   try{
     if(!file?.type?.startsWith("image/")){
       const rows=await workbookRows(file);
       const sample=norm(rows.slice(0,30).flatMap(r=>r.cells).join(" "));
       if(/TRANSPORTER ID|DRIVER NAME/.test(sample)&&/ROUTE CODE/.test(sample))return "route";
       if(/STAGING LOCATION|STAGING LOC|WAVE/.test(sample)&&/ROUTE CODE/.test(sample))return "wave";
       if(/WAVE\s*[1-9]\d*/.test(sample)&&/LOADING TIME/.test(sample)&&/\bDCSL\b/.test(sample))return "wave";
       const dispatchRows=rows.filter(row=>{
         const cells=row?.cells||[],text=cells.map(clean).join(" ");
         return dcslDsp(cells[0])&&Boolean(routeOf(cells))&&Boolean(timeOf(cells))&&Boolean(stageOf(cells)||stageLoose(text));
       }).length;
       if(dispatchRows>=2)return "wave";
     }
   }catch{}
   return "unknown";
 };
 const load=async(file,setFile,setRows)=>{if(!file)return;const kind=setFile===setRouteFile?"Route Plan":"Wave Plan";setFile(file);setGenerated(false);if(setFile===setRouteFile){setOverrides({});setDismissedConflicts(new Set())}try{if(file.type?.startsWith("image/")){setOcrProgress(0);setRows(norm(site)==="DEH1"?await deh1ImageRows(file,setOcrProgress):await imageRows(file,setOcrProgress));setOcrProgress(null)}else{const raw=await workbookRows(file),matrix=norm(site)==="DEH1"&&setFile===setWaveFile?deh1WorkbookRows(raw):[];setRows(matrix.length?matrix:raw)}setUploadStatus(prev=>[...prev.filter(x=>x.kind!==kind),{name:file.name,kind}].slice(-6))}catch(e){setOcrProgress(null);console.error(e);alert("Could not read this file. Try a clearer image or Excel/CSV.")}};

 const loadWaveFiles=async(files)=>{
   const list=[...(files||[])].filter(Boolean);if(!list.length)return;
   setGenerated(false);setOcrProgress(0);
   try{
     const batches=[];
     for(let i=0;i<list.length;i++){
       const file=list[i];
       let rows=[];
       if(file.type?.startsWith("image/")){
         const progress=value=>setOcrProgress(Math.min(100,Math.round(((i*100)+Number(value||0))/list.length)));
         rows=norm(site)==="DEH1"?await deh1ImageRows(file,progress):await imageRows(file,progress);
       }else{
         const raw=await workbookRows(file);
         const dzmCandidates=norm(site)==="DZM1"?[dzm1YardSectionRows(raw),dzm1AllocationWorkbookRows(raw),dzm1DCSLSectionRows(raw),dzm1ThreePadRows(raw),dzm1WorkbookRows(raw),dzm1HeaderWorkbookRows(raw)]:[];
         const matrix=norm(site)==="DEH1"?deh1WorkbookRows(raw):norm(site)==="DZM1"?dzmCandidates.sort((a,b)=>new Set(b.map(r=>routeOf(r.cells))).size-new Set(a.map(r=>routeOf(r.cells))).size)[0]:norm(site)==="DLS4"?dls4AllocationRows(raw):[];
         rows=norm(site)==="DZM1"||norm(site)==="DLS4"?matrix:(matrix.length?matrix:raw);
       }
       const sourceOffset=i*100000;
       batches.push((rows||[]).map(row=>({...row,
         sheet:list.length>1?`${row.sheet||"Wave"} ${i+1}`:row.sheet,
         sourceY:Number.isFinite(Number(row.sourceY))?Number(row.sourceY)+sourceOffset:row.sourceY
       })));
     }
     const merged=batches.flat();
     const label=list.length===1?list[0].name:`${list.length} Wave Plan images`;
     setWaveFile(list.length===1?list[0]:{name:label,files:list});
     setWaveRows(merged);
     setOcrProgress(null);
     setUploadStatus(prev=>[...prev.filter(x=>x.kind!=="Wave Plan"),{name:label,kind:"Wave Plan"}].slice(-6));
   }catch(e){
     setOcrProgress(null);console.error(e);alert("Could not read one of the Wave Plan files. Try clearer images or Excel/CSV.");
   }
 };

 const loadDls4PastedWave=()=>{
   if(norm(site)!=="DLS4")return;
   const {records,invalid}=parseDls4PastedRows(dls4Paste);
   if(!records.length){alert("No valid DCSL rows found. Paste the complete DSP | Route Code | Service Type | Time | Staging Location | Wave text.");return}
   if(invalid.length){alert("Import stopped: "+invalid.length+" invalid or duplicate rows (lines "+invalid.slice(0,12).join(", ")+"). Correct the text before generating.");return}
   const converted=dls4AllocationRows(records);
   if(converted.length!==records.length){alert("Some pasted routes could not be recognised. Check the time and staging columns.");return}
   setWaveRows(converted);
   setWaveFile({name:"DLS4 Pasted Wave Plan ("+converted.length+" routes)"});
   setGenerated(false);
   setHiddenWaves(new Set());
   setDehTimeOverrides({});
   setUploadStatus(prev=>[...prev.filter(x=>x.kind!=="Wave Plan"),{name:"Pasted text · "+converted.length+" routes",kind:"Wave Plan"}].slice(-6));
   setDls4PasteOpen(false);
   setTimeout(()=>{document.querySelector(".waveplan-actions")?.scrollIntoView({behavior:"smooth",block:"center"})},0);
 };
 const smartLoad=async(files)=>{
   const list=[...(files||[])]; if(!list.length)return;
   const status=[],classified=[];
   for(const file of list)classified.push({file,kind:await classifyFile(file)});
   const waveFiles=classified.filter(x=>x.kind==="wave").map(x=>x.file);
   for(const {file,kind} of classified){
     if(kind==="route"){await load(file,setRouteFile,setRouteRows);status.push({name:file.name,kind:"Route Plan"});}
     else if(kind==="atlas"){try{setAtlasText(await file.text());status.push({name:file.name,kind:"ATLAS"});}catch{status.push({name:file.name,kind:"Needs review"});}}
     else if(kind==="unknown")status.push({name:file.name,kind:"Needs review"});
   }
   if(waveFiles.length){
     await loadWaveFiles(waveFiles);
     status.push({name:waveFiles.length===1?waveFiles[0].name:`${waveFiles.length} Wave Plan images`,kind:"Wave Plan"});
   }
   setUploadStatus(prev=>{
     const next=[...prev];
     for(const item of status){
       const slot=["Route Plan","Wave Plan","ATLAS"].includes(item.kind)?item.kind:item.name;
       const index=next.findIndex(x=>(["Route Plan","Wave Plan","ATLAS"].includes(x.kind)?x.kind:x.name)===slot);
       if(index>=0)next[index]=item;else next.push(item);
     }
     return next.slice(-6);
   });
   if(smartInput.current)smartInput.current.value="";
 };
 const loadAtlasImage=async file=>{
   if(!file)return;
   setAtlasLastFile(file);setAtlasImageName(file.name);setAtlasExpectedCount(null);setAtlasOcrProgress(0);setAtlasStatus({type:"reading",message:"Scanning Amazon Transfer Sheet: Tracking IDs and routes…"});
   try{
     const rows=await atlasImageRows(file,setAtlasOcrProgress);
     if(!rows.length){
       setAtlasText("");
       setAtlasStatus({type:"error",message:"No valid Tracking ID + Route rows were detected. Try a straighter photo or crop to the table area."});
       return;
     }
     setAtlasExpectedCount(rows.expectedCount??null);
     setAtlasText(rows.map(r=>[r.tracking,r.route,r.wave].filter(Boolean).join(" - ")).join("\n"));
     setAtlasStatus({type:rows.warnings?.length?"error":"warning",message:"Recognised "+rows.length+" package"+(rows.length===1?"":"s")+(rows.expectedCount!=null?" of "+rows.expectedCount+" expected":"")+". "+(rows.warnings?.length?rows.warnings.join("; ")+". Correct missing or conflicting rows in Manual input / OCR text before copying.":"Verify each Tracking ID / Route pair against the transfer sheet before copying.")});
   }catch(e){
     console.error("Atlas image OCR failed",e);
     setAtlasText("");
     setAtlasStatus({type:"error",message:"The scan could not be completed. Retry once or upload a flatter, brighter photo."});
   }finally{setAtlasOcrProgress(null)}
 };
 const driverByTrid=useMemo(()=>new Map(drivers.map(d=>{
   const trid=d?.trid||d?.id||d?.transporter_id||d?.rawData?.trid||d?.raw_data?.trid;
   const name=d?.full_name||d?.name||d?.driver_name;
   return [norm(trid),name];
 }).filter(([trid,name])=>trid&&name&&name!=="Unresolved identity")),[drivers]);
 const routeIdentity=useMemo(()=>{const m=new Map();const header=routeRows.find(x=>x.cells.some(v=>/route\s*code/i.test(clean(v))));const h=header?.cells.map(v=>norm(v))||[];const ri=h.findIndex(v=>v==="ROUTE CODE"),ti=h.findIndex(v=>/TRANSPORTER ID/.test(v)),ni=h.findIndex(v=>/DRIVER NAME/.test(v)),di=h.findIndex(v=>v==="DSP");for(const x of routeRows){if(x===header)continue;if(norm(site)==="DEH1"&&di>=0&&!dcslDsp(x.cells[di]))continue;const route=ri>=0?routeOf([x.cells[ri]]):routeOf(x.cells);if(!route)continue;const key=norm(route),prev=m.get(key)||{trids:[],names:[],fallback:""};const rawTrid=ti>=0?clean(x.cells[ti]):"";const rawName=ni>=0?clean(x.cells[ni]):"";const foundTrids=[...new Set((rawTrid?rawTrid.split(/[\\/|,;\s]+/):x.cells.flatMap(v=>clean(v).split(/[\\/|,;\s]+/))).filter(v=>/^A[A-Z0-9]{8,}$/i.test(v)).map(norm))];const explicitNames=rawName?rawName.split(/[|]/).map(tidyDriverName).filter(Boolean):[];const trids=[...new Set([...prev.trids,...foundTrids])];const dbNames=trids.map(t=>driverByTrid.get(t)).filter(Boolean).map(tidyDriverName);let names;if(trids.length===1){const preferred=dbNames[0]||explicitNames[0]||prev.names[0]||"";names=preferred?[preferred]:[]}else if(explicitNames.length===trids.length&&explicitNames.length){names=uniqueDriverNames(explicitNames)}else if(dbNames.length){names=uniqueDriverNames(dbNames)}else{names=uniqueDriverNames([...prev.names,...explicitNames])}const foundName=names[0]||explicitNames[0]||candidate(x.cells,route,timeOf(x.cells),stageOf(x.cells));m.set(key,{trids,names,fallback:prev.fallback||(!companyLike(foundName)&&!serviceLike(foundName)?tidyDriverName(foundName):"")})}return m},[routeRows,driverByTrid,site]);
 const conflicts=useMemo(()=>[...routeIdentity.entries()].filter(([route,v])=>v.trids.length>1&&v.names.length!==v.trids.length&&!dismissedConflicts.has(route)),[routeIdentity,dismissedConflicts]);
 const autoRouteDrivers=useMemo(()=>{const m=new Map();for(const [route,v] of routeIdentity){const names=uniqueDriverNames(v.names);const name=(names.length?names.join(" / "):"")||tidyDriverName(v.fallback);if(name)m.set(route,name)}return m},[routeIdentity]);
 const routeDrivers=useMemo(()=>{const m=new Map(autoRouteDrivers);for(const [route,value] of Object.entries(overrides)){const manual=tidyDriverName(value);if(manual)m.set(route,manual)}return m},[autoRouteDrivers,overrides]);
 const deh1RouteDeparture=useMemo(()=>{const m=new Map();if(norm(site)!=="DEH1")return m;const header=routeRows.find(x=>x.cells.some(v=>/route\s*code/i.test(clean(v))));const h=header?.cells.map(v=>norm(v))||[],ri=h.findIndex(v=>v==="ROUTE CODE"),di=h.findIndex(v=>v==="DSP"),pi=h.findIndex(v=>/PLANNED DEPARTURE TIME/.test(v));if(ri<0||pi<0)return m;for(const x of routeRows){if(x===header)continue;if(di>=0&&!dcslDsp(x.cells[di]))continue;const route=routeOf([x.cells[ri]]),departure=timeOf([x.cells[pi]]);if(route&&departure)m.set(norm(route),departure)}return m},[routeRows,site]);
 const fillDeh1LaunchPads=rows=>{
   const ordered=[...rows].sort((a,b)=>(a.sourceY??999999)-(b.sourceY??999999));
   const direct=ordered.filter(r=>r.sourceY!=null);
   if(!direct.length)return ordered;
   const starts=new Map();
   direct.forEach((r,i)=>{const pad=Number(r.launchPad);if(pad>=1&&pad<=8){const start=((pad-1-(i%8))+80)%8+1;starts.set(start,(starts.get(start)||0)+1)}});
   const best=[...starts.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0];
   if(!best)return ordered;
   let directIndex=0;
   return ordered.map(r=>{
     if(r.sourceY==null)return r;
     const pad=((best-1+directIndex)%8)+1;directIndex++;
     return {...r,launchPad:String(pad)};
   });
 };
 const waveRouteKeys=useMemo(()=>{const header=waveRows.find(x=>x.cells.some(v=>/route\s*code/i.test(clean(v))));const h=header?.cells.map(v=>norm(v))||[];const ri=h.findIndex(v=>v==="ROUTE CODE");const out=[];for(const x of waveRows){if(x===header)continue;const route=ri>=0?routeOf([x.cells[ri]]):routeOf(x.cells);if(route)out.push(norm(route))}return [...new Set(out)]},[waveRows]);
 const routeCompatibility=useMemo(()=>{const available=new Set(routeIdentity.keys());const matched=waveRouteKeys.filter(route=>available.has(route));const total=waveRouteKeys.length;return{matched:matched.length,total,ratio:total?matched.length/total:1,missing:waveRouteKeys.filter(route=>!available.has(route))}},[waveRouteKeys,routeIdentity]);
 const scheduleAlignment=useMemo(()=>{const waveHeader=waveRows.find(x=>x.cells.some(v=>/route\s*code/i.test(clean(v))));const wh=waveHeader?.cells.map(v=>norm(v))||[];const wti=wh.findIndex(v=>v==="TIME");const routeHeader=routeRows.find(x=>x.cells.some(v=>/route\s*code/i.test(clean(v))));const rh=routeHeader?.cells.map(v=>norm(v))||[];const rti=rh.findIndex(v=>/PLANNED DEPARTURE TIME/.test(v));if(wti<0||rti<0)return null;const wc=new Map(),rc=new Map();for(const x of waveRows){if(x===waveHeader)continue;const m=toMinutes(timeOf([x.cells[wti]]));if(m!=null)wc.set(m,(wc.get(m)||0)+1)}for(const x of routeRows){if(x===routeHeader)continue;const m=toMinutes(timeOf([x.cells[rti]]));if(m!=null)rc.set(m,(rc.get(m)||0)+1)}let best={minutes:0,matched:0};for(let delta=-60;delta<=60;delta+=5){let score=0;for(const [m,count] of wc)score+=Math.min(count,rc.get(m+delta)||0);if(score>best.matched)best={minutes:delta,matched:score}}return best.matched?best:null},[waveRows,routeRows]);
 const ddd2RouteNames=useMemo(()=>{const map=new Map();if(norm(site)!=="DDD2")return map;const header=routeRows.find(row=>row.cells.some(cell=>/route\s*code/i.test(clean(cell))));const headers=header?.cells.map(cell=>norm(cell))||[];const routeIndex=headers.findIndex(cell=>cell==="ROUTE CODE"),nameIndex=headers.findIndex(cell=>/DRIVER NAME/.test(cell));if(routeIndex<0||nameIndex<0)return map;for(const row of routeRows){if(row===header)continue;const route=routeOf([row.cells[routeIndex]]),name=tidyDriverName(clean(row.cells[nameIndex]));if(route&&name)map.set(norm(route),name)}return map},[site,routeRows]);
 const plan=useMemo(()=>{
   const header=waveRows.find(x=>x.cells.some(v=>/route\s*code/i.test(clean(v)))),h=header?.cells.map(v=>norm(v))||[],ri=h.findIndex(v=>v==="ROUTE CODE"),wi=h.findIndex(v=>v==="WAVE"),si=h.findIndex(v=>/STAGING LOCATION/.test(v)),ti=h.findIndex(v=>v==="TIME"),ni=h.findIndex(v=>/DRIVER NAME/.test(v)),isDeh1=norm(site)==="DEH1",exactDeh1Routes=isDeh1?new Set(waveRows.map(row=>{const r=ri>=0?routeOf([row.cells[ri]]):routeOf(row.cells);return r&&routeIdentity.has(norm(r))?norm(r):""}).filter(Boolean)):new Set();
   const parsed=waveRows.map(x=>{
     if(x===header)return null;
     let route=ri>=0?routeOf([x.cells[ri]]):routeOf(x.cells);
     if(isDeh1&&routeIdentity.size&&route&&!routeIdentity.has(norm(route))){
       if(!x.dcslHint&&!x.gridCandidate)return null;
       const near=[...routeIdentity.keys()].filter(k=>!exactDeh1Routes.has(k)&&deh1RouteDistance(route,k)<=1);
       if(near.length!==1)return null;
       route=near[0];
     }
     const amazon=ti>=0?timeOf([x.cells[ti]]):timeOf(x.cells),staging=si>=0?clean(x.cells[si]):(stageOf(x.cells)||stageLoose(x.cells.join(" ")));
     if(!route||!amazon||(!staging&&!x.directLoadTime))return null;
     const trid=x.cells.map(clean).find(v=>/^A[A-Z0-9]{8,}$/i.test(v)),explicit=ni>=0?clean(x.cells[ni]):"",sourceColour=normaliseHex(x.rowColour),direct=Boolean(x.directLoadTime);
     const name=(isDeh1?"":norm(site)==="DDD2"?tidyDriverName(overrides[norm(route)]||ddd2RouteNames.get(norm(route))||""):"")||(trid&&driverByTrid.get(norm(trid)))||routeDrivers.get(norm(route))||((explicit&&!companyLike(explicit)&&!serviceLike(explicit))?explicit:"")||candidate(x.cells,route,amazon,staging)||"UNASSIGNED";
     // DLS2 is dispatched by staging colour, not Amazon's new Wave number.
     // Preserve that wave number only as descriptive metadata.
     const amazonWave=x.explicitWave||(wi>=0?x.cells[wi]:"");
     const stageColour=staging.match(/\b(PURPLE|BLUE|GREEN|RED|YELLOW|ORANGE)\b/i)?.[1]?.toUpperCase()||"";
     const dispatchWave=norm(site)==="DLS2"?(stageColour||(sourceColour?"COLOR_"+sourceColour.slice(1):waveOf(staging,x.cells,route,"",sourceColour))):waveOf(staging,x.cells,route,amazonWave,sourceColour);
     return{route,driver:name,amazonTime:amazon,time:direct?amazon:adjustTime(amazon,adjust),staging:staging||"",gateTime:x.gateTime||(isDeh1&&direct?deh1GateFallback(amazon):""),launchPad:x.launchPad||"",holdingLane:x.holdingLane||"",waveFinish:x.waveFinish||"",sourceY:Number.isFinite(Number(x.sourceY))?Number(x.sourceY):null,directLoadTime:direct,sourceColour,wave:dispatchWave,amazonWave:norm(site)==="DLS2"?clean(amazonWave):""};
   }).filter(Boolean);
   if(!isDeh1||!routeIdentity.size||!parsed.length)return parsed;
   const baseMap=new Map();
   for(const row of parsed){const key=norm(row.route),prev=baseMap.get(key);if(!prev||(!prev.launchPad&&row.launchPad))baseMap.set(key,row)}
   let base=[...baseMap.values()].sort((a,b)=>(a.sourceY??999999)-(b.sourceY??999999)),seen=new Set(base.map(row=>norm(row.route)));
   const templates=new Map(),candidatesByDeparture=new Map();
   for(const row of base){const departure=deh1RouteDeparture.get(norm(row.route));if(!departure)continue;const key=norm(departure),arr=candidatesByDeparture.get(key)||[];arr.push(row);candidatesByDeparture.set(key,arr)}
   for(const [departure,rows] of candidatesByDeparture){const counts=new Map();for(const row of rows){const sig=[row.wave,row.time,row.gateTime||"",row.staging||""].join("|");counts.set(sig,(counts.get(sig)||0)+1)}const best=[...counts.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0],template=rows.find(row=>[row.wave,row.time,row.gateTime||"",row.staging||""].join("|")===best)||rows[0];if(template)templates.set(departure,template)}
   const rawTemplates=[...new Map(waveRows.filter(r=>r.directLoadTime&&r.explicitWave&&timeOf(r.cells)).map(r=>{const time=timeOf(r.cells),gate=r.gateTime||"";return [[r.explicitWave,time].join("|"),{wave:r.explicitWave,time,amazonTime:time,gateTime:gate,staging:"",directLoadTime:true,sourceColour:""}]})).values()].sort((a,b)=>(toMinutes(a.time)??9999)-(toMinutes(b.time)??9999));
   const departures=[...new Set([...deh1RouteDeparture.values()].map(norm))].sort((a,b)=>(toMinutes(a)??9999)-(toMinutes(b)??9999));
   if(rawTemplates.length&&departures.length){const count=Math.min(rawTemplates.length,departures.length);for(let i=0;i<count;i++)if(!templates.has(departures[i]))templates.set(departures[i],rawTemplates[i])}
   for(const route of routeIdentity.keys()){if(seen.has(route))continue;const departure=deh1RouteDeparture.get(route),template=departure?templates.get(norm(departure)):null;if(!template)continue;base.push({...template,route,driver:routeDrivers.get(route)||"UNASSIGNED",launchPad:"",sourceY:null,recoveredFromRoutePlan:true});seen.add(route)}
   const byWave=new Map();for(const row of base){const key=[row.wave,row.time,row.gateTime||""].join("|"),arr=byWave.get(key)||[];arr.push(row);byWave.set(key,arr)}
   base=[...byWave.values()].flatMap(rows=>fillDeh1LaunchPads(rows));
   return base;
 },[waveRows,routeDrivers,driverByTrid,adjust,routeIdentity,site,deh1RouteDeparture,ddd2RouteNames,overrides]);
 const deh1Recovery=useMemo(()=>{
   if(norm(site)!=="DEH1"||!routeIdentity.size)return{eligible:false,recoverable:0,matched:0,total:routeIdentity.size,ratio:0,delta:null};
   const resolved=new Map();
   for(const row of waveRows){
     if(!row.directLoadTime)continue;
     let route=routeOf(row.cells);
     if(route&&routeIdentity.has(norm(route)))route=norm(route);
     else if(route&&(row.dcslHint||row.gridCandidate)){
       const near=[...routeIdentity.keys()].filter(key=>deh1RouteDistance(route,key)<=1);
       if(near.length!==1)continue;
       route=near[0];
     }else continue;
     const departure=deh1RouteDeparture.get(norm(route)),load=timeOf(row.cells);
     const departureMinutes=toMinutes(departure),loadMinutes=toMinutes(load);
     if(!departure||departureMinutes==null||loadMinutes==null)continue;
     resolved.set(norm(route),{departure:norm(departure),delta:departureMinutes-loadMinutes});
   }
   const matched=resolved.size,deltas=[...resolved.values()].map(x=>x.delta).filter(Number.isFinite);
   if(matched<3||deltas.length<3)return{eligible:false,recoverable:matched,matched,total:routeIdentity.size,ratio:routeIdentity.size?matched/routeIdentity.size:0,delta:null};
   const ordered=[...deltas].sort((a,b)=>a-b),median=ordered[Math.floor(ordered.length/2)],spread=ordered[ordered.length-1]-ordered[0];
   const departureGroups=new Set([...resolved.values()].map(x=>x.departure));
   const recoverable=[...routeIdentity.keys()].filter(route=>departureGroups.has(norm(deh1RouteDeparture.get(route)))).length;
   const ratio=routeIdentity.size?recoverable/routeIdentity.size:0,eligible=spread<=10&&median>=-15&&median<=60&&ratio>=.8;
   return{eligible,recoverable,matched,total:routeIdentity.size,ratio,delta:median};
 },[site,waveRows,routeIdentity,deh1RouteDeparture]);
 const effectiveRouteCompatibility=deh1Recovery.eligible?{matched:deh1Recovery.recoverable,total:routeIdentity.size,ratio:routeIdentity.size?deh1Recovery.recoverable/routeIdentity.size:1,missing:[...routeIdentity.keys()].filter(route=>!plan.some(row=>norm(row.route)===route))}:routeCompatibility;
 // DLS4 allocation must cover every Route Plan route in both directions.
 const dls4MissingRoutes=useMemo(()=>{if(norm(site)!=="DLS4"||!routeFile||!waveFile)return[];const present=new Set(plan.map(row=>norm(row.route)));return [...routeIdentity.keys()].filter(route=>!present.has(route)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))},[site,routeFile,waveFile,plan,routeIdentity]);
 const dls4UnexpectedRoutes=useMemo(()=>norm(site)==="DLS4"&&routeFile&&waveFile?waveRouteKeys.filter(route=>!routeIdentity.has(route)):[],[site,routeFile,waveFile,waveRouteKeys,routeIdentity]);
 const dls4Incomplete=dls4MissingRoutes.length>0||dls4UnexpectedRoutes.length>0;
 const routeSetMismatch=dls4Incomplete||(effectiveRouteCompatibility.total>=5&&effectiveRouteCompatibility.ratio<0.5);
 const editableRoutes=useMemo(()=>{const seen=new Set(),rows=[];for(const row of plan){const route=norm(row.route);if(seen.has(route))continue;seen.add(route);const current=autoRouteDrivers.get(route)||row.driver||"UNASSIGNED";const corrected=routeDrivers.get(route)||current;rows.push({route:row.route,current,corrected})}return rows},[plan,autoRouteDrivers,routeDrivers]);
 const openNameEditor=()=>{const draft={};for(const row of editableRoutes)draft[norm(row.route)]=row.corrected;setEditDraft(draft);setEditNamesOpen(true)};
 const applyNameEdits=()=>{const next={...overrides};for(const row of editableRoutes){const key=norm(row.route),value=tidyDriverName(editDraft[key]||"");if(value&&value!==row.current)next[key]=value;else delete next[key]}setOverrides(next);setEditNamesOpen(false);setGenerated(generated||Boolean(plan.length))};
 // Amazon Wave numbers remain visible on DLS2, but never affect colour grouping.
 const dls2AmazonWaveLabel=rows=>{const values=[...new Set((rows||[]).map(r=>clean(r.amazonWave)).filter(Boolean))];return values.length?" · "+values.map(value=>/^WAVE\s*\d+$/i.test(value)?value.replace(/^WAVE\s*/i,"Wave "):/^\d+$/.test(value)?"Wave "+value:value).join(" / "):""};
 const groups=useMemo(()=>{const m=new Map();for(const r of plan){const stg=["DZM1","DLS4"].includes(norm(site))?"ALL":r.staging?(r.staging.match(/STG[- ]?[A-Z]/i)?.[0]?.replace(" ","-").toUpperCase()||r.staging):"NO-STAGING",key=norm(site)==="DLS4"?[r.time,r.wave,"ALL"].join("|"):norm(site)==="DDD2"?[r.time,"DDD2-"+r.time,"ALL"].join("|"):[r.time,r.wave,stg].join("|");if(!m.has(key))m.set(key,[]);m.get(key).push(r)}return [...m.entries()].sort((a,b)=>(toMinutes(a[0].split("|")[0])??9999)-(toMinutes(b[0].split("|")[0])??9999)||a[0].localeCompare(b[0]))},[plan]);
 const visibleGroups=useMemo(()=>groups.filter(([k])=>!hiddenWaves.has(k)),[groups,hiddenWaves]);
 const dehWaveOptions=useMemo(()=>visibleGroups.map(([k,rows])=>{const [time,wave]=k.split("|"),gate=rows.find(r=>r.gateTime)?.gateTime||"";return{key:k,wave,time,gate,rows}}),[visibleGroups]);
 const selectedDehWave=dehWaveOptions.find(x=>x.wave===dehEditorWave)||dehWaveOptions[0]||null;
 useEffect(()=>{if(norm(site)!=="DEH1"||!dehWaveOptions.length)return;if(!dehWaveOptions.some(x=>x.wave===dehEditorWave))setDehEditorWave(dehWaveOptions[0].wave)},[site,dehWaveOptions,dehEditorWave]);
 const dzmWaveColour=(wave,rows)=>{if(norm(site)==="DLS2"){const stageColours=[...new Set((rows||[]).map(r=>clean(r.staging).match(/\b(PURPLE|BLUE|GREEN|RED|YELLOW|ORANGE)\b/i)?.[1]?.toUpperCase()).filter(Boolean))];if(stageColours.length===1&&COLORS[stageColours[0]])return COLORS[stageColours[0]];}return norm(site)==="DZM1"&&wave==="WAVE11"?"#F3B400":norm(site)==="DZM1"&&wave==="WAVE12"?"#7436A6":colourForRows(wave,rows)};
 const dzmParking=(wave,time)=>dehDisplayTime(wave,"parking",norm(site)==="DLS4"?adjustTime(time,visibleGroups.findIndex(([key])=>key.split("|")[1]===wave)===0?-20:-25):adjustTime(time,-25));
 const dzmHolding=(wave,time)=>dehDisplayTime(wave,"holding",adjustTime(time,-15));
 const dehDisplayTime=(wave,field,fallback)=>dehTimeOverrides[wave]?.[field]||fallback||"";
 const setDehTime=(wave,field,value)=>setDehTimeOverrides(prev=>({...prev,[wave]:{...(prev[wave]||{}),[field]:value}}));
 const dehFontStack=dehFontFamily==="Arial"?"Arial, Helvetica, sans-serif":dehFontFamily==="System"?"system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif":"Inter, system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif";
 const toggleWave=(key)=>setHiddenWaves(prev=>{const next=new Set(prev);if(next.has(key))next.delete(key);else next.add(key);return next});
 const atlasRows=useMemo(()=>atlasText.split(/\r?\n/).map(line=>{const tracking=atlasTrackingOf(line),route=deh1RouteOf([line])||routeOf([line]);if(!tracking||!route)return null;const trid=(line.match(/\bA[A-Z0-9]{8,}\b/i)||[])[0]?.toUpperCase()||"",wave=atlasWaveOf(line),name=(trid&&driverByTrid.get(norm(trid)))||routeDrivers.get(norm(route))||"";return{tracking,route,trid,wave,name}}).filter(Boolean),[atlasText,driverByTrid,routeDrivers]);
 const atlasDriverRows=useMemo(()=>atlasRows.map(r=>`${r.tracking} - ${r.route} - ${r.name||"DRIVER NOT FOUND"}`).join("\n"),[atlasRows]); const atlasOutput=useMemo(()=>atlasTemplate.replaceAll("{count}",String(atlasRows.length)).replaceAll("{rows}",atlasDriverRows),[atlasTemplate,atlasRows.length,atlasDriverRows]);
 const clear=()=>{if(!confirm("Clear current Wave Plan?"))return;setRouteFile(null);setWaveFile(null);setRouteRows([]);setWaveRows([]);setOverrides({});setEditDraft({});setEditNamesOpen(false);setDismissedConflicts(new Set());setHiddenWaves(new Set());setDehTimeOverrides({});setGenerated(false);if(routeInput.current)routeInput.current.value="";if(waveInput.current)waveInput.current.value=""};
 const generate=()=>{if(dls4Incomplete){alert(`DLS4 Wave Plan incomplete: ${plan.length}/${routeIdentity.size} routes. Missing: ${dls4MissingRoutes.join(", ")||"none"}. Unexpected: ${dls4UnexpectedRoutes.join(", ")||"none"}. Paste the complete allocation, including staging locations, before generating.`);setGenerated(false);return}if(!plan.length){alert(norm(site)==="DEH1"?`No DEH1 routes were recognised from ${waveFile?.name||"the file"}. Please upload screenshots where the Wave number, Load Time and Route column are visible.`:norm(site)==="DZM1"?`No DZM1 route + loading-time pairs were recognised from ${waveFile?.name||"the file"}. Check that the spreadsheet contains DCSL route codes, wave numbers and loading times. If this is a new layout, share the original Excel file so it can be supported safely.`:`No usable route + time pairs were recognised from ${waveFile?.name||"the file"}. OCR found ${waveRows.length} route candidates. The parser accepts SA_Axx morning routes, CA_Axxx afternoon routes and CB_Axx Cycle 2 routes.`);return}if(routeSetMismatch){const scheduleHint=scheduleAlignment?` Schedule groups align for ${scheduleAlignment.matched}/${effectiveRouteCompatibility.total} routes at ${scheduleAlignment.minutes>=0?"+":""}${scheduleAlignment.minutes} minutes, but that does not identify the correct staging route.`:"";alert(`Route Plan mismatch: only ${effectiveRouteCompatibility.matched} of ${effectiveRouteCompatibility.total} Wave Plan route codes exist in the Route Plan.${scheduleHint} MetrixIQ will not guess driver-to-staging assignments. Upload the matching Route Plan for this Wave Plan.`);setGenerated(false);return}setGenerated(true);setHistory(h=>[{id:Date.now(),date:new Date().toLocaleDateString("en-GB"),route:routeFile?.name,wave:waveFile?.name},...h].slice(0,8))};
 const [dzmSavingImage,setDzmSavingImage]=useState(false);
 const saveDzmImage=async()=>{
   if(!sheetRef.current||dzmSavingImage)return;
   // Preserve the native save/share flow on iOS; desktop browsers download directly.
   const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
   const nativeShare=isIOS&&typeof navigator.share==="function"&&typeof navigator.canShare==="function";
   const previewTab=isIOS&&!nativeShare?window.open("","_blank"):null;
   setDzmSavingImage(true);
   try{
     const {toBlob}=await import("html-to-image");
     const node=sheetRef.current;
     const blob=await toBlob(node,{pixelRatio:3,cacheBust:true,backgroundColor:"#05070a",width:920,height:node.scrollHeight,style:{width:"920px",minWidth:"920px",maxWidth:"920px",margin:"0",transform:"none",overflow:"visible"}});
     if(!blob)throw new Error("PNG rendering returned an empty image");
     const filename=`DZM1-Wave-Plan-${new Date().toISOString().slice(0,10)}.png`;
     const file=new File([blob],filename,{type:"image/png"});
     if(nativeShare&&navigator.canShare({files:[file]})){
       try{await navigator.share({files:[file],title:"DZM1 Wave Plan"});return}
       catch(error){if(error?.name==="AbortError")return;console.warn("Native DZM1 image share failed",error)}
     }
     const url=URL.createObjectURL(blob);
     if(previewTab&&!previewTab.closed){
       previewTab.location.href=url;
     }else{
       const link=document.createElement("a");link.href=url;link.download=filename;
       document.body.appendChild(link);link.click();link.remove();
       if(nativeShare)alert("Image generated. Check Downloads; if the download is blocked, open this page in Safari and try again.");
     }
     setTimeout(()=>URL.revokeObjectURL(url),120000);
   }catch(error){
     if(previewTab&&!previewTab.closed)previewTab.close();
     console.error("DZM1 Save Image failed",error);
     alert("DZM1 image could not be saved. Please try WhatsApp HD (Waves) or try again in Safari.");
   }finally{setDzmSavingImage(false)}
 };
 const exportDzmWhatsAppHd=async()=>{
   if(norm(site)!=="DZM1"||!sheetRef.current)return;
   try{
     const {toPng}=await import("html-to-image");
     const waves=Array.from(sheetRef.current.querySelectorAll("section.dzm-launch-wave"));
     if(!waves.length){alert("Generate the DZM1 Wave Plan first.");return}
     const files=[];
     for(let i=0;i<waves.length;i++){
       const node=waves[i];
       const label=(node.querySelector(".dzm-wave-title")?.textContent||"Wave-"+(i+1)).trim().replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"");
       const url=await toPng(node,{pixelRatio:3,cacheBust:true,backgroundColor:"#f2f5f9",width:920,height:node.scrollHeight,style:{width:"920px",minWidth:"920px",maxWidth:"920px",margin:"0",transform:"none",overflow:"visible"}});
       const blob=await(await fetch(url)).blob();
       files.push(new File([blob],`DZM1-${label}-WhatsApp-HD.png`,{type:"image/png"}));
     }
     if(navigator.share&&navigator.canShare?.({files})){
       await navigator.share({files,title:"DZM1 Wave Plan HD",text:"DZM1 Wave Plan — individual waves"});
       return;
     }
     for(const file of files){
       const url=URL.createObjectURL(file);
       const a=document.createElement("a");a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove();
       setTimeout(()=>URL.revokeObjectURL(url),60000);
     }
     alert("HD wave images generated separately. Send them on WhatsApp as Documents to preserve full quality.");
   }catch(e){
     if(e?.name==="AbortError")return;
     console.error("DZM1 WhatsApp HD export failed",e);
     alert("Could not create the DZM1 WhatsApp HD images. Please try again.");
   }
 };
 const exportDls4Wave=async(index)=>{
   if(norm(site)!=="DLS4"||!generated||routeSetMismatch||!sheetRef.current)return;
   const sheet=sheetRef.current;
   const waves=Array.from(sheet.querySelectorAll("section.dls4-dispatch"));
   const wave=waves[index];
   if(!wave){alert("Wave "+(index+1)+" is not available. Check hidden waves and regenerate the plan.");return}
   const header=Array.from(sheet.children).find(child=>child.tagName==="HEADER");
   const footer=Array.from(sheet.children).find(child=>child.tagName==="FOOTER");
   if(!header){alert("DCSL header is missing. Please regenerate the plan.");return}
   const exportSheet=document.createElement("div");
   exportSheet.className=sheet.className;
   exportSheet.style.cssText="width:920px;min-width:920px;max-width:920px;margin:0;transform:none;overflow:visible;position:absolute;left:-10000px;top:0;background:#ffffff";
   exportSheet.appendChild(header.cloneNode(true));
   exportSheet.appendChild(wave.cloneNode(true));
   if(footer)exportSheet.appendChild(footer.cloneNode(true));
   sheet.parentElement.appendChild(exportSheet);
   try{
     // Both the live preview and this clone use the original embedded DCSL mark.
     await Promise.all(Array.from(exportSheet.querySelectorAll("img"), image=>image.decode()));
     const {toPng}=await import("html-to-image");
     const width=920;
     const options={pixelRatio:3,cacheBust:false,backgroundColor:"#ffffff",width,height:exportSheet.scrollHeight,style:{width:width+"px",minWidth:width+"px",maxWidth:width+"px",margin:"0",transform:"none",overflow:"visible",position:"static",left:"auto",top:"auto"}};
     let dataUrl;
     try{
       dataUrl=await toPng(exportSheet,options);
       if(!dataUrl?.startsWith("data:image/png;base64,")||dataUrl.length<100)throw new Error("Empty PNG export");
     }catch(firstError){
       console.warn("DLS4 HD export retrying with system fonts and lower pixel ratio",firstError);
       dataUrl=await toPng(exportSheet,{...options,pixelRatio:2,skipFonts:true});
       if(!dataUrl?.startsWith("data:image/png;base64,")||dataUrl.length<100)throw new Error("Empty PNG export after retry");
     }
     const link=document.createElement("a");
     link.href=dataUrl;
     link.download="DLS4-Wave-"+(index+1)+"-"+new Date().toISOString().slice(0,10)+".png";
     document.body.appendChild(link);link.click();link.remove();
   }catch(error){console.error("DLS4 wave image export failed",error);alert("Could not save Wave "+(index+1)+" image. Please try again.")}
   finally{exportSheet.remove()}
 };
 const exportPng=async(share=false)=>{
   if(!sheetRef.current)return;
   try{
     const {toPng}=await import("html-to-image");
     const node=sheetRef.current;
     const exportWidth=920;
     const exportHeight=node.scrollHeight+(norm(site)==="DDD2"?36:0);
     const dataUrl=await toPng(node,{pixelRatio:3,cacheBust:true,backgroundColor:norm(site)==="DDD2"?"#ffffff":"#05070a",width:exportWidth,height:exportHeight,style:{width:exportWidth+"px",maxWidth:"none",minWidth:exportWidth+"px",margin:"0",transform:"none",overflow:"visible"}});
     const blob=await (await fetch(dataUrl)).blob();
     const file=new File([blob],`DCSL-Wave-Plan-${new Date().toISOString().slice(0,10)}.png`,{type:"image/png"});
     if(share&&navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:"DCSL Wave Plan",text:`${site} Wave Plan`});return}
     const a=document.createElement("a");a.href=dataUrl;a.download=file.name;document.body.appendChild(a);a.click();a.remove();
   }catch(e){console.error("Wave Plan image export failed",e);alert("Could not create the Wave Plan image. Please try again.")}
 };
 return <div className="waveplan-root daily-dispatch">
  <div className="waveplan-heading"><div><span className="page-kicker">SITE OPERATIONS › DAILY DISPATCH</span><h1>Daily Dispatch</h1><p>Generate the DCSL Wave Plan in the approved format.</p></div><span className={"waveplan-ready "+(generated?"ok":"")}>{generated?"✓ Ready":"Waiting for files"}</span></div>
  <div className="dispatch-tabs"><button className={tab==="wave"?"active":""} onClick={()=>setTab("wave")}>Wave Plan</button><button className={tab==="atlas"?"active":""} onClick={()=>setTab("atlas")}>Atlas</button></div>
  {tab==="atlas"?<section className="panel atlas-converter atlas-pro">
  <div className="atlas-pro-head">
    <div><span className="page-kicker">HIGH-VALUE SHIPMENTS</span><h2>Atlas Driver Converter</h2><p>Upload the High-Value Transfer Sheet or paste the Amazon message. MetrixIQ reads Tracking ID + Route and matches the driver from the Route Plan.</p></div>
    <div className="atlas-match-score"><strong>{atlasRows.filter(r=>r.name).length}</strong><span>of {atlasRows.length} matched</span></div>
  </div>
  <div className={"atlas-status-card "+atlasStatus.type}>
    <div className="atlas-status-icon">{atlasStatus.type==="success"?"✓":atlasStatus.type==="error"?"!":atlasStatus.type==="warning"?"⚠":atlasStatus.type==="reading"?"⌛":"↥"}</div>
    <div><b>{atlasStatus.type==="reading"?(atlasOcrProgress!=null?"Reading photo · "+atlasOcrProgress+"%":"Reading photo"):atlasStatus.type==="success"?"Scan complete":atlasStatus.type==="warning"?"Review scan":atlasStatus.type==="error"?"Scan needs attention":"Ready to scan"}</b><span>{atlasStatus.message}</span></div>
    {atlasImageName&&<small>{atlasImageName}</small>}
  </div>
  <div className="atlas-toolbar">
    <input ref={atlasImageInput} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>loadAtlasImage(e.target.files?.[0])}/>
    <input ref={atlasRouteInput} hidden type="file" accept=".xlsx,.xls,.csv" onChange={e=>load(e.target.files?.[0],setRouteFile,setRouteRows)}/>
    <button type="button" className="btn primary" onClick={()=>atlasImageInput.current?.click()}>📷 Upload Transfer Sheet</button>
    <button type="button" className="btn ghost" onClick={()=>atlasRouteInput.current?.click()}>{routeFile?"✓ Route Plan loaded":"↥ Load Route Plan"}</button>
    <button type="button" className="btn ghost" disabled={!atlasLastFile||atlasOcrProgress!=null} onClick={()=>atlasLastFile&&loadAtlasImage(atlasLastFile)}>↻ Retry OCR</button>
    <button type="button" className="btn ghost" onClick={()=>{setAtlasText("");setAtlasImageName("");setAtlasLastFile(null);setAtlasExpectedCount(null);setAtlasStatus({type:"idle",message:"Upload a photo or paste an Atlas message."});if(atlasImageInput.current)atlasImageInput.current.value=""}}>Clear</button>
  </div>
  <div className="atlas-workspace">
    <div className="atlas-recognised">
      <div className="atlas-section-title"><div><h3>Recognised shipments</h3><p>{atlasRows.length?atlasRows.length+" rows detected from the Atlas source.":"Nothing recognised yet."}</p></div><span>{routeFile?routeFile.name:"No Route Plan"}</span></div>
      {atlasRows.length?<div className="atlas-table-wrap"><table className="atlas-table"><thead><tr><th>Tracking ID</th><th>Route</th><th>Wave</th><th>Driver</th><th>Status</th></tr></thead><tbody>{atlasRows.map((r,i)=><tr key={r.tracking+"-"+i}><td>{r.tracking}</td><td><b>{r.route}</b></td><td>{r.wave||"—"}</td><td>{r.name||"Driver not found"}</td><td><span className={"atlas-row-status "+(r.name?"ok":"warn")}>{r.name?"Matched":"Review"}</span></td></tr>)}</tbody></table></div>:<div className="atlas-empty-state"><b>Upload an Amazon Transfer Sheet screenshot</b><span>Tracking IDs and route codes are matched by table row. Verify the preview before copying.</span></div>}
      <details className="atlas-manual"><summary>Manual input / OCR text</summary><textarea value={atlasText} onChange={e=>setAtlasText(e.target.value)} placeholder="UK tracking - Route - Wave, or paste the normal Atlas message…"/></details>
    </div>
    <div className="atlas-copy-card">
      <div className="atlas-section-title"><div><h3>Message ready to copy</h3><p>Driver names are pulled from the loaded Route Plan.</p></div></div>
      <textarea className="atlas-copy-preview" value={atlasOutput} onChange={e=>{const value=e.target.value;setAtlasTemplate(value.replace(atlasDriverRows,"{rows}").replace(String(atlasRows.length),"{count}"))}}/>
      <button className="btn primary atlas-copy-btn" disabled={!atlasRows.length||(atlasExpectedCount!=null&&atlasRows.length!==atlasExpectedCount)} onClick={()=>navigator.clipboard.writeText(atlasOutput)}>Copy message</button>
    </div>
  </div>
  {atlasExpectedCount!=null&&atlasRows.length!==atlasExpectedCount&&<div className="atlas-inline-warning">Transfer Sheet requires {atlasExpectedCount} packages, but only {atlasRows.length} are in the message. Add or correct the missing rows before copying.</div>}
  {atlasRows.some(r=>!r.name)&&<div className="atlas-inline-warning">{routeFile?"Some recognised routes do not have a driver match. Check the Route Plan or driver mapping.":"Load the Route Plan to convert recognised routes into driver names."}</div>}
  <details className="atlas-template atlas-template-collapsed"><summary>Message template</summary><textarea value={atlasTemplate} onChange={e=>setAtlasTemplate(e.target.value)}/><small>Use <b>{"{count}"}</b> for total shipments and <b>{"{rows}"}</b> where the converted list should appear.</small></details>
</section>:<>
   <section className={"smart-upload panel "+(dragging?"dragging":"")} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);smartLoad(e.dataTransfer.files)}}>
     <input ref={smartInput} hidden multiple type="file" accept=".xlsx,.xls,.csv,.tsv,.txt,image/png,image/jpeg,image/webp" onChange={e=>smartLoad(e.target.files)}/>
     <div className="waveplan-file-icon">↥</div><div><b>Smart Upload</b><span>Drop Route Plan + one or more Wave Plan images here, or choose files</span><small>Multiple Wave Plan screenshots are merged into one dispatch plan automatically.</small></div><button className="btn primary" onClick={()=>smartInput.current?.click()}>Choose files</button>
     <div className="smart-upload-status">{routeFile?<span>✓ {routeFile.name} <b>Route Plan</b></span>:<span className="warn">Route Plan not loaded</span>}{waveFile?<span>✓ {waveFile.name} <b>Wave Plan</b></span>:<span className="warn">Wave Plan not loaded</span>}{uploadStatus.filter(x=>!["Route Plan","Wave Plan"].includes(x.kind)).map((x,i)=><span key={x.name+i} className={x.kind==="Needs review"?"warn":""}>✓ {x.name} <b>{x.kind}</b></span>)}</div>
     <div className="smart-upload-manual"><button onClick={()=>routeInput.current?.click()}>Route Plan {routeFile?"✓":""}</button><button onClick={()=>waveInput.current?.click()}>Wave Plan {waveFile?"✓":""}</button></div>
     {norm(site)==="DLS4"&&<div style={{fontSize:13,fontWeight:700,color:routeFile?"#176e4b":"#9a4b10",padding:"8px 12px"}}>{routeFile?"✓ Route Plan Excel loaded — driver matching enabled":"⚠ Route Plan Excel is required for driver names. Upload it before generating."}</div>}
     {norm(site)==="DLS4"&&<div className="dls4-paste-tool" style={{marginTop:12,padding:14,border:"1px solid #d9e3ee",borderRadius:10,background:"#f8fafc"}}>
       <button type="button" className="btn ghost" onClick={()=>setDls4PasteOpen(open=>!open)}>{dls4PasteOpen?"Hide text import":"Paste Wave Plan Text (DLS4)"}</button>
       {dls4PasteOpen&&<div style={{marginTop:12,display:"grid",gap:10}}>
         <p style={{margin:0,fontSize:12,color:"#52667d"}}>Paste the Amazon message, including multiple parts. MetrixIQ reads Route Code, Time and Staging Location, then matches drivers from the Route Plan Excel.</p>
         <textarea value={dls4Paste} onChange={e=>setDls4Paste(e.target.value)} rows={9} placeholder={"DSP | Route Code | Service Type | Time | Staging Location | Wave\\nDCSL | CA_A48 | Standard Parcel Away Team 30 | 08:20 AM | STG-A.1 |"} style={{width:"100%",minHeight:180,padding:12,border:"1px solid #cbd5e1",borderRadius:8,fontFamily:"monospace",fontSize:12}}/>
         <p role="status" style={{margin:0,fontSize:13,fontWeight:800,color:"#172d40"}}>{parseDls4PastedRows(dls4Paste).records.length} valid routes pasted{routeIdentity.size?" / "+routeIdentity.size+" expected":""}. Paste all continuation messages into this same box before importing.</p>
         <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><button type="button" className="btn primary" disabled={!dls4Paste.trim()} onClick={loadDls4PastedWave}>Import Pasted Wave Plan</button><span style={{fontSize:12,color:"#52667d"}}>Replaces the current Wave Plan; Route Plan Excel stays loaded.</span></div>
       </div>}
     </div>}
     <input ref={routeInput} hidden type="file" accept=".xlsx,.xls,.csv" onChange={e=>load(e.target.files?.[0],setRouteFile,setRouteRows)}/><input ref={waveInput} hidden multiple type="file" accept=".xlsx,.xls,.csv,.tsv,image/png,image/jpeg,image/webp" onChange={e=>loadWaveFiles(e.target.files)}/>
   </section>
   {routeFile&&waveFile&&!routeSetMismatch&&routeCompatibility.total>0&&<section className="waveplan-file-match ok"><span>✓ Files matched</span><b>{effectiveRouteCompatibility.matched}/{effectiveRouteCompatibility.total} {deh1Recovery.eligible?"DCSL routes reconciled from Route Plan":"Wave Plan routes found in Route Plan"}</b><small>{routeFile.name} + {waveFile.name}</small></section>}
   {dls4Incomplete&&<section className="panel dispatch-attention waveplan-mismatch" role="alert"><div className="panel-head"><div><h2>⚠ DLS4 Wave Plan incomplete</h2><p>Recognised {plan.length} routes; Route Plan contains {routeIdentity.size}. Add the missing allocation rows before generating.</p></div><span className="panel-badge danger">{dls4MissingRoutes.length} missing</span></div>{dls4MissingRoutes.length>0&&<p><b>Missing routes:</b> {dls4MissingRoutes.map(route=>route+(routeDrivers.get(route)?" — "+routeDrivers.get(route):"")).join("; ")}</p>}{dls4UnexpectedRoutes.length>0&&<p><b>Unexpected routes:</b> {dls4UnexpectedRoutes.join(", ")}</p>}<p>Loading times and staging locations must come from the actual allocation. No routes will be silently dropped or assigned guessed staging.</p></section>}
   {routeFile&&waveFile&&routeSetMismatch&&!dls4Incomplete&&<section className="panel dispatch-attention waveplan-mismatch"><div className="panel-head"><div><h2>⚠ Route Plan does not match this Wave Plan</h2><p>Only <b>{effectiveRouteCompatibility.matched} of {effectiveRouteCompatibility.total}</b> Wave Plan route codes exist in the uploaded Route Plan. These files are from different route sets or a stale plan is still selected. Driver-to-staging assignments cannot be recovered safely from different route codes.</p></div><span className="panel-badge danger">{effectiveRouteCompatibility.matched}/{effectiveRouteCompatibility.total} matched</span></div>{scheduleAlignment&&<p className="waveplan-mismatch-note">The time groups appear related: {scheduleAlignment.matched}/{effectiveRouteCompatibility.total} slots align at {scheduleAlignment.minutes>=0?"+":""}{scheduleAlignment.minutes} minutes. This is useful for diagnosis, but it is not enough to identify which driver belongs to each staging position.</p>}<p className="waveplan-mismatch-files"><b>Route Plan:</b> {routeFile.name}<br/><b>Wave Plan:</b> {waveFile.name}</p></section>}
   {conflicts.length>0&&<section className="panel dispatch-attention"><div className="panel-head"><div><h2>⚠ Driver identity needs attention</h2><p>More than one TRID was detected on these routes. Choose the correct driver or type the name manually.</p></div><button className="btn ghost" onClick={()=>setDismissedConflicts(new Set(conflicts.map(([r])=>r)))}>Done / Hide</button></div>{conflicts.map(([route,v])=><div className="identity-fix" key={route}><b>{route}</b><span>{v.trids.join(" / ")}</span><select value={overrides[route]||""} onChange={e=>setOverrides(o=>({...o,[route]:e.target.value}))}><option value="">Select driver…</option>{v.trids.map(t=>driverByTrid.get(t)&&<option key={t} value={driverByTrid.get(t)}>{driverByTrid.get(t)} · {t}</option>)}</select><input placeholder="or type driver name" value={overrides[route]||""} onChange={e=>setOverrides(o=>({...o,[route]:e.target.value}))}/><button className="btn ghost" onClick={()=>setDismissedConflicts(d=>new Set([...d,route]))}>✓ Save & close</button></div>)}</section>}
   {norm(site)!=="DZM1"&&<section className="panel waveplan-settings"><h2>⚙ Settings</h2><div className="dispatch-settings-grid"><label>Time adjustment<div className="time-adjust"><button onClick={()=>setAdjust(v=>v-5)}>−</button><input type="number" value={adjust} onChange={e=>setAdjust(Number(e.target.value)||0)}/><button onClick={()=>setAdjust(v=>v+5)}>+</button><span>minutes</span></div><small>{waveRows.some(r=>r.directLoadTime)?"Matrix Wave Plan loading times are kept exactly as supplied.":"Negative subtracts; positive adds to Amazon time."}</small></label><label>● Detect wave colours automatically</label><label>● {waveRows.some(r=>r.directLoadTime)?"Use supplied gate / holding time":"Group by staging location"}</label><label>Site / Station <strong>{site}</strong></label><label>Date <strong>{new Date().toLocaleDateString("en-GB")}</strong></label><label>Text size<select value={planFontSize} onChange={e=>setPlanFontSize(e.target.value)}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select><small>Changes preview and Ready to Send image.</small></label></div></section>}
   <section className="panel wave-hide-clean"><div><h2>◉ Hide Wave</h2><p>Select waves to hide from the generated plan. Data is never deleted.</p></div><div className="wave-hide-clean-grid">{groups.length?groups.map(([k,rows])=>{const [time,wave,stg]=k.split("|"),hidden=hiddenWaves.has(k),waveColour=dzmWaveColour(wave,rows),textColour=waveTextColour(waveColour);return <button type="button" key={k} className={"wave-choice "+wave.toLowerCase()+" "+(hidden?"off":"")} style={{background:waveColour,color:textColour,borderColor:waveColour}} onClick={()=>toggleWave(k)}><i/><span><b>{norm(site)==="DLS4"?waveLabel(wave)+" · "+time:norm(site)==="DDD2"?"LOAD "+time:waveLabel(wave)+(norm(site)==="DLS2"?dls2AmazonWaveLabel(rows):"")+" "+time}</b><small>{norm(site)==="DEH1"?`${rows.length} drivers`:<>{stg==="NO-STAGING"?(rows.find(r=>r.gateTime)?.gateTime?`Gate ${rows.find(r=>r.gateTime)?.gateTime}`:"No staging"):stg} · {rows.length} drivers</>}</small></span><em>{hidden?"Hidden":"Shown"}</em></button>}):<span className="muted">Generate a plan to manage waves.</span>}</div></section>
   <div className="waveplan-actions clean"><button className="btn primary" disabled={!waveFile&&!(norm(site)==="DLS4"&&dls4Paste.trim())} onClick={()=>{if(norm(site)==="DLS4"&&dls4Paste.trim()&&!waveFile){loadDls4PastedWave();return}if(norm(site)==="DLS4"&&!routeFile){alert("Upload the Route Plan Excel first to match driver names. The Wave Plan text can be pasted separately.");return}generate()}}>↻ Generate Wave Plan</button><button className="btn ghost waveplan-edit-names" disabled={!plan.length} onClick={openNameEditor}>✎ Edit Driver Names</button>{norm(site)==="DZM1"?<button className="btn ghost waveplan-save-image" disabled={!generated||routeSetMismatch||dzmSavingImage} onClick={saveDzmImage}>{dzmSavingImage?"⏳ Creating Image...":"↓ Save Image"}</button>:<button className="btn ghost waveplan-save-image" disabled={!generated||routeSetMismatch} onClick={()=>exportPng(false)}>↓ Save Image</button>}{norm(site)==="DLS4"&&generated&&!routeSetMismatch&&visibleGroups.map(([key],index)=><button key={"save-"+key} className="btn ghost waveplan-save-image" onClick={()=>exportDls4Wave(index)}>↓ Save Wave {index+1} Image</button>)}{norm(site)==="DZM1"&&<button className="btn ghost waveplan-save-image" disabled={!generated||routeSetMismatch} onClick={exportDzmWhatsAppHd}>↗ WhatsApp HD (Waves)</button>}<button className="btn ghost danger" onClick={clear}>Clear</button><button className="btn success ready" disabled={!generated||routeSetMismatch} onClick={()=>exportPng(true)}>↗ Ready to Send</button></div>
   
   <section className="waveplan-workspace"><aside><article className="panel waveplan-summary"><h2>Summary</h2>{visibleGroups.map(([k,v])=>{const [baseTime,wave]=k.split("|"),waveColour=dzmWaveColour(wave,v),shownTime=dehDisplayTime(wave,"load",baseTime);return <p key={k}><i style={{background:waveColour}}/><span>{norm(site)==="DLS4"?waveLabel(wave):norm(site)==="DDD2"?"LOAD "+shownTime:waveLabel(wave)}</span><b>{v.length} drivers · {shownTime}</b></p>})}<footer>Total <b>{visibleGroups.reduce((sum,[,rows])=>sum+rows.length,0)} drivers</b>{hiddenWaves.size?<small> · {hiddenWaves.size} wave hidden</small>:null}</footer></article><article className="panel waveplan-history"><h2>Recent Uploads</h2>{history.length?history.map(x=><div key={x.id}><p><b>{x.date}</b><small>✓ Generated</small><span>{x.route} + {x.wave}</span></p><button onClick={()=>setHistory(h=>h.filter(y=>y.id!==x.id))}>Delete</button></div>):<p className="muted">No generated plans in this session.</p>}</article></aside>
   <article className="panel waveplan-preview"><div className="panel-head deh-preview-head"><div><h2>Wave Plan Preview</h2><p>DCSL format · ordered chronologically · driver names cleaned and deduplicated.</p></div>{generated&&selectedDehWave?<div className="deh-preview-controls"><div className="deh-control-block"><span className="deh-control-title">◷ Time Settings</span><select className="deh-wave-select" value={dehEditorWave} onChange={e=>setDehEditorWave(e.target.value)}>{dehWaveOptions.map(x=><option key={x.key} value={x.wave}>{norm(site)==="DLS4"?waveLabel(x.wave)+" · "+x.time:norm(site)==="DDD2"?"LOAD "+x.time:waveLabel(x.wave)}</option>)}</select>{norm(site)!=="DEH1"&&selectedDehWave.gate&&<label><span>Gate Time</span><input type="text" inputMode="numeric" value={dehDisplayTime(selectedDehWave.wave,"gate",selectedDehWave.gate)} onChange={e=>setDehTime(selectedDehWave.wave,"gate",e.target.value)} placeholder="11:50"/></label>}<label><span>Load Time</span><input type="text" inputMode="numeric" value={dehDisplayTime(selectedDehWave.wave,"load",selectedDehWave.time)} onChange={e=>setDehTime(selectedDehWave.wave,"load",e.target.value)} placeholder="12:20"/></label>{["DZM1","DLS4"].includes(norm(site))&&<><label><span>{norm(site)==="DLS4"?"Parking":"Parking · 1st Floor"}</span><input type="text" value={dzmParking(selectedDehWave.wave,selectedDehWave.time)} onChange={e=>setDehTime(selectedDehWave.wave,"parking",e.target.value)} placeholder="12:05 PM"/></label>{norm(site)==="DZM1"&&<label><span>Holding · 0 Floor</span><input type="text" value={dzmHolding(selectedDehWave.wave,selectedDehWave.time)} onChange={e=>setDehTime(selectedDehWave.wave,"holding",e.target.value)} placeholder="12:15 PM"/></label>}</>}</div>{norm(site)==="DEH1"&&<><div className="deh-control-divider"/><div className="deh-control-block deh-text-settings"><span className="deh-control-title">A&nbsp; Text Settings</span><select value={dehFontFamily} onChange={e=>setDehFontFamily(e.target.value)}><option value="Inter">Inter</option><option value="System">System</option><option value="Arial">Arial</option></select><button type="button" aria-label="Decrease font size" onClick={()=>setDehFontPx(v=>Math.max(10,v-1))}>A−</button><output>{dehFontPx}</output><button type="button" aria-label="Increase font size" onClick={()=>setDehFontPx(v=>Math.min(18,v+1))}>A+</button><button type="button" className={dehBold?"active":""} onClick={()=>setDehBold(v=>!v)}><b>B</b></button><button type="button" className={dehItalic?"active":""} onClick={()=>setDehItalic(v=>!v)}><i>I</i></button><button type="button" className={dehUnderline?"active":""} onClick={()=>setDehUnderline(v=>!v)}><u>U</u></button></div></>}</div>:null}</div>{generated?<div className={"dcsl-sheet font-"+planFontSize+(norm(site)==="DEH1"?" deh1-polished":"")+(norm(site)==="DDD2"?" ddd2-sheet":"")+(norm(site)==="DLS4"?" dls4-sheet":"")} style={norm(site)==="DEH1"?{"--deh-body-font-size":dehFontPx+"px","--deh-body-font-family":dehFontStack,"--deh-body-font-weight":dehBold?"800":"650","--deh-body-font-style":dehItalic?"italic":"normal","--deh-body-text-decoration":dehUnderline?"underline":"none"}:undefined} ref={sheetRef}><header><div className="dcsl-brand"><img className="dcsl-mark-image" src={DCSL_LOGO_SRC} alt="DCSL logo mark" /><div><strong className="dcsl-logo">DCSL</strong><small>DELIVERING A BRIGHTER TOMORROW</small></div></div><div className="dcsl-title"><h3>Wave Plan</h3><span>▣ {new Date().toLocaleDateString("en-GB",{weekday:"long",day:"2-digit",month:"long",year:"numeric"})}</span></div><div className="dcsl-site"><b>{site}</b><span>{norm(site)==="DZM1"?"LANES A / B":norm(site)==="DEH1"?"LOAD TIME":plan.some(r=>r.staging)?"STG - A":"GATE / HOLDING"}</span></div><div className="dcsl-values"><span>PEOPLE</span><span>ROUTES</span><span>PERFORMANCE</span></div></header>{norm(site)!=="DEH1"&&norm(site)!=="DZM1"&&norm(site)!=="DDD2"&&norm(site)!=="DLS4"&&<div className="dcsl-columns"><b>ROUTE</b><b>DRIVER NAME</b><b>◷ &nbsp; {norm(site)==="DLS2"?"ARRIVAL TIME":"LOAD TIME"}</b><b>⌖ &nbsp; {plan.some(r=>r.staging)?"STAGING":"GATE / HOLDING"}</b></div>}{visibleGroups.map(([k,rows])=>{const [time,wave,stg]=k.split("|"),waveColour=dzmWaveColour(wave,rows),textColour=waveTextColour(waveColour),ddd=norm(site)==="DDD2",gate=rows.find(r=>r.gateTime)?.gateTime||"",deh=norm(site)==="DEH1",shownGate=dehDisplayTime(wave,"gate",gate),shownLoad=dehDisplayTime(wave,"load",time),dzm=norm(site)==="DZM1",parking=dzmParking(wave,time),holding=dzmHolding(wave,time);return <section key={k} className={norm(site)==="DLS4"?"dls4-dispatch "+(visibleGroups.findIndex(([groupKey])=>groupKey===k)===0?"dls4-wave-one":"dls4-wave-two"):dzm?"dzm-launch-wave":ddd?"ddd2-wave":"dcsl-wave wave-"+wave.toLowerCase()} style={dzm?{display:"block",background:"#f2f5f9",color:"#12243c",padding:0,margin:0,minHeight:0}:{"--wave":waveColour,"--wave-text":textColour}}>{norm(site)==="DLS4"?<><header className="dls4-dispatch-head"><div className="dls4-unified-top"><div className="dls4-brand-lockup"><img className="dls4-logo-image" src={DCSL_LOGO_SRC} alt="DCSL logo"/><div><strong>DCSL</strong><small>DELIVERING A BRIGHTER TOMORROW</small></div></div><div className="dls4-dispatch-title"><h3>{site} · {waveLabel(wave).toUpperCase()}</h3><p>{new Date().toLocaleDateString("en-GB",{weekday:"long",day:"2-digit",month:"long",year:"numeric"})}</p></div><div className="dls4-parking-line"><span>IN PARKING</span><strong>{dzmParking(wave,time)}</strong></div></div></header>{["A","B"].map(letter=>{const subset=rows.filter(r=>(String(r.staging||"").match(/STG[- ]?([A-Z])/i)||[])[1]?.toUpperCase()===letter).sort((a,b)=>String(a.staging||"").localeCompare(String(b.staging||""),undefined,{numeric:true})||String(a.route||"").localeCompare(String(b.route||""),undefined,{numeric:true}));if(!subset.length)return null;return <article key={letter} className={"dls4-staging dls4-staging-"+letter.toLowerCase()}><header className="dls4-staging-head"><div><h3>STAGING {letter}</h3><p>{subset.length} ROUTES · {subset.length} DRIVERS</p></div></header><table className="dls4-route-table"><colgroup><col style={{width:"19%"}}/><col style={{width:"53%"}}/><col style={{width:"28%"}}/></colgroup><thead><tr><th>ROUTE</th><th>DRIVER NAME</th><th>STAGING</th></tr></thead><tbody>{subset.map((r,i)=><tr key={r.route+"-"+i}><td className="dls4-route-code">{r.route}</td><td className="dls4-driver-name">{r.driver}</td><td><span className="dls4-staging-pill">{r.staging||"—"}</span></td></tr>)}</tbody></table></article>})}{rows.some(r=>!/STG[- ]?[AB]/i.test(String(r.staging||"")))&&<aside className="dls4-unmatched">Review staging for {rows.filter(r=>!/STG[- ]?[AB]/i.test(String(r.staging||""))).length} unmatched routes.</aside>}<footer className="dls4-wave-footer"><span className="dls4-footer-motto">ONE TEAM · SAFER DELIVERIES · STRONGER TOMORROW</span><span className="dls4-footer-brand"><strong>DCSL</strong> <span>DRIVE · DELIVER · SUCCEED</span></span><span className="dls4-footer-site">DLS4 · Make It Happen</span></footer></>:ddd?<><header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,padding:"15px 20px",background:time===visibleGroups[0]?.[0]?.split("|")[0]?"#246fbb":"#19845f",borderLeft:"7px solid "+(time===visibleGroups[0]?.[0]?.split("|")[0]?"#124d89":"#106342"),color:"#ffffff"}}><div><small style={{display:"block",fontSize:11,fontWeight:800,letterSpacing:1.2}}>WAVE {visibleGroups.findIndex(([groupKey])=>groupKey===k)+1} · LOAD TIME</small><strong style={{display:"block",fontSize:27,lineHeight:1.25}}>{shownLoad}</strong></div><b style={{fontSize:13}}>{rows.length} DRIVERS · STAGING {[...new Set(rows.map(row=>(row.staging.match(/STG[- ]?([A-Z])/i)||[])[1]).filter(Boolean))].join(" / ")||"—"}</b></header><div style={{display:"grid",gridTemplateColumns:"46px minmax(220px,1fr) 135px 115px",gap:8,padding:"10px 16px",background:"#f0f4f8",fontSize:11,fontWeight:900,color:"#52677d",letterSpacing:".04em"}}><span>#</span><span>DRIVER NAME</span><span>ROUTE</span><span>STAGING</span></div>{rows.map((r,i)=><div key={r.route+"-"+i} style={{display:"grid",gridTemplateColumns:"46px minmax(220px,1fr) 135px 115px",gap:8,alignItems:"center",padding:"12px 16px",background:i%2?"#f7f9fc":"#fff",borderBottom:"1px solid #cfdce8",fontFamily:"Arial,Helvetica,sans-serif",color:"#1b344b"}}><b style={{fontSize:13,color:"#37638b"}}>{i+1}</b><strong style={{fontSize:15,fontWeight:800}}>{r.driver.toUpperCase()}</strong><b style={{fontSize:13,color:"#235f9e"}}>{r.route}</b><b style={{fontSize:13,color:"#17694f"}}>{r.staging||"—"}</b></div>)}</>:deh?<><header className="deh-wave-summary"><div className="deh-wave-name"><small>DISPATCH WAVE</small><strong>{waveLabel(wave).toUpperCase()}</strong><span>{rows.length} drivers</span></div><div className="deh-wave-time load"><small>LOAD TIME</small><strong>{shownLoad}</strong></div></header><div className="deh-wave-columns"><b>ROUTE</b><b>DRIVER NAME</b><b>LOAD TIME</b></div></>:dzm?<><div className="dzm-wave-banner" style={{background:wave==="WAVE7"?"#1169d9":wave==="WAVE10"?"#07834b":wave==="WAVE13"?"#7922b9":visibleGroups[0]?.[0]===k?"#07834b":"#7922b9"}}><strong className="dzm-wave-title">{waveLabel(wave).toUpperCase()}</strong><div className="dzm-wave-times">{[["PARKING","1ST FLOOR",parking],["HOLDING","0 FLOOR",holding],["LOAD","",shownLoad]].map(([label,floor,time])=><div className="dzm-wave-time" key={label}><span className="dzm-time-label">{label}{floor?<small> · {floor}</small>:null}</span><strong>{time}</strong></div>)}</div></div><div className="dzm-pads">{["A","B","C",""].filter(pad=>rows.some(r=>pad?r.launchPad===pad:!["A","B","C"].includes(r.launchPad))).map(pad=><div className="dzm-pad" key={pad}><div className="dzm-pad-heading" style={{background:pad==="A"?"#dceeff":pad==="B"?"#dcf9e7":pad==="C"?"#fff0c7":"#e9eef6"}}>{pad?`LAUNCH PAD ${pad}`:"ROUTES"}</div><div className="dzm-pad-row dzm-pad-labels"><div>ROUTE</div><div>DRIVER NAME</div><div>HOLDING</div><div>STAGING</div></div>{rows.filter(r=>pad?r.launchPad===pad:!["A","B","C"].includes(r.launchPad)).map((r,i)=><div className="dzm-pad-row" key={r.route+"-"+i} style={{background:i%2?"#f4f7fb":"#fff"}}><div className="dzm-route" style={{fontFamily:"Arial, Helvetica, sans-serif",fontSize:"11px",lineHeight:"14px",fontWeight:900,WebkitTextSizeAdjust:"none",textSizeAdjust:"none"}}>{r.route}</div><div className="dzm-driver" style={{fontFamily:"Arial, Helvetica, sans-serif",fontSize:"11px",lineHeight:"14px",fontWeight:700,WebkitTextSizeAdjust:"none",textSizeAdjust:"none"}}>{r.driver.toUpperCase()}</div><div style={{fontFamily:"Arial, Helvetica, sans-serif",fontSize:"11px",lineHeight:"14px",fontWeight:700,WebkitTextSizeAdjust:"none",textSizeAdjust:"none"}}>{r.holdingLane||"—"}</div><div style={{fontFamily:"Arial, Helvetica, sans-serif",fontSize:"11px",lineHeight:"14px",fontWeight:700,WebkitTextSizeAdjust:"none",textSizeAdjust:"none"}}>{r.staging||"—"}</div></div>)}</div>)}</div></>:<>{norm(site)==="DLS2"?<header className="dls2-unified-header"><div className="dls4-unified-top"><strong className="dls4-brand-mark">DCSL</strong><div className="dls4-dispatch-title"><h3>{site} · {waveLabel(wave).toUpperCase()}</h3><p>{new Date().toLocaleDateString("en-GB",{weekday:"long",day:"2-digit",month:"long",year:"numeric"})}</p></div></div><div className="dls4-unified-bottom"><div className="dls4-parking-line"><span>ARRIVAL TIME</span><strong>{shownLoad}</strong></div><div className="dls4-staging-tags"><span>{stg==="NO-STAGING"?"STAGING —":stg.replace("-"," ")}</span></div></div></header>:<h4>{waveLabel(wave).toUpperCase()}&nbsp; - &nbsp;{shownLoad}{shownGate?` · GATE ${shownGate}`:stg!=="NO-STAGING"?` ${stg.replace("-"," ")}`:""}</h4>}{rows.map((r,i)=><div className={deh?"deh-driver-row":""} key={r.route+"-"+i}><b>{r.route}</b><strong>{r.driver.toUpperCase()}</strong>{deh?<span className="dcsl-load">{shownLoad||"—"}</span>:<><span>{shownLoad}</span><em>{r.staging||r.gateTime||"—"}</em></>}</div>)}</>}</section>})}<footer><div className="dcsl-foot-team"><b>●●●</b><span>ONE TEAM<br/>SAFER DELIVERIES<br/>STRONGER TOMORROW</span></div><div className="dcsl-foot-brand"><strong>DCSL</strong><span>DRIVE &nbsp;|&nbsp; DELIVER &nbsp;|&nbsp; SUCCEED</span></div><div className="dcsl-foot-site"><b>{site}</b><span>Make It Happen</span></div></footer></div>:<div className="waveplan-empty">Upload Route Plan + Wave Plan and select <b>Generate Wave Plan</b>.</div>}</article></section>
  </>}
  <style jsx global>{`
/* DLS4: isolated premium dispatch table. Do not reuse legacy wave-grid styling. */
.daily-dispatch .dcsl-sheet.dls4-sheet{background:#f4f7fa!important;color:#172c43!important;border:1px solid #dbe4ed!important;border-radius:10px!important;overflow:hidden!important}
.daily-dispatch .dcsl-sheet.dls4-sheet section.dls4-dispatch{display:block!important;background:#f4f7fa!important;padding:0 0 17px!important;border:0!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head{display:flex!important;justify-content:space-between!important;align-items:center!important;gap:22px!important;padding:18px 22px!important;background:#162d46!important;color:#fff!important;border-bottom:4px solid #3baf87!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch.dls4-wave-two .dls4-dispatch-head{background:#62328d!important;border-bottom-color:#d7a5f3!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch.dls4-wave-two .dls4-dispatch-title small{color:#e8c8ff!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch.dls4-wave-two .dls4-time-card:not(.loading){background:#7948a3!important;border-color:#a77ac7!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch.dls4-wave-two .dls4-time-card.loading{background:#f2e7ff!important;border-color:#d9bdf4!important;color:#572481!important}
.daily-dispatch .dls4-dispatch-title small{color:#8bd9c7!important;font-size:11px!important;font-weight:800!important;letter-spacing:.13em!important}
.daily-dispatch .dls4-dispatch-title h3{color:#fff!important;font-size:21px!important;margin:5px 0 4px!important;line-height:1.2!important;font-weight:900!important}
.daily-dispatch .dls4-dispatch-title p{color:#c8d8e6!important;font-size:12px!important;margin:0!important;font-weight:650!important}
.daily-dispatch .dls4-times{display:flex!important;gap:10px!important;flex:none!important}
.daily-dispatch .dls4-time-card{background:#2a435f!important;border:1px solid #59738d!important;border-radius:9px!important;min-width:114px!important;padding:10px 12px!important;text-align:center!important;color:#fff!important}
.daily-dispatch .dls4-time-card.loading{background:#e8f8ef!important;border-color:#bae5ca!important;color:#164f35!important}
.daily-dispatch .dls4-time-card small{display:block!important;color:inherit!important;font-size:10px!important;font-weight:850!important;letter-spacing:.1em!important;margin-bottom:3px!important}
.daily-dispatch .dls4-time-card strong{display:block!important;color:inherit!important;font-size:25px!important;line-height:1.1!important;font-weight:900!important}
.daily-dispatch .dls4-staging{display:block!important;margin:16px 18px 0!important;background:#fff!important;border:1px solid #d8e3eb!important;border-radius:9px!important;overflow:hidden!important;box-shadow:0 3px 10px rgba(20,45,70,.055)!important}
/* DLS4: strong staging separation, visible in individual wave image exports. */
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-staging-head{background:#d9f3e5!important;border-left:7px solid #14824f!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-staging-head h3{color:#12643f!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-staging-head{background:#dcecff!important;border-left:7px solid #236fbe!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-staging-head h3{color:#18558d!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-route-table th{background:#eefaf3!important;color:#176444!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-route-table th{background:#edf5ff!important;color:#1b5d96!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card{min-width:190px!important;padding:12px 18px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card strong{font-size:34px!important}
.daily-dispatch .dls4-staging-head{display:flex!important;justify-content:space-between!important;align-items:center!important;gap:14px!important;padding:11px 17px!important;background:#e8f5ed!important;border-left:5px solid #258659!important}
.daily-dispatch .dls4-staging-b .dls4-staging-head{background:#e9f2f9!important;border-left-color:#286e9c!important}
.daily-dispatch .dls4-staging-head h3{margin:0 0 3px!important;font-size:22px!important;line-height:1.2!important;color:#21764d!important;font-weight:900!important}
.daily-dispatch .dls4-staging-b .dls4-staging-head h3{color:#24668e!important}
.daily-dispatch .dls4-staging-head p{margin:0!important;font-size:12px!important;font-weight:750!important;color:#4c6579!important}
.daily-dispatch .dls4-staging-head>span{font-size:13px!important;font-weight:800!important;background:#fff!important;border:1px solid #d0dee7!important;border-radius:20px!important;padding:5px 10px!important;color:#34556d!important}
.daily-dispatch table.dls4-route-table{width:100%!important;border-collapse:collapse!important;table-layout:fixed!important;background:#fff!important;color:#20374a!important;margin:0!important}
.daily-dispatch .dls4-route-table th{padding:10px 12px!important;background:#edf2f6!important;color:#3b566a!important;border-bottom:1px solid #cbd7e1!important;font-size:12.5px!important;letter-spacing:.045em!important;text-transform:uppercase!important;text-align:left!important;font-weight:900!important;white-space:nowrap!important}
.daily-dispatch .dls4-route-table td{padding:10px 12px!important;vertical-align:middle!important;border-bottom:1px solid #e6edf2!important;font-size:15px!important;line-height:1.35!important;color:#193249!important;text-align:left!important;white-space:normal!important;overflow:visible!important;text-overflow:clip!important}
.daily-dispatch .dls4-route-table tr:nth-child(even) td{background:#f7f9fb!important}
.daily-dispatch .dls4-route-table tr:last-child td{border-bottom:none!important}
.daily-dispatch .dls4-route-table th:first-child,.daily-dispatch .dls4-route-table td:first-child{text-align:center!important;color:#74899a!important;font-weight:800!important}
.daily-dispatch .dls4-route-table td.dls4-route-code{font-size:15px!important;font-weight:900!important;white-space:nowrap!important;color:#174f7b!important}
.daily-dispatch .dls4-route-table td.dls4-driver-name{font-size:15px!important;font-weight:800!important;overflow-wrap:break-word!important;color:#172d40!important}
.daily-dispatch .dls4-staging-pill{display:inline-block!important;min-width:72px!important;text-align:center!important;white-space:nowrap!important;background:#e9f5ed!important;color:#1f774b!important;border-radius:6px!important;padding:6px 10px!important;font-size:13px!important;font-weight:900!important}
.daily-dispatch .dls4-staging-b .dls4-staging-pill{background:#e7f1f9!important;color:#226b98!important}
.daily-dispatch .dls4-unmatched{margin:14px 18px!important;padding:10px!important;background:#fff3dd!important;color:#825b18!important;font-weight:700!important}

    /* DLS4: center and enlarge staging headings and parking time in preview and PNG exports. */
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;text-align:center!important;padding:17px 20px!important;gap:3px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head>div{width:100%!important;text-align:center!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head h3{font-size:32px!important;line-height:1.12!important;letter-spacing:.035em!important;margin:0 0 5px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head p{font-size:13px!important;letter-spacing:.04em!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-times{align-items:center!important;justify-content:center!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card{min-width:220px!important;padding:14px 22px!important;text-align:center!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card small{font-size:12px!important;letter-spacing:.13em!important;text-align:center!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card strong{font-size:43px!important;line-height:1.12!important;text-align:center!important}
    /* DLS4 WhatsApp: compact secondary header, no duplicated branding. */
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head{padding:10px 18px!important;gap:12px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-title h3{font-size:20px!important;margin:0 0 2px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-title p{font-size:10px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card{min-width:150px!important;padding:8px 13px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card small{font-size:10px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card strong{font-size:29px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head{padding:10px 16px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head h3{font-size:24px!important;margin:0 0 2px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head p{font-size:11px!important}
    /* DLS4: one consolidated header per wave; hide duplicate global banner. */
    .daily-dispatch .dcsl-sheet.dls4-sheet>header{display:none!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head{display:flex!important;align-items:center!important;justify-content:space-between!important;padding:13px 18px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-title .dls4-single-brand{display:block!important;font-size:11px!important;letter-spacing:.1em!important;color:#a9dce7!important;margin-bottom:4px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-title h3{font-size:25px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card{min-width:175px!important;padding:9px 14px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-time-card strong{font-size:32px!important}
    /* DLS4 unified export header: branding, wave, date, parking and staging together. */
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:10px!important;padding:13px 20px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-unified-top{display:flex!important;align-items:center!important;gap:20px!important;justify-content:space-between!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-brand-mark{font-size:25px!important;font-weight:950!important;letter-spacing:-.045em!important;color:#fff!important;border-right:1px solid #9eb3c7!important;padding-right:24px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-title{flex:1!important;text-align:center!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-title h3{font-size:26px!important;margin:0!important;color:#fff!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-title p{font-size:12px!important;color:#e1e9f4!important;margin-top:2px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-unified-bottom{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:14px!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-parking-line{display:flex!important;align-items:center!important;gap:12px!important;border:1px solid #8ba8c2!important;border-radius:8px!important;padding:7px 13px!important;white-space:nowrap!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-parking-line span{font-size:13px!important;font-weight:850!important;color:#fff!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-parking-line strong{font-size:27px!important;line-height:1!important;color:#ffdf58!important;font-weight:950!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-tags{display:flex!important;align-items:center!important;gap:9px!important;white-space:nowrap!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-tags span{border-radius:18px!important;padding:8px 13px!important;background:#16824b!important;color:#fff!important;font-size:12px!important;font-weight:850!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-tags span:last-child{background:#2465ac!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-tags b{color:#fff!important}
    /* DLS2 shared unified wave header */
    .daily-dispatch .dcsl-sheet:has(.dls2-unified-header)>header{display:none!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header{display:flex!important;flex-direction:column!important;gap:10px!important;background:#162d46!important;color:#fff!important;padding:13px 20px!important;border-bottom:4px solid var(--wave,#3baf87)!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-unified-top,.daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-unified-bottom{display:flex!important;justify-content:space-between!important;align-items:center!important;gap:14px!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-brand-mark{font-size:25px!important;font-weight:950!important;color:#fff!important;border-right:1px solid #9eb3c7!important;padding-right:24px!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-dispatch-title{flex:1!important;text-align:center!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-dispatch-title h3{font-size:26px!important;color:#fff!important;margin:0!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-dispatch-title p{font-size:12px!important;color:#e1e9f4!important;margin:2px 0 0!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-parking-line{display:flex!important;align-items:center!important;gap:12px!important;border:1px solid #8ba8c2!important;border-radius:8px!important;padding:7px 13px!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-parking-line span{font-size:13px!important;font-weight:850!important;color:#fff!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-parking-line strong{font-size:27px!important;color:#ffdf58!important}
    .daily-dispatch .dcsl-sheet .dls2-unified-header .dls4-staging-tags span{display:block!important;border-radius:18px!important;padding:8px 13px!important;background:var(--wave,#2465ac)!important;color:var(--wave-text,#fff)!important;font-size:12px!important;font-weight:850!important}
    /* DLS4: DLS2-style branded footer on each independently exported wave. */
    .daily-dispatch .dcsl-sheet.dls4-sheet>footer{display:none!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:14px!important;background:#071d34!important;color:#fff!important;padding:13px 18px!important;border-top:4px solid #16824b!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-two .dls4-wave-footer{border-top-color:#9a65c8!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dcsl-foot-team,.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dcsl-foot-brand,.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dcsl-foot-site{display:flex!important;align-items:center!important;gap:8px!important;flex:1!important;min-width:0!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dcsl-foot-brand{justify-content:center!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dcsl-foot-site{justify-content:flex-end!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer span{font-size:10px!important;line-height:1.3!important;color:#d6e3ee!important}
    .daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer strong,.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer b{font-size:17px!important;color:#fff!important}
    /* DLS4-only: match the original DLS2 red-mark DCSL header and solid colour tables. */
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-brand-lockup{display:flex!important;align-items:center!important;gap:10px!important;min-width:230px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-logo-image{width:54px!important;height:54px!important;object-fit:contain!important;flex:none!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-brand-lockup strong{display:block!important;color:#fff!important;font-size:32px!important;line-height:1!important;font-weight:950!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-brand-lockup small{display:block!important;color:#fff!important;font-size:8px!important;font-weight:800!important;white-space:nowrap!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging{margin:0!important;border:0!important;border-radius:0!important;box-shadow:none!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head{justify-content:center!important;text-align:center!important;border-left:0!important;border-radius:0!important;padding:10px 12px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head h3{font-size:22px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-staging-head{background:#519b40!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-staging-head{background:#265cb1!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head h3,.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head p{color:#fff!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-route-table td{background:#a6e393!important;color:#122c1b!important;border-bottom-color:#549f48!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-route-table td{background:#a5c9f5!important;color:#142b4c!important;border-bottom-color:#477cbb!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-route-table tr:nth-child(even) td{background:#98d987!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-route-table tr:nth-child(even) td{background:#96bfee!important}
/* DLS4 only: restrained high-contrast dispatch palette; preserve DLS2 and other sites. */
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-staging-head{background:#226b4b!important;border:0!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-staging-head{background:#275b91!important;border:0!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head h3,.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-head p{color:#ffffff!important;text-shadow:none!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-route-table th{background:#e4f0e9!important;color:#244c3a!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-route-table th{background:#e5edf6!important;color:#254c77!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-route-table td{background:#f7faf8!important;color:#1b2c29!important;border-bottom:1px solid #d9e7df!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-route-table td{background:#f7f9fc!important;color:#1b2b40!important;border-bottom:1px solid #dce5f0!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-route-table tr:nth-child(even) td{background:#edf5f0!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-route-table tr:nth-child(even) td{background:#edf2f8!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-pill{background:transparent!important;border:0!important;padding:0!important;color:inherit!important;font-weight:800!important}
/* DLS4-only final presentation: three columns and readable staging headings. */
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging .dls4-staging-head{display:flex!important;justify-content:center!important;align-items:center!important;text-align:center!important;padding:14px 20px!important;min-height:64px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-a .dls4-staging-head{background:#1b6048!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-staging-head{background:#244f85!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging .dls4-staging-head h3{color:#ffffff!important;opacity:1!important;font-size:23px!important;line-height:1.15!important;letter-spacing:.06em!important;font-weight:900!important;text-shadow:none!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging .dls4-staging-head p{color:#eaf4f0!important;opacity:1!important;font-size:12px!important;margin-top:5px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-b .dls4-staging-head p{color:#e8f0ff!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-route-table th:first-child,.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-route-table td:first-child{text-align:left!important;color:inherit!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-route-table td{font-size:14px!important;padding:10px 16px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-route-table th{font-size:12px!important;padding:11px 16px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging-pill{font-size:14px!important;white-space:nowrap!important}
/* DLS4 only: single compact masthead, staging bands replace the second header. */
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head{padding:0!important;min-height:0!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-unified-top{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:18px!important;padding:14px 20px!important;min-height:88px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-brand-lockup{min-width:210px!important;flex:0 0 auto!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-dispatch-title{flex:1!important;text-align:center!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-dispatch-title h3{font-size:25px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-parking-line{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:3px!important;min-width:155px!important;padding:8px 12px!important;margin:0!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-parking-line span{font-size:11px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-dispatch-head .dls4-parking-line strong{font-size:28px!important;white-space:nowrap!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging .dls4-staging-head{min-height:0!important;padding:7px 14px!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging .dls4-staging-head h3{font-size:17px!important;letter-spacing:.07em!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-staging .dls4-staging-head p{font-size:10px!important;margin-top:2px!important}
/* DLS4-only compact footer for separate wave images and continuous preview. */
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer{display:grid!important;grid-template-columns:1fr auto 1fr!important;align-items:center!important;column-gap:14px!important;min-height:0!important;height:auto!important;padding:8px 18px!important;margin:0!important;border-top:2px solid #70869c!important;background:#101d32!important;box-sizing:border-box!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dls4-footer-motto{font-size:9px!important;letter-spacing:.02em!important;line-height:1.2!important;white-space:nowrap!important;color:#d1dce9!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dls4-footer-brand{display:flex!important;align-items:center!important;gap:9px!important;white-space:nowrap!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dls4-footer-brand strong{font-size:15px!important;line-height:1!important;color:#ffffff!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dls4-footer-brand span{font-size:9px!important;color:#d1dce9!important}
.daily-dispatch .dcsl-sheet.dls4-sheet .dls4-wave-footer .dls4-footer-site{text-align:right!important;font-size:10px!important;white-space:nowrap!important;color:#ffffff!important}
/* DDD2-only print/WhatsApp layout: keep the DLS2 layout untouched. */
    .daily-dispatch .dcsl-sheet section.ddd2-wave { background:#ffffff!important; border-bottom:5px solid #e1eaf1!important; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > header { background:#edf5ff; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > div { display:grid!important; grid-template-columns:46px minmax(220px,1fr) 135px 115px!important; width:100%!important; min-height:38px!important; background:#ffffff!important; color:#1b344b!important; border-bottom:1px solid #d7e2ec!important; box-sizing:border-box!important; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > div:nth-of-type(even) { background:#f7f9fc!important; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > div > * { color:#1b344b!important; font-size:13px!important; line-height:1.3!important; text-align:left!important; padding:8px 10px!important; white-space:normal!important; overflow:visible!important; text-overflow:clip!important; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > div > strong { font-size:14px!important; font-weight:850!important; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > div > b:nth-child(3) { color:#176eaa!important; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > div:first-of-type { background:#eaf0f6!important; min-height:30px!important; }
    .daily-dispatch .dcsl-sheet section.ddd2-wave > div:first-of-type > * { color:#50687d!important; font-size:11px!important; font-weight:900!important; }
    /* DDD2 premium light theme: concise, high contrast, export-friendly. */
    .daily-dispatch .dcsl-sheet.ddd2-sheet {background:#fff!important;border:2px solid #dfe8f0!important;border-radius:12px!important;color:#20384e!important;box-shadow:0 12px 35px rgba(23,49,74,.09)!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>header {height:78px!important;background:#fff!important;border-bottom:3px solid #e4edf5!important;color:#193650!important;padding:0 22px!important}
    .daily-dispatch .ddd2-sheet .dcsl-brand {border-right:1px solid #d4e0eb!important}
    .daily-dispatch .ddd2-sheet .dcsl-brand .dcsl-logo {color:#183650!important;font-size:38px!important}
    .daily-dispatch .ddd2-sheet .dcsl-brand small {color:#71869a!important}
    .daily-dispatch .ddd2-sheet .dcsl-title h3 {color:#193650!important;font-size:28px!important}
    .daily-dispatch .ddd2-sheet .dcsl-title span {color:#647b90!important;font-size:12px!important}
    .daily-dispatch .ddd2-sheet .dcsl-site {border-left:4px solid #3181c9!important}
    .daily-dispatch .ddd2-sheet .dcsl-site b {color:#193650!important;font-size:22px!important}
    .daily-dispatch .ddd2-sheet .dcsl-site span {color:#5981a4!important;font-size:12px!important}
    .daily-dispatch .ddd2-sheet .dcsl-values {display:none!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>header {grid-template-columns:275px 1fr 105px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave {border:0!important;border-bottom:14px solid #fff!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header {min-height:70px!important;padding:10px 22px!important;border-bottom:1px solid #dbe7f1!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header strong {font-size:26px!important;letter-spacing:-.025em}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header small {font-size:10px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header b {font-size:11px!important;letter-spacing:.045em}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div {grid-template-columns:46px minmax(240px,1fr) 140px 130px!important;min-height:35px!important;border-bottom:1px solid #e5ecf2!important;gap:0!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:nth-of-type(even) {background:#f8fafc!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>* {border:0!important;text-align:left!important;padding:7px 11px!important;color:#263f56!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>strong {font-size:13px!important;line-height:1.3!important;letter-spacing:.01em!important;font-weight:800!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>b:first-child {display:flex!important;align-items:center!important;justify-content:center!important;margin:auto!important;padding:0!important;width:25px!important;height:25px!important;border-radius:7px!important;background:#edf4fa!important;color:#3b6d9b!important;font-size:11px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>b:nth-child(3) {color:#1c76b6!important;font-size:12px!important;font-weight:900!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>b:nth-child(4) {color:#526d82!important;font-size:12px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type {background:#eff4f9!important;min-height:30px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>* {font-size:10px!important;color:#6c8297!important;letter-spacing:.07em!important;font-weight:900!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>span:first-child {display:block!important;text-align:center!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>footer {height:50px!important;min-height:50px!important;background:#f1f6fa!important;color:#5a7287!important;border-top:1px solid #dce7f0!important;padding:8px 18px!important}
    .daily-dispatch .ddd2-sheet .dcsl-foot-brand strong,.daily-dispatch .ddd2-sheet .dcsl-foot-site b {color:#244b6c!important;font-size:19px!important}
    .daily-dispatch .ddd2-sheet .dcsl-foot-brand span,.daily-dispatch .ddd2-sheet .dcsl-foot-site span,.daily-dispatch .ddd2-sheet .dcsl-foot-team span {color:#638096!important;font-size:9px!important}
    .daily-dispatch .ddd2-sheet .dcsl-foot-team b {color:#3181c9!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>footer>div {height:34px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>footer>div+div {border-left:1px solid #d1dfe9!important}
    /* DDD2: stronger wave banners and easy-to-scan route/staging badges. */
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header {border-bottom:0!important;min-height:68px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header small,
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header strong,
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header b {color:#ffffff!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>header b {background:rgba(255,255,255,.18)!important;border:1px solid rgba(255,255,255,.28)!important;border-radius:8px!important;padding:8px 11px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div {grid-template-columns:46px minmax(225px,1fr) 130px 145px!important;min-height:41px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>b:nth-child(3) {display:inline-flex!important;align-items:center!important;justify-content:center!important;justify-self:start!important;min-width:91px!important;margin:4px 0!important;padding:7px 10px!important;border-radius:7px!important;background:#e7f0ff!important;border:1px solid #cfe0f8!important;color:#1d5d9f!important;font-size:13px!important;font-weight:950!important;letter-spacing:.01em!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>b:nth-child(4) {display:inline-flex!important;align-items:center!important;justify-content:center!important;justify-self:start!important;min-width:97px!important;margin:4px 0!important;padding:7px 10px!important;border-radius:7px!important;background:#e0f5e9!important;border:1px solid #bfe7d0!important;color:#12694b!important;font-size:13px!important;font-weight:950!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>b:nth-child(3),
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>b:nth-child(4) {background:transparent!important;border:0!important;padding:7px 11px!important;margin:0!important;min-width:0!important;color:#506b82!important;font-size:11px!important}
    /* DDD2: strong black typography, tighter column placement and uncropped footer. */
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div {grid-template-columns:44px minmax(0,1fr) 160px 176px!important;min-height:43px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>* {color:#101820!important;font-weight:900!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>strong {font-family:Arial,Helvetica,sans-serif!important;font-size:15px!important;color:#0b1520!important;font-weight:900!important;letter-spacing:0!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>b:nth-child(3) {color:#101820!important;font-size:14px!important;font-weight:950!important;background:#dceaff!important;border:1px solid #aacdf0!important;min-width:114px!important;justify-self:start!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div>b:nth-child(4) {color:#101820!important;font-size:14px!important;font-weight:950!important;background:#d5f0df!important;border:1px solid #9ed9b7!important;min-width:118px!important;justify-self:start!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>* {color:#263b4e!important;font-size:12px!important;font-weight:950!important;letter-spacing:.035em!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>b:nth-child(3),
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>b:nth-child(4) {background:transparent!important;border:0!important;color:#263b4e!important;min-width:0!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>footer {height:auto!important;min-height:82px!important;display:grid!important;grid-template-columns:1fr 1.1fr .9fr!important;align-items:center!important;overflow:visible!important;box-sizing:border-box!important;padding:14px 22px 18px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>footer>div {height:auto!important;min-height:45px!important;overflow:visible!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet>footer span,.daily-dispatch .dcsl-sheet.ddd2-sheet>footer b,.daily-dispatch .dcsl-sheet.ddd2-sheet>footer strong {line-height:1.4!important;white-space:normal!important}
    /* DDD2 wave-coloured column headings and visible driver separators. */
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type {background:#d7e9fb!important;border-top:1px solid #98c4ee!important;border-bottom:3px solid #80b4e5!important;min-height:38px!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave:nth-of-type(2)>div:first-of-type {background:#d5f2e2!important;border-top:1px solid #9bdbb8!important;border-bottom:3px solid #78c99c!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:first-of-type>* {color:#163b5c!important;font-size:13px!important;font-weight:950!important;letter-spacing:.045em!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave:nth-of-type(2)>div:first-of-type>* {color:#145b40!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:not(:first-of-type) {border-bottom:2px solid #c1d8ec!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave:nth-of-type(2)>div:not(:first-of-type) {border-bottom:2px solid #a5dbc0!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave>div:not(:first-of-type):nth-of-type(odd) {background:#f4f8fc!important}
    .daily-dispatch .dcsl-sheet.ddd2-sheet section.ddd2-wave:nth-of-type(2)>div:not(:first-of-type):nth-of-type(odd) {background:#f3fbf6!important}
    /* DDD2-only mobile driver-name editor; does not affect other sites. */
    @media (max-width:760px) {
      .wave-name-editor-backdrop.ddd2-editor-backdrop {position:fixed!important;inset:0!important;width:100vw!important;height:100dvh!important;z-index:9999!important;justify-content:stretch!important;overflow:hidden!important;backdrop-filter:none!important}
      .ddd2-editor-backdrop .wave-name-editor {width:100%!important;max-width:100%!important;height:100dvh!important;min-height:0!important;border:0!important;border-radius:0!important;transform:none!important;animation:none!important;box-sizing:border-box!important}
      .ddd2-editor-backdrop .wave-name-editor>header {flex:0 0 auto!important;padding:14px 16px 12px!important;gap:12px!important}
      .ddd2-editor-backdrop .wave-name-editor>header h2 {font-size:20px!important}
      .ddd2-editor-backdrop .wave-name-editor>header p {font-size:12px!important;line-height:1.35!important}
      .ddd2-editor-backdrop .wave-name-editor-info {margin:10px 12px 0!important;padding:10px!important;font-size:12px!important}
      .ddd2-editor-backdrop .wave-name-editor-table {margin:10px 12px 0!important;overflow-y:auto!important;overflow-x:hidden!important;min-height:0!important;flex:1 1 auto!important;border-radius:10px!important;-webkit-overflow-scrolling:touch}
      .ddd2-editor-backdrop .wave-name-editor-table .head {display:none!important}
      .ddd2-editor-backdrop .wave-name-editor-table .row {display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:4px!important;padding:12px!important;min-height:0!important;background:#fff!important;border-bottom:2px solid #dce9f2!important}
      .ddd2-editor-backdrop .wave-name-editor-table .row:nth-child(odd) {background:#f7fafc!important}
      .ddd2-editor-backdrop .wave-name-editor-table .row>* {min-width:0!important;padding:0!important;margin:0!important;max-width:100%!important}
      .ddd2-editor-backdrop .wave-name-editor-table .row>b {font-size:13px!important;font-weight:900!important;color:#1b5e99!important}
      .ddd2-editor-backdrop .wave-name-editor-table .row>b::before {content:"ROUTE  ";font-size:10px!important;letter-spacing:.06em!important;color:#71889b!important}
      .ddd2-editor-backdrop .wave-name-editor-table .row>span {font-size:13px!important;color:#334d63!important;line-height:1.4!important;white-space:normal!important;overflow:visible!important;text-overflow:clip!important}
      .ddd2-editor-backdrop .wave-name-editor-table .row>span::before {content:"CURRENT NAME";display:block;font-size:10px!important;letter-spacing:.06em!important;font-weight:900!important;color:#71889b!important;margin-bottom:3px}
      .ddd2-editor-backdrop .wave-name-editor-table input {display:block!important;box-sizing:border-box!important;width:100%!important;height:44px!important;font-size:16px!important;border:1px solid #b7ccdd!important;padding:0 12px!important}
      .ddd2-editor-backdrop .wave-name-editor-tip {margin:8px 12px!important;padding:9px!important;font-size:11px!important;flex:0 0 auto!important}
      .ddd2-editor-backdrop .wave-name-editor>footer {position:relative!important;flex:0 0 auto!important;display:grid!important;grid-template-columns:1fr 1.5fr!important;gap:8px!important;padding:10px 12px calc(12px + env(safe-area-inset-bottom))!important;box-shadow:0 -4px 12px rgba(18,45,68,.06)!important}
      .ddd2-editor-backdrop .wave-name-editor>footer .btn {min-width:0!important;width:100%!important;padding:12px 8px!important;font-size:13px!important;white-space:nowrap!important}
    }





  `}</style>
  {editNamesOpen&&<div className={"wave-name-editor-backdrop"+(norm(site)==="DDD2"?" ddd2-editor-backdrop":"")} onMouseDown={e=>{if(e.target===e.currentTarget)setEditNamesOpen(false)}}><aside className="wave-name-editor" role="dialog" aria-modal="true" aria-label="Edit Driver Names"><header><div><span className="page-kicker">DRIVER CLEANUP</span><h2>👥 Edit Driver Names</h2><p>Review and correct names before generating or sending the final wave plan.</p></div><button type="button" aria-label="Close name editor" onClick={()=>setEditNamesOpen(false)}>×</button></header><div className="wave-name-editor-info">ⓘ Driver names are automatically deduplicated. You can override any route manually when needed.</div><div className="wave-name-editor-table"><div className="head"><span>Route</span><span>Current name</span><span>Corrected name</span></div>{editableRoutes.map(row=>{const key=norm(row.route);return <div className="row" key={key}><b>{row.route}</b><span title={row.current}>{row.current}</span><input value={editDraft[key]??row.corrected} onChange={e=>setEditDraft(d=>({...d,[key]:e.target.value}))} aria-label={"Corrected name for "+row.route}/></div>})}</div><div className="wave-name-editor-tip">💡 Changes apply immediately to the preview after you select <b>Apply Changes</b>.</div><footer><button type="button" className="btn ghost" onClick={()=>setEditNamesOpen(false)}>Cancel</button><button type="button" className="btn primary" onClick={applyNameEdits}>✓ Apply Changes</button></footer></aside></div>}
 </div>
}
