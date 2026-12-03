import test from "node:test";
import assert from "node:assert/strict";
import {buildPlatformAnalytics,summarizeTrialExpiry} from "../lib/ui/platformAnalytics.js";
const snapshot={generated_at:"2026-12-03T12:00:00Z",registrations:[{user_id:"a",created_at:"2026-12-01T00:00:00Z"},{user_id:"a",created_at:"2026-12-01T00:00:00Z"},{user_id:"b",created_at:"2026-11-12T00:00:00Z"},{user_id:"future",created_at:"2026-12-04T00:00:00Z"}],logins:[{session_id:"s1",user_id:"a",session_started_at:"2026-12-02T10:00:00Z"},{session_id:"s2",user_id:"a",session_started_at:"2026-12-02T11:00:00Z"}],uploads:[{id:"i1",created_at:"2026-12-02T10:00:00Z",detected_report_type:"POD"},{id:"i2",created_at:"2026-12-02T11:00:00Z",detected_report_type:"POD"},{id:"i2",created_at:"2026-12-02T11:00:00Z",detected_report_type:"POD"}]};
test("recent activity is deduplicated, time bounded and not mislabelled as exhaustive",()=>{
 const result=buildPlatformAnalytics(snapshot);
 assert.equal(result.registrations,1);assert.equal(result.sessions,2);assert.equal(result.usersWithSessions,1);assert.equal(result.imports,2);assert.equal(result.complete,false);
 assert.deepEqual(result.reportTypes,[{name:"POD",count:2}]);
 assert.equal(buildPlatformAnalytics(snapshot,30).registrations,2);
});
test("missing feeds and timestamps remain unknown instead of false zero",()=>{
 assert.equal(buildPlatformAnalytics(null),null);
 assert.equal(buildPlatformAnalytics({generated_at:"invalid"}),null);
 const result=buildPlatformAnalytics({generated_at:snapshot.generated_at,uploads:[]});
 assert.equal(result.registrations,null);assert.equal(result.sessions,null);assert.equal(result.imports,0);
});
test("trial expiry counts unique workspaces and excludes suspended or non-trial plans",()=>{
 const now=Date.parse("2026-12-03T12:00:00Z");
 const a={organization_id:"a",subscription_status:"trialing",trial_ends_at:"2026-12-05T12:00:00Z"};
 const result=summarizeTrialExpiry([a,a,{...a,organization_id:"b",trial_ends_at:"2026-12-09T12:00:00Z"},{...a,organization_id:"c",trial_ends_at:"2026-12-01T12:00:00Z"},{...a,organization_id:"d",trial_ends_at:null},{...a,organization_id:"e",suspended:true},{...a,organization_id:"f",subscription_status:"active"}],now);
 assert.deepEqual(result,{active:2,expiring:1,expired:1,unknown:1});
 assert.equal(summarizeTrialExpiry(null,now),null);
});
