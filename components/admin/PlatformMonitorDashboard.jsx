"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchPlatformMonitor } from "../../lib/data/platformMonitor";
import PlatformAnalytics from "./PlatformAnalytics";

const TABS = [
  ["online", "Online now"],
  ["logins", "Login history"],
  ["registrations", "New registrations"],
  ["uploads", "Recent uploads"],
];
const stamp = (date) => date ? new Date(date).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—";
const person = (row) => row.full_name || row.uploaded_by_name || row.email || row.uploaded_by_email || "Unknown user";

export function PlatformMonitorDashboard({ refreshKey = 0, accounts, accountsLoading, accountsError }) {
  const [snapshot, setSnapshot] = useState(null);
  const [tab, setTab] = useState("online");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true, inFlight = false;
    async function poll() {
      if (!alive || inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const data = await fetchPlatformMonitor(getSupabaseBrowserClient());
        if (alive) { setSnapshot(data); setError(""); }
      } catch (e) {
        if (alive) setError(e?.message || "Could not load Platform Monitor.");
      } finally {
        inFlight = false;
        if (alive) setLoading(false);
      }
    }
    poll();
    const timer = setInterval(poll, 30000);
    document.addEventListener("visibilitychange", poll);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", poll); };
  }, [refreshKey]);

  const metrics = error ? {} : snapshot?.metrics || {};
  const counts = [
    ["Online now", metrics.online_now ?? "—", "Active in the last 2 minutes"],
    ["Registered users", metrics.registered_users ?? "—", "Unique accounts"],
    ["Active trials", metrics.active_trials ?? "—", "30-day full access"],
    ["Stripe paid", metrics.stripe_paid ?? "—", "Active billing subscriptions"],
    ["Manual plans", metrics.manual_active ?? "—", "Active without Stripe"],
    ["Workspaces", metrics.workspaces ?? "—", "Total organisations"],
  ];
  const rows = useMemo(() => {
    const all = snapshot?.[tab] || [];
    const query = search.toLowerCase().trim();
    if (!query) return all;
    return all.filter(row => Object.values(row).some(value => String(value ?? "").toLowerCase().includes(query)));
  }, [snapshot, tab, search]);

  return <section className="panel pm-panel" aria-label="Platform Monitor live dashboard">
    <div className="pm-heading">
      <div><span className="page-kicker">LIVE PLATFORM MONITOR</span><h2>Activity & customer insights</h2><p>Session activity refreshes every 30 seconds. Online means activity reported within two minutes.</p></div>
      <span className="pm-live"><span aria-hidden="true">●</span> Live monitor</span>
    </div>
    {error && <div role="alert" className="saas-error">{error}</div>}
    <div className="pm-metrics">
      {counts.map(([label, value, detail]) => <article key={label} className="pm-metric"><span>{label}</span><strong>{loading && !snapshot ? "…" : value}</strong><small>{detail}</small></article>)}
    </div>
    <PlatformAnalytics snapshot={snapshot} error={error} accounts={accounts} accountsLoading={accountsLoading} accountsError={accountsError}/>
    <div className="pm-tabs" role="tablist" aria-label="Monitor activity">
      {TABS.map(([id, label]) => <button type="button" role="tab" aria-selected={tab===id} className={tab===id ? "selected" : ""} key={id} onClick={() => { setTab(id); setSearch(""); }}>
        {label}<small>{(snapshot?.[id] || []).length}</small>
      </button>)}
    </div>
    <div className="pm-search"><input aria-label="Search monitor activity" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search people, workspaces, files…" /><span>{snapshot?.generated_at ? "Updated " + stamp(snapshot.generated_at) : ""}</span></div>
    <div className="pm-feed" role="tabpanel">
      {rows.map((row, index) => {
        if (tab === "online") return <article key={row.user_id || index} className="pm-entry">
          <div className="pm-avatar">{person(row).slice(0,1).toUpperCase()}</div><div className="pm-entry-main"><strong>{person(row)}</strong><span>{row.email}</span><small>Last activity {stamp(row.last_seen_at)} · {row.sessions} active session(s)</small></div><span className="pm-online">● Online</span>
        </article>;
        if (tab === "logins") return <article key={row.session_id || index} className="pm-entry">
          <div className="pm-avatar">↗</div><div className="pm-entry-main"><strong>{person(row)}</strong><span>{row.email} · {row.workspace_name || "No workspace"}</span><small>Session started {stamp(row.session_started_at)} · First detected {stamp(row.first_seen_at)}</small></div>
        </article>;
        if (tab === "registrations") return <article key={row.user_id || index} className="pm-entry">
          <div className="pm-avatar">＋</div><div className="pm-entry-main"><strong>{person(row)}</strong><span>{row.email}</span><small>Registered {stamp(row.created_at)}</small></div>
        </article>;
        return <article key={row.id || index} className="pm-entry">
          <div className="pm-avatar">⇧</div><div className="pm-entry-main"><strong style={{overflowWrap:"anywhere"}}>{row.file_name || "Unnamed import"}</strong><span>{row.uploaded_by_name || row.uploaded_by_email || "Unknown uploader"} · {row.workspace_name || "No workspace"}</span><small>{row.detected_report_type || row.file_type || "Report"}{row.site ? " · " + row.site : ""} · {stamp(row.created_at)}{row.file_size_bytes != null ? " · " + Math.round(row.file_size_bytes/1024) + " KB" : ""}</small></div><span className="pm-status">{row.status || "Unknown"}</span>
        </article>;
      })}
      {!rows.length && <p className="pm-empty">{loading ? "Loading activity…" : tab==="online" ? "No active sessions reported in the past two minutes." : tab==="logins" ? "No sessions recorded since monitoring was enabled." : tab==="uploads" ? "No imports found." : "No registrations found."}</p>}
    </div>
    <p className="pm-help">Sessions are recorded when the MetrixIQ dashboard opens, then updated while its tab is visible. Historic sign-ins before deployment are not available in this feed. Recent uploads show metadata only, never uploaded file contents.</p>
    <style jsx>{`
      .pm-panel{padding:18px;margin-bottom:18px}
      .pm-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}
      .pm-heading h2{margin:6px 0;font-size:21px}
      .pm-heading p{margin:0;color:#6c7c8d;font-size:13px}
      .pm-live{border-radius:99px;background:#e8f8f0;color:#117c54;padding:7px 11px;font-size:12px;font-weight:700;white-space:nowrap}
      .pm-live span{margin-right:5px}
      .pm-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .pm-metric{border:1px solid #e2eaf0;border-radius:13px;padding:14px;background:linear-gradient(145deg,#fff,#f6f9fc);min-width:0}
      .pm-metric span{display:block;color:#63778c;font-size:12px;text-transform:uppercase;font-weight:700;letter-spacing:.04em}
      .pm-metric strong{display:block;font-size:27px;margin:5px 0;color:#15364b}
      .pm-metric small{font-size:11px;color:#728498}
      .pm-tabs{display:flex;gap:7px;overflow-x:auto;padding:17px 0 10px;scrollbar-width:thin}
      .pm-tabs button{border:1px solid #dce5ec;background:#fff;border-radius:9px;padding:10px 12px;white-space:nowrap;cursor:pointer;color:#28475b;font-size:13px;font-weight:650}
      .pm-tabs button.selected{background:#173b56;color:white;border-color:#173b56}
      .pm-tabs small{margin-left:7px;opacity:.75}
      .pm-search{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:4px 0 8px}
      .pm-search input{width:min(400px,100%);box-sizing:border-box;padding:10px 12px;border-radius:9px;border:1px solid #d3dfe7;color:#233e53;background:#fff}
      .pm-search span{font-size:11px;color:#6c7c8d;text-align:right}
      .pm-feed{border:1px solid #e3eaf0;border-radius:11px;max-height:380px;overflow-y:auto}
      .pm-entry{display:flex;align-items:center;gap:11px;border-bottom:1px solid #edf0f4;padding:11px}
      .pm-entry:last-child{border-bottom:0}
      .pm-avatar{display:grid;place-items:center;flex:0 0 34px;height:34px;border-radius:10px;background:#e5f1fa;color:#1b5376;font-size:18px;font-weight:750}
      .pm-entry-main{min-width:0;flex:1}
      .pm-entry-main strong,.pm-entry-main span,.pm-entry-main small{display:block;overflow-wrap:anywhere}
      .pm-entry-main strong{font-size:13px;color:#183d54}
      .pm-entry-main span{font-size:12px;color:#4e6879;margin-top:2px}
      .pm-entry-main small{font-size:11px;color:#7b8c97;margin-top:3px}
      .pm-online{font-size:11px;color:#18845d;white-space:nowrap;font-weight:700}
      .pm-status{font-size:11px;color:#3a6c86;text-transform:capitalize;white-space:nowrap}
      .pm-empty{padding:22px;text-align:center;color:#718395;font-size:13px}
      .pm-help{font-size:11px;color:#83929d;line-height:1.5;margin:11px 0 0}
      @media(max-width:760px){.pm-panel{padding:13px}.pm-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.pm-metric{padding:11px}.pm-metric strong{font-size:24px}.pm-search span{display:none}.pm-search input{width:100%}.pm-entry{padding:10px 8px}.pm-avatar{flex-basis:29px;height:29px}.pm-status{max-width:70px;white-space:normal;text-align:right}}
    `}</style>
  </section>;
}
