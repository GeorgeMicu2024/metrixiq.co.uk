"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { cleanCode, verifiedTotpFactor } from "../../lib/auth/mfa";

// Account settings panel: turn two-step login (authenticator app) on or off.
export default function TwoStepLoginPanel() {
  const [factor, setFactor] = useState(null);
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState("load");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refresh() {
    const { data, error: listError } = await getSupabaseBrowserClient().auth.mfa.listFactors();
    if (listError) throw listError;
    setFactor(verifiedTotpFactor(data));
  }

  useEffect(() => { refresh().catch(() => setError("Could not load two-step login settings.")).finally(() => setBusy("")); }, []);

  async function start() {
    setBusy("start"); setError(""); setMessage("");
    try {
      const supabase = getSupabaseBrowserClient();
      // Remove any earlier setup that was never finished.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const old of (list?.all || []).filter((f) => f.factor_type === "totp" && f.status !== "verified")) {
        await supabase.auth.mfa.unenroll({ factorId: old.id });
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
      if (enrollError) throw enrollError;
      setSetup({ id: data.id, qr: data.totp?.qr_code || "", secret: data.totp?.secret || "" });
    } catch (e) {
      setError(e?.message || "Could not start two-step login setup.");
    } finally { setBusy(""); }
  }

  async function confirm(event) {
    event.preventDefault();
    setBusy("confirm"); setError("");
    try {
      const { error: verifyError } = await getSupabaseBrowserClient().auth.mfa.challengeAndVerify({ factorId: setup.id, code: cleanCode(code) });
      if (verifyError) throw verifyError;
      setSetup(null); setCode("");
      await refresh();
      setMessage("Two-step login is on. Next time you sign in, MetrixIQ will ask for a code from your app.");
    } catch {
      setError("That code did not work. Try the newest code from your app.");
    } finally { setBusy(""); }
  }

  async function turnOff() {
    setBusy("off"); setError(""); setMessage("");
    try {
      const { error: offError } = await getSupabaseBrowserClient().auth.mfa.unenroll({ factorId: factor.id });
      if (offError) throw offError;
      await refresh();
      setMessage("Two-step login is off.");
    } catch (e) {
      setError(e?.message || "Could not turn off two-step login. Sign out, sign in again with your code, then try again.");
    } finally { setBusy(""); }
  }

  return <section className="panel account-mfa-panel">
    <div className="panel-head"><div><h2>Two-step login</h2><p>Ask for a 6-digit code from an authenticator app every time you sign in, so a stolen password is not enough.</p></div></div>
    {error && <div className="saas-error">{error}</div>}
    {message && <div className="saas-success">{message}</div>}
    {busy === "load" ? <p>Loading…</p> : factor ? <div className="account-mfa-row">
      <b className="account-mfa-on">✓ On</b>
      <button className="btn ghost" disabled={busy === "off"} onClick={turnOff}>{busy === "off" ? "Turning off…" : "Turn off"}</button>
    </div> : setup ? <form className="account-settings-form" onSubmit={confirm}>
      <p>1. Scan this QR code with your authenticator app.</p>
      {setup.qr && <img className="account-mfa-qr" src={setup.qr} alt="QR code for your authenticator app" width="180" height="180" />}
      <p className="account-mfa-secret">Or enter this key by hand: <code>{setup.secret}</code></p>
      <label><span>2. Type the 6-digit code from the app</span><input value={code} onChange={(e) => setCode(cleanCode(e.target.value))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={6} /></label>
      <button className="btn primary" disabled={busy === "confirm" || code.length !== 6}>{busy === "confirm" ? "Checking…" : "Turn on two-step login"}</button>
    </form> : <div className="account-mfa-row">
      <b>Off</b>
      <button className="btn primary" disabled={busy === "start"} onClick={start}>{busy === "start" ? "Starting…" : "Set up two-step login"}</button>
    </div>}
  </section>;
}
