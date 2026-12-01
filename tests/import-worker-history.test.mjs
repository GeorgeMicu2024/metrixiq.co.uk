import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fetchAllDriverMetricRows } from "../lib/data/driverMetrics.js";

test("Compact history keeps every row in page order with at most three concurrent requests",async()=>{
  const records=Array.from({length:3405},(_,i)=>({driver_id:"id-"+i,raw_dcr:i}));
  let active=0,peak=0;const requests=[];
  const db={from(table){assert.equal(table,"driver_metrics");let start,end;return {
    select(){return this},eq(k,v){assert.equal(k,"organization_id");assert.equal(v,"org");return this},order(){return this},
    range(a,b){start=a;end=b;requests.push(a);return this},
    then(resolve){active++;peak=Math.max(peak,active);return new Promise(r=>setTimeout(r,start===1000?8:1)).then(()=>{active--;return resolve({data:records.slice(start,end+1),error:null});});}
  }}};
  const rows=await fetchAllDriverMetricRows(db,"org",{compact:true});
  assert.equal(rows.length,3405);
  assert.deepEqual(rows.map(r=>r.driver_id),records.map(r=>r.driver_id));
  assert.equal(peak,3);
  assert.deepEqual(requests,[0,1000,2000,3000]);
});

test("Worker route keeps DOM-dependent and mixed batches on original parser",()=>{
  const source=fs.readFileSync("lib/imports/workerAnalysis.js","utf8");
  const start=source.indexOf("const WORKER_EXTENSIONS");
  const end=source.indexOf("function runWorker",start);
  const canAnalyse=new Function(source.slice(start,end).replace("export function","function")+";return canAnalyseInWorker;")();
  assert.equal(canAnalyse([{name:"report.xlsx"},{name:"metrics.CSV"}]),true);
  assert.equal(canAnalyse([{name:"data.json"}]),true);
  assert.equal(canAnalyse([{name:"report.xlsx"},{name:"report.pdf"}]),false);
  assert.equal(canAnalyse([{name:"report.html"}]),false);
  assert.equal(canAnalyse([]),false);
  assert.match(source,/new Worker\(new URL\("\.\/analysis\.worker\.js", import\.meta\.url\)/);
  assert.match(source,/catch \{ return analyseOnMain\(files\); \}/);
  assert.match(source,/worker\.terminate\(\)/);
  const worker=fs.readFileSync("lib/imports/analysis.worker.js","utf8");
  assert.match(worker,/await analyseFiles\(data\.files\)/);
});

test("PDF extraction retains text order and always releases the PDF worker",async()=>{
  const source=fs.readFileSync("lib/analyzer/pdf.js","utf8");
  const start=source.indexOf("async function extractPdf(");
  const end=source.indexOf("function parseRatingValue",start);
  const factory=new Function("fakePdf",source.slice(start,end).replace('await import("pdfjs-dist/legacy/build/pdf.mjs")','fakePdf')+";return extractPdf;");
  let active=0,peak=0,destroyed=0;const cleaned=[];
  const task={promise:Promise.resolve({numPages:4,async getPage(i){return {
    async getTextContent(){active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5-i));active--;return {items:[{str:"Page "+i,transform:[0,0,0,0,0,1]}]};},
    cleanup(){cleaned.push(i);}
  };}}),async destroy(){destroyed++;}};
  const read=factory({GlobalWorkerOptions:{},getDocument(){return task;}});
  const result=await read({arrayBuffer:async()=>new ArrayBuffer(1)});
  assert.deepEqual(result.pageTexts,["Page 1","Page 2","Page 3","Page 4"]);
  assert.equal(peak,3);
  assert.deepEqual(cleaned.sort(),[1,2,3,4]);
  assert.equal(destroyed,1);
  const fail=factory({getDocument(){return {promise:Promise.reject(new Error("bad PDF")),async destroy(){destroyed++;}};}});
  await assert.rejects(fail({arrayBuffer:async()=>new ArrayBuffer(1)}),/bad PDF/);
  assert.equal(destroyed,2);
});
