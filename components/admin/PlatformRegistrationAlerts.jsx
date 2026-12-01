"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchPlatformMonitor } from "../../lib/data/platformMonitor";

const STORAGE_KEY = "metrixiq.platformRegistrationAcknowledgedAt";
const readable = (value) => new Date(value).toLocaleString("en-GB", { dateStyle:"medium", timeStyle:"short" });

export function PlatformRegistrationAlerts({ onOpen }) {
  const [unseen, setUnseen] = useState([]);
  useEffect(() => {
    let alive = true, inFlight = false;
    async function check() {
      if (!alive || inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const snapshot = await fetchPlatformMonitor(getSupabaseBrowserClient());
        if (!alive) return;
        // On first use, show only recent signups; subsequently show everything since the last dismissal.
        const lastAck = Number(localStorage.getItem(STORAGE_KEY)) || Date.now()-24*60*60*1000;
        const entries = (snapshot.registrations || []).filter(row => Date.parse(row.created_at) > lastAck);
        setUnseen(entries);
      } catch {
        // Monitoring must never interrupt the operational dashboard.
      } finally { inFlight = false; }
    }
    check();
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, []);
  if (!unseen.length) return null;
  function dismiss() {
    const latest = Math.max(...unseen.map(row => Date.parse(row.created_at)).filter(Number.isFinite), Date.now());
    localStorage.setItem(STORAGE_KEY, String(latest));
    setUnseen([]);
  }
  return <section role="alert" aria-live="polite" className="pm-registration-alert">
    <div className="pm-alert-head"><strong>🔔 {unseen.length} new MetrixIQ registration{unseen.length > 1 ? "s" : ""}</strong><button type="button" aria-label="Dismiss registration notification" onClick={dismiss}>×</button></div>
    {unseen.slice(0,3).map(row => <p key={row.user_id}><b>{row.email || row.full_name || "New account"}</b><small>{readable(row.created_at)}</small></p>)}
    <div className="pm-alert-actions"><button type="button" onClick={() => { dismiss(); onOpen?.(); }}>Open Platform Monitor</button><button type="button" onClick={dismiss}>Dismiss</button></div>
    <style jsx>{`
      .pm-registration-alert{position:fixed;right:16px;bottom:18px;z-index:1800;width:min(365px,calc(100vw - 32px));box-sizing:border-box;padding:14px;border:1px solid #bedcd2;border-radius:14px;background:#fff;box-shadow:0 12px 40px #10253838;color:#1b3a50}
      .pm-alert-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px}
      .pm-alert-head button{border:0;background:transparent;font-size:22px;cursor:pointer;color:#5b6e7a}
      .pm-registration-alert p{margin:10px 0 4px;font-size:12px;overflow-wrap:anywhere}
      .pm-registration-alert small{display:block;color:#738493;margin-top:3px}
      .pm-alert-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
      .pm-alert-actions button{border:1px solid #d4e2ea;border-radius:8px;background:#f7fafc;padding:8px 10px;font-size:12px;cursor:pointer;color:#23485e}
      .pm-alert-actions button:first-child{background:#143a57;color:white;border-color:#143a57}
      @media(max-width:560px){.pm-registration-alert{bottom:12px;right:12px;width:calc(100vw - 24px)}}
    `}</style>
  </section>;
}
