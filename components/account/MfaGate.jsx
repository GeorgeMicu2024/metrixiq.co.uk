"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { cleanCode, needsSecondStep, verifiedTotpFactor } from "../../lib/auth/mfa";

// Asks for the 6-digit authenticator code before the app opens, for accounts
// that turned on two-step login in Account settings. Accounts without it pass
// straight through.
export default function MfaGate({ children }) {
  const [state, setState] = useState("checking");
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const supabase = getSupabaseBrowserClient();
    (async () => {
      try {
        const { data: level, error: levelError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (levelError || !needsSecondStep(level)) { if (alive) setState("open"); return; }
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const factor = verifiedTotpFactor(factors);
        if (!alive) return;
        if (!factor) { setState("open"); return; }
        setFactorId(factor.id);
        setState("code");
      } catch {
        // Not signed in or network trouble: the app shell handles both.
        if (alive) setState("open");
      }
    })();
    return () => { alive = false; };
  }, []);

  async function verify(event) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const { error: verifyError } = await getSupabaseBrowserClient().auth.mfa.challengeAndVerify({ factorId, code: cleanCode(code) });
      if (verifyError) throw verifyError;
      setState("open");
    } catch {
      setError("That code did not work. Check the time on your phone and try the newest code.");
      setCode("");
    } finally { setBusy(false); }
  }

  async function signOut() {
    await getSupabaseBrowserClient().auth.signOut().catch(() => {});
    window.location.assign("/login");
  }

  if (state === "open") return children;
  if (state === "checking") return <div className="mfa-gate" aria-busy="true"><p>Loading MetrixIQ…</p></div>;
  return <div className="mfa-gate">
    <form className="mfa-gate-card" onSubmit={verify}>
      <span className="page-kicker">TWO-STEP LOGIN</span>
      <h1>Enter your 6-digit code</h1>
      <p>Open your authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) and type the code shown for MetrixIQ.</p>
      <input value={code} onChange={(e) => setCode(cleanCode(e.target.value))} inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder="123456" aria-label="6-digit code" maxLength={6} />
      {error && <div className="saas-error">{error}</div>}
      <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Continue"}</button>
      <button type="button" className="btn ghost" onClick={signOut}>Sign in with another account</button>
    </form>
  </div>;
}
