import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const path of ["components/LandingAuth.jsx","components/LoginClient.jsx"]) {
  test(path+" does not claim an account was created without a session",()=>{
    const source=readFileSync(new URL("../"+path,import.meta.url),"utf8");
    const signUp=source.slice(source.indexOf("supabase.auth.signUp("));
    assert.match(signUp,/If this is a new account, check your inbox and spam folder for a confirmation link/);
    assert.match(signUp,/Already registered or no email received\? Choose Sign in or Forgot password/);
    assert.doesNotMatch(signUp,/Account created\. Check your email/);
    assert.match(source,/resetPasswordForEmail/);
    assert.match(source,/signInWithPassword/);
  });
}
