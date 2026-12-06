import test from "node:test";
import assert from "node:assert/strict";
import {dls4ExportLayout,paintDls4Export} from "../lib/dls4-wave-export.mjs";
const rows=Array.from({length:30},(_,i)=>({route:"CA_A"+(i+1),driver:"Driver "+(i+1),staging:i===29?"":i<15?"STG-A."+(i+1):"STG-B."+(i+1)}));
const wave={index:0,title:"DLS4 · WAVE 1",parking:"08:30 AM",loading:"08:40 AM",rows};
test("30-driver plan retains every route including unmatched staging",()=>{
  const layout=dls4ExportLayout([wave]);
  assert.equal(layout.blocks[0].groups.flatMap(g=>g.rows).length,30);
  assert.equal(layout.blocks[0].groups.at(-1).label,"REVIEW STAGING");
  const rendered=[];
  const ctx={fillRect(){},fillText(value){rendered.push(value)},drawImage(){}};
  paintDls4Export(ctx,layout,null,"Sunday, 06 December 2026");
  for(const row of rows){assert.ok(rendered.includes(row.driver));assert.ok(rendered.includes(row.route))}
  assert.ok(rendered.includes("08:30 AM"));
  assert.ok(rendered.includes("LOAD 08:40 AM"));
});
test("large plans stay within conservative iOS canvas limits",()=>{
  const layout=dls4ExportLayout([wave,{...wave,index:1},{...wave,index:2}],"large");
  assert.ok(layout.width*layout.scale<=4096);
  assert.ok(layout.height*layout.scale<=4096);
  assert.ok(layout.width*layout.height*layout.scale**2<=4000000.001);
  assert.equal(layout.blocks.flatMap(w=>w.groups.flatMap(g=>g.rows)).length,90);
});
