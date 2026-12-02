import assert from "node:assert/strict";

// Local production-mode route checks only. No Stripe network requests are needed:
// these inputs must be rejected before authentication or external API access.
assert.equal(process.env.METRIXIQ_QA_SYNTHETIC_ONLY,"yes");
assert.equal(process.env.STRIPE_SECRET_KEY,"sk_test_local_qa_placeholder");
assert.equal(process.env.STRIPE_WEBHOOK_SECRET,"whsec_local_qa_placeholder");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,"https://hsbxqiuvciwalxogqceb.supabase.co");
assert.ok(!process.env.SUPABASE_SERVICE_ROLE_KEY);
const origin="http://127.0.0.1:3002";
const workspace="00000000-0000-4000-8000-000000000001";
const cases=[
  {name:"checkout requires a workspace",route:"checkout",body:{},status:400,error:/Workspace is required/},
  {name:"checkout rejects unknown plans",route:"checkout",body:{organizationId:workspace,plan:"unknown"},status:400,error:/Invalid subscription plan/},
  {name:"checkout requires authentication",route:"checkout",body:{organizationId:workspace,plan:"pro"},status:401,error:/Authentication required/},
  {name:"portal requires a workspace",route:"portal",body:{},status:400,error:/Workspace is required/},
  {name:"portal requires authentication",route:"portal",body:{organizationId:workspace},status:401,error:/Authentication required/},
  {name:"webhook requires a signature",route:"webhook",body:{},status:400,error:/Missing Stripe signature/},
  {name:"webhook rejects forged signatures",route:"webhook",body:{type:"customer.subscription.updated",data:{object:{id:"sub_synthetic"}}},headers:{"stripe-signature":"t="+Math.floor(Date.now()/1000)+",v1="+"0".repeat(64)},status:400,error:/Invalid webhook signature/}
];
for(const c of cases){
  const response=await fetch(origin+"/api/billing/"+c.route,{method:"POST",headers:{"content-type":"application/json",...c.headers},body:JSON.stringify(c.body),signal:AbortSignal.timeout(10000)});
  assert.equal(response.status,c.status,c.name);
  assert.match((await response.json()).error,c.error,c.name);
  console.log("PASS "+c.name);
}
