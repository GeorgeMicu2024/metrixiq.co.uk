import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {fetchSavedDestinationEvidence,planDestinationEvidenceSave,insertDestinationEvidence,restoreDestinationEvidence} from "../lib/analytics/destinationEvidenceStore.js";

export async function runConcessionEvidenceQa({admin,env,url,publicKey}){
  assert.equal(env.METRIXIQ_QA_DISPOSABLE_LOCAL,"yes");
  assert.equal(env.METRIXIQ_QA_CONCESSIONS,"yes");
  assert.equal(url,"http://127.0.0.1:54321");
  const org=env.QA_MANAGER_ORGANIZATION_ID;
  const mk=()=>createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false}});
  async function login(email,password){
    const client=mk();
    const auth=await client.auth.signInWithPassword({email,password});
    assert.ok(!auth.error&&auth.data.user,"Synthetic user login failed");
    return client;
  }
  const date="2026-11-20";
  const fixtures=[
    {site:"DZM1",tracking_id:"UKQAEVID000001",postal_code:"YO21 1AB"},
    {site:"DZM1",tracking_id:"UKQAEVID000002",postal_code:"YO21 1AB"},
    {site:"DLS4",tracking_id:"UKQAEVID000003",postal_code:"LS12 1AB"},
    {site:"DLS4",tracking_id:"UKQAEVID000004",postal_code:"LS12 1AB"},
  ].map(e=>({...e,organization_id:org,feedback_date:date,dnr_concession:true,year:2026,week:47,week_label:"W47"}));
  const {data:events,error:seedError}=await admin.from("feedback_events").insert(fixtures).select("id,organization_id,site,tracking_id,postal_code,feedback_date,dnr_concession,driver_id");
  assert.ok(!seedError&&events?.length===4,"Synthetic DNR seed failed: "+seedError?.message);
  const manager=await login(env.QA_MANAGER_EMAIL,env.QA_MANAGER_PASSWORD);
  const viewer=await login(env.QA_VIEWER_EMAIL,env.QA_VIEWER_PASSWORD);
  async function newMember(role,siteScope){
    const email="metrixiq-qa-concession-"+role+"@example.invalid",password=randomBytes(24).toString("hex")+"Aa1!";
    const u=await admin.auth.admin.createUser({email,password,email_confirm:true});
    assert.ok(!u.error&&u.data.user);
    const m=await admin.from("organization_members").insert({organization_id:org,user_id:u.data.user.id,role,site_scope:siteScope});
    assert.ok(!m.error,"Synthetic membership failed: "+m.error?.message);
    return login(email,password);
  }
  const scoped=await newMember("manager",["DZM1"]);
  const sameOrgViewer=await newMember("viewer",[]);
  try{
    const scope={organizationId:org,site:"all",allowedSites:[],end:"2026-12-03",weeks:12};
    const refs=events.filter(e=>e.site==="DZM1").map(e=>({tracking_id:e.tracking_id,site:e.site,postcode:e.postal_code,destination_id:"DEST-QA-WHITBY"}));
    const plan=planDestinationEvidenceSave(events,refs,[],scope,{verified:true});
    assert.equal(plan.inserts.length,2);
    const saved=await insertDestinationEvidence(manager,plan);
    assert.deepEqual(saved,{saved:2,error:""});
    const stored=await fetchSavedDestinationEvidence(manager,scope);
    assert.equal(stored.length,2);
    assert.equal(restoreDestinationEvidence(events,stored,scope).length,2);
    assert.equal(planDestinationEvidenceSave(events,refs,stored,scope,{verified:true}).alreadySaved,2);
    const duplicate=await manager.from("concession_destination_evidence").insert(plan.inserts[0]);
    assert.ok(duplicate.error,"Duplicate reference must not overwrite");
    const forge=await manager.from("concession_destination_evidence").insert({...plan.inserts[0],verified_by:"00000000-0000-0000-0000-000000000000"});
    assert.ok(forge.error,"Verifier field must be server controlled");
    const wrongSite=await manager.from("concession_destination_evidence").insert({...plan.inserts[0],site:"DLS4"});
    assert.ok(wrongSite.error,"Wrong site/event join must be rejected");
    const foreignOrg=await viewer.from("concession_destination_evidence").select("id").eq("organization_id",org);
    assert.ok(!foreignOrg.error&&foreignOrg.data.length===0);
    const sameOrg=await sameOrgViewer.from("concession_destination_evidence").select("id").eq("organization_id",org);
    assert.ok(!sameOrg.error&&sameOrg.data.length===0,"Viewer cannot read own-workspace reference history");
    const dls4=events.find(e=>e.site==="DLS4");
    const payload={organization_id:org,feedback_event_id:dls4.id,site:"DLS4",destination_ref:"DEST-QA-LEEDS"};
    const viewerWrite=await sameOrgViewer.from("concession_destination_evidence").insert(payload);
    assert.ok(viewerWrite.error,"Viewer cannot write");
    const scopedWrite=await scoped.from("concession_destination_evidence").insert(payload);
    assert.ok(scopedWrite.error,"Site-scoped manager cannot write another station");
    const crossTenant=await viewer.from("concession_destination_evidence").insert(payload);
    assert.ok(crossTenant.error,"Foreign workspace write must be rejected");
    const scopedRead=await fetchSavedDestinationEvidence(scoped,{...scope,allowedSites:["DZM1"]});
    assert.equal(scopedRead.length,2);
    const anon=await mk().from("concession_destination_evidence").select("id");
    assert.ok(anon.error,"Anon read must fail");
    console.log("PASS authenticated concession reference persistence, restore, duplicate prevention, viewer and tenant isolation, site scope, anonymous denial");
  }finally{
    await Promise.all([manager,viewer,scoped,sameOrgViewer].map(c=>c.auth.signOut()));
  }
}
