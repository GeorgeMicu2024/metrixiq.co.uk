import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fetchMentorMappingDrivers, fetchMentorMappingRows } from "../lib/data/mentorMapping.js";

test("Invitation redemption failures prevent any workspace creation or membership lookup",async()=>{
  const source=fs.readFileSync("lib/data/workspace.js","utf8");
  const start=source.indexOf("export async function loadWorkspaceShellContext(");
  const end=source.indexOf("export async function loadWorkspaceContext(",start);
  const fn=new Function(source.slice(start,end).replace("export async function","async function")+";return loadWorkspaceShellContext;")();
  const db={rpc(name){assert.equal(name,"redeem_my_pending_invites");return Promise.resolve({error:new Error("invite unavailable")});},from(){throw new Error("Unexpected workspace lookup");}};
  await assert.rejects(fn(db,{id:"user"}),/invite unavailable/);
});

test("eMentor mapping directory loads all 1105 drivers in stable order",async()=>{
  const rows=Array.from({length:1105},(_,i)=>({id:"driver-"+i}));
  const pages=[];
  const db={from(table){assert.equal(table,"drivers");return {select(){return this},eq(k,v){assert.equal(k,"organization_id");assert.equal(v,"org");return this},order(){return this},range(a,b){pages.push([a,b]);return Promise.resolve({data:rows.slice(a,b+1),error:null});}}}};
  assert.deepEqual(await fetchMentorMappingDrivers(db,"org"),rows);
  assert.deepEqual(pages,[[0,999],[1000,1999]]);
});

test("eMentor reconciliation reads aliases beyond the first page and materializes known mapping",async()=>{
  const aliases=Array.from({length:1105},(_,i)=>({alias_normalized:"key-"+i,driver_id:"driver-"+i}));
  const rows=[{id:"rec",status:"open",payload:{driver:{mentorHash:"key-1104"}}}];
  const calls=[];
  const db={from(table){const data=table==="driver_aliases"?aliases:rows;return {select(){return this},eq(){return this},order(){return this},range(a,b){return Promise.resolve({data:data.slice(a,b+1),error:null});}}},rpc(name,args){calls.push([name,args]);return Promise.resolve({error:null});}};
  const result=await fetchMentorMappingRows(db,"org");
  assert.equal(result[0].matched_driver_id,"driver-1104");
  assert.equal(result[0].auto_materialized,true);
  assert.deepEqual(calls,[["resolve_mentor_unmatched_record",{p_organization_id:"org",p_record_id:"rec",p_driver_id:"driver-1104"}]]);
});

test("Driver profile ignores obsolete history on workspace changes or when another driver opens",()=>{
  const source=fs.readFileSync("components/DashboardClient.jsx","utf8");
  const open=source.slice(source.indexOf("async function openDriver("),source.indexOf("const routedActive"));
  assert.match(open,/driverHistoryRequestRef\.current === request && workspaceDataScopeRef\.current === scope/);
  assert.match(open,/if \(isCurrent\(\)\) setDriverHistory\(history\)/);
  assert.match(open,/if \(isCurrent\(\)\) setHistoryLoading\(false\)/);
  assert.match(open,/driverHistoryRequestRef\.current \+= 1/);
  assert.match(source,/role="alert" className="mgrv2-notice error">\{driverHistoryError\}/);
});