import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createClient } from "@supabase/supabase-js";

// Runner-local database only. No hosted credentials or remote projects.
assert.equal(process.env.METRIXIQ_QA_DISPOSABLE_LOCAL,"yes");
const cwd=process.env.METRIXIQ_QA_LOCAL_DIR;
assert.ok(cwd && cwd.startsWith(process.env.RUNNER_TEMP+"/"),"Runner temporary directory required");
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN && !process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.STRIPE_SECRET_KEY);
const status=JSON.parse(execFileSync("supabase",["status","-o","json"],{cwd,encoding:"utf8"}));
const url="http://127.0.0.1:54321";
assert.equal(status.API_URL,url,"Only the disposable loopback API is permitted");
const adminKey=status.SERVICE_ROLE_KEY||status.SECRET_KEY;
const publicKey=status.PUBLISHABLE_KEY||status.ANON_KEY;
assert.ok(adminKey && publicKey && adminKey!==publicKey);
const admin=createClient(url,adminKey,{auth:{persistSession:false,autoRefreshToken:false}});
const env={...process.env,NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publicKey,NEXT_PUBLIC_APP_URL:"http://127.0.0.1:3000",METRIXIQ_QA_SYNTHETIC_ONLY:"yes"};
for(const name of ["SUPABASE_SERVICE_ROLE_KEY","SUPABASE_SECRET_KEY","STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","VERCEL","VERCEL_ENV"])delete env[name];
for(const role of ["MANAGER","VIEWER","ADMIN"]){
  const email="metrixiq-qa-"+role.toLowerCase()+"@example.invalid";
  const password=randomBytes(24).toString("hex")+"Aa1!";
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:"Synthetic "+role}});
  assert.ok(!created.error && created.data.user,"Local fixture user creation failed: "+(created.error?.message||role));
  const id=created.data.user.id;
  if(role==="ADMIN"){
    for(const table of ["platform_admins","platform_superusers"]){
      const grant=await admin.from(table).insert({user_id:id});
      assert.ok(!grant.error,"Disposable platform admin fixture failed: "+(grant.error?.message||table));
    }
  }
  const org=await admin.from("organizations").insert({name:"MetrixIQ QA "+role,created_by:id,plan:"full",subscription_status:"active",onboarding_completed:true}).select("id").single();
  assert.ok(!org.error && org.data,"Local fixture organization creation failed: "+(org.error?.message||role));
  const membership=await admin.from("organization_members").upsert({organization_id:org.data.id,user_id:id,role:role==="ADMIN"?"owner":role.toLowerCase()});
  assert.ok(!membership.error,"Local membership creation failed: "+(membership.error?.message||role));

  // Seed a separate, explicitly synthetic official-scorecard cohort for the
  // 2.1 planning and messaging controls. W47 never overlaps the W48 import test.
  if(role==="MANAGER"){
    for(const [site,trid,name,fico] of [["DZM1","A1QAFBK000001","Synthetic Planner Alpha",788],["DLS4","A1QAFBK000002","Synthetic Planner Beta",850]]){
      const driver=await admin.from("drivers").insert({organization_id:org.data.id,trid,full_name:name,site,status:"active"}).select("id").single();
      assert.ok(!driver.error&&driver.data,"Local QA scorecard driver fixture: "+(driver.error?.message||site));
      const source="UK-QA-"+site+"-2026-Week47-DSP-Scorecard.pdf";
      const metric=await admin.from("driver_metrics").insert({organization_id:org.data.id,driver_id:driver.data.id,site,week_label:"W47",period_start:"2026-11-16",period_end:"2026-11-22",fico,mentor_score:fico,dcr:99.9,pod:100,cc:100,dsc_dpmo:0,lor:0,ce_dpmo:0,cdf_dpmo:0,psb:0,concessions:0,delivered:100,scorecard_score:fico===788?88:100,raw_data:{source_files:[source],activity_site:site,metric_granularity:"weekly"}});
      assert.ok(!metric.error,"Local QA scorecard metric fixture: "+(metric.error?.message||site));
      const card=await admin.from("site_scorecards").insert({organization_id:org.data.id,site,year:2026,week:47,week_label:"W47",overall_score:90,standing:"Fantastic",source_file:source});
      assert.ok(!card.error,"Local QA site scorecard fixture: "+(card.error?.message||site));
    }
    console.log("PASS isolated W47 official scorecard fixtures for DZM1 and DLS4");
  }
  env["QA_"+role+"_EMAIL"]=email;
  env["QA_"+role+"_PASSWORD"]=password;
  env["QA_"+role+"_ORGANIZATION_ID"]=org.data.id;
}
console.log("PASS disposable local manager, viewer and platform admin fixtures provisioned");
if(env.METRIXIQ_QA_CONCESSIONS==="yes"){
  const {runConcessionEvidenceQa}=await import("./concession-evidence-local-qa.mjs");
  await runConcessionEvidenceQa({admin,env,url,publicKey});
}
execFileSync("npm",["run","build"],{env,stdio:"inherit"});
const server=spawn("npm",["run","start","--","--hostname","127.0.0.1","--port","3000"],{env,stdio:"inherit",detached:true});
try{
  let ready=false;
  for(let i=0;i<60;i++){
    try{ready=(await fetch("http://127.0.0.1:3000/",{signal:AbortSignal.timeout(2000)})).ok;}catch{}
    if(ready)break;
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  assert.ok(ready,"Local application unavailable");
  execFileSync(process.execPath,["scripts/release-authenticated-qa.mjs"],{env,stdio:"inherit"});
}finally{
  try{process.kill(-server.pid,"SIGTERM");}catch{}
}
