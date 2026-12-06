import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

assert.equal(process.env.METRIXIQ_QA_DISPOSABLE_LOCAL,"yes");
const cwd=process.env.METRIXIQ_QA_LOCAL_DIR;
assert.ok(cwd && cwd.startsWith(process.env.RUNNER_TEMP+"/"));
assert.ok(!process.env.SUPABASE_ACCESS_TOKEN && !process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.STRIPE_SECRET_KEY);
const status=JSON.parse(execFileSync("supabase",["status","-o","json"],{cwd,encoding:"utf8"}));
const url="http://127.0.0.1:54321";
assert.equal(status.API_URL,url);
const adminKey=status.SERVICE_ROLE_KEY||status.SECRET_KEY;
const publicKey=status.PUBLISHABLE_KEY||status.ANON_KEY;
assert.ok(adminKey&&publicKey&&adminKey!==publicKey);
const admin=createClient(url,adminKey,{auth:{persistSession:false,autoRefreshToken:false}});
const env={...process.env,NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publicKey,NEXT_PUBLIC_APP_URL:"http://127.0.0.1:3000",NEXT_PUBLIC_IMPORT_PDF_VALIDATION:"1"};
for(const name of ["SUPABASE_SERVICE_ROLE_KEY","SUPABASE_SECRET_KEY","STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","VERCEL","VERCEL_ENV"])delete env[name];
async function provision(label){
  const email="metrixiq-qa-"+label+"@example.invalid";
  const password=randomBytes(24).toString("hex")+"Aa1!";
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true});
  assert.ok(!error&&data.user,"Local user fixture creation failed");
  const {data:org,error:orgError}=await admin.from("organizations").insert({name:"MetrixIQ QA "+label,created_by:data.user.id,plan:"full",subscription_status:"active",onboarding_completed:true}).select("id").single();
  assert.ok(!orgError&&org,"Local workspace fixture creation failed");
  const client=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const login=await client.auth.signInWithPassword({email,password});
  assert.ok(!login.error&&login.data.session,"Local sign-in failed");
  return {id:data.user.id,org:org.id,token:login.data.session.access_token};
}
function makePdf(lines) {
  const stream = "BT /F1 12 Tf 50 750 Td " + lines.map((line, i) =>
    (i ? "0 -16 Td " : "") + "(" + line.replace(/[()\\]/g, "\\$&") + ") Tj"
  ).join("\n") + " ET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "endstream",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(body));
    body += (i + 1) + " 0 obj\n" + object + "\nendobj\n";
  }
  const xref = Buffer.byteLength(body);
  body += "xref\n0 " + offsets.length + "\n0000000000 65535 f \n" +
    offsets.slice(1).map(n => String(n).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new File([body], "Weekly Scorecard.pdf", { type: "application/pdf" });
}

const manager=await provision("pdf-manager");
const outsider=await provision("pdf-outsider");
const {error:freeError}=await admin.from("organizations").update({plan:"free",subscription_status:"free"}).eq("id",manager.org);
assert.ok(!freeError);
const pod=makePdf(["POD Summary","A123456789 100 99 1 0 0 0 0 0 0"]);
const scorecard=makePdf(["DSP WEEKLY SCORECARD","QA at DZM1","Week 48 - 2026","Overall Score: 90 | Fantastic","DSP WEEKLY SUMMARY","1 A123456789 Fantastic Synthetic Driver 0 90 850 100 99 0 0 100 100 0 0 0"]);
execFileSync("npm",["run","build"],{env,stdio:"inherit"});
const server=spawn("npm",["run","start","--","--hostname","127.0.0.1","--port","3000"],{env,stdio:"inherit",detached:true});
try{
  let ready=false;
  for(let i=0;i<60;i++){try{ready=(await fetch("http://127.0.0.1:3000/",{signal:AbortSignal.timeout(2000)})).ok}catch{}if(ready)break;await new Promise(r=>setTimeout(r,1000));}
  assert.ok(ready,"Local app unavailable");
  async function request(org,token,file,expected){
    const headers={"content-type":"application/pdf"};
    if(token)headers.authorization="Bearer "+token;
    const response=await fetch("http://127.0.0.1:3000/api/imports/validate-pdf?organization_id="+org,{method:"POST",headers,body:file});
    const body=await response.json();
    assert.equal(response.status,expected,JSON.stringify(body));
    return body;
  }
  await request(manager.org,null,pod,401);
  await request(manager.org,outsider.token,pod,403);
  await request(manager.org,manager.token,pod,403);
  await request(manager.org,manager.token,new File(["not a PDF"],"invalid.pdf"),422);
  const validated=await request(manager.org,manager.token,scorecard,200);
  assert.deepEqual(validated,{valid:true,report_type:"scorecard",rows:1});
  const upgrade=await admin.from("organizations").update({plan:"pro",subscription_status:"active"}).eq("id",manager.org);
  assert.ok(!upgrade.error);
  assert.deepEqual(await request(manager.org,manager.token,pod,200),{valid:true,report_type:"pod",rows:1});
  const suspend=await admin.from("organizations").update({suspended_at:new Date().toISOString()}).eq("id",manager.org);
  assert.ok(!suspend.error);
  await request(manager.org,manager.token,scorecard,403);
  const audit=await admin.from("imports").select("id",{count:"exact",head:true}).eq("organization_id",manager.org);
  assert.ok(!audit.error&&audit.count===0,"Validation must not persist imports");
  console.log("PASS authenticated PDF validation: anonymous, foreign tenant, Free POD, invalid PDF, valid scorecard, paid POD, suspended, no writes");
}finally{try{process.kill(-server.pid,"SIGTERM")}catch{}}
