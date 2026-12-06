import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {requestSignupConfirmation,CONFIRMATION_RESEND_NOTICE,CONFIRMATION_RESEND_COOLDOWN_MS} from "../lib/auth/confirmation.js";

test("confirmation resend uses signup type, normalized email and existing callback",async()=>{
  let args;
  const client={auth:{resend:async payload=>{args=payload;return {data:{},error:null};}}};
  const message=await requestSignupConfirmation(client," QA@Example.Invalid ","https://example.invalid");
  assert.deepEqual(args,{type:"signup",email:"qa@example.invalid",options:{emailRedirectTo:"https://example.invalid/auth/callback?next=/app"}});
  assert.equal(message,CONFIRMATION_RESEND_NOTICE);
});

test("provider responses and network errors receive identical neutral feedback",async()=>{
  for(const resend of [
    async()=>({error:{code:"user_not_found"}}),
    async()=>({error:{code:"email_already_confirmed"}}),
    async()=>({error:{code:"over_email_send_rate_limit"}}),
    async()=>{throw new Error("Network unavailable");},
  ]){
    assert.equal(await requestSignupConfirmation({auth:{resend}},"qa@example.invalid","https://example.invalid"),CONFIRMATION_RESEND_NOTICE);
  }
});

test("invalid email does not call resend",async()=>{
  let called=false;
  await assert.rejects(()=>requestSignupConfirmation({auth:{resend:async()=>{called=true;}}},"invalid","https://example.invalid"),/valid email/);
  assert.equal(called,false);
});

test("both forms expose confirmation resend and 60-second UI cooldown without invite flow changes",()=>{
  assert.equal(CONFIRMATION_RESEND_COOLDOWN_MS,60000);
  for(const path of ["components/LandingAuth.jsx","components/LoginClient.jsx"]){
    const source=readFileSync(new URL("../"+path,import.meta.url),"utf8");
    assert.match(source,/onClick=\{resendConfirmation\}/);
    assert.match(source,/disabled=\{busy[^}]*resendCoolingDown\}/);
    assert.match(source,/setResendCoolingDown\(true\)/);
    assert.match(source,/window\.setTimeout\(\(\) => setResendCoolingDown\(false\), CONFIRMATION_RESEND_COOLDOWN_MS\)/);
    if(path.includes("LoginClient"))assert.match(source,/register && !inviteMode && <button[^>]*onClick=\{resendConfirmation\}/);
    else assert.match(source,/persistIntent\(\);\s*setMessage\(await requestSignupConfirmation/);
  }
});
