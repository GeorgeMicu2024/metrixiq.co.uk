"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { dateLabel, dateTimeLabel, daysLeft, planLabel, SaasStyles } from "../saas/SaasShared";
import { deleteAdminAccount, fetchAdminAccounts, setAdminWorkspacePlan, setAdminWorkspaceSuspension } from "../../lib/data/admin";
import { extendAdminWorkspaceTrial } from "../../lib/data/platformMonitor";
import { PlatformMonitorDashboard } from "./PlatformMonitorDashboard";
import { AppPerformanceMonitor } from "./AppPerformanceMonitor";

export function PlatformAdminView() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState("");
  const [monitorRefreshKey, setMonitorRefreshKey] = useState(0);
  async function load() {
    setLoading(true);
    setError("");

    try {
      const nextAccounts = await fetchAdminAccounts(getSupabaseBrowserClient());
      setAccounts(nextAccounts);
    } catch (e) {
      setError(e?.message || "Could not load registered accounts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return accounts.filter((account) => {
      const text = `${account.full_name || ""} ${account.email || ""} ${account.organization_name || ""} ${account.plan || ""} ${account.subscription_status || ""}`.toLowerCase();
      const matchesText = !q || text.includes(q);

      const matchesFilter =
        filter === "all" ||
        (filter === "paid" && account.subscription_status === "active" && account.plan !== "free") ||
        account.subscription_status === filter ||
        (filter === "suspended" && account.suspended);

      return matchesText && matchesFilter;
    });
  }, [accounts, query, filter]);

  const summary = useMemo(() => {
    const uniqueUsers = new Set(accounts.map((a) => a.user_id)).size;
    const orgs = [...new Map(accounts.filter(a => a.organization_id).map(a => [a.organization_id, a])).values()];
    const trials = orgs.filter(a => a.subscription_status === "trialing" && Date.parse(a.trial_ends_at) > Date.now() && !a.suspended).length;
    const paid = orgs.filter(a => a.subscription_status === "active" && a.plan !== "free" && !a.suspended).length;
    const suspended = orgs.filter(a => a.suspended).length;

    return { uniqueUsers, trials, paid, suspended };
  }, [accounts]);

  async function updatePlan(account, plan, status) {
    if (!account.organization_id) return;

    const key = `${account.organization_id}-plan`;
    setBusy(key);
    setError("");

    try {
      await setAdminWorkspacePlan(getSupabaseBrowserClient(), {
        organizationId: account.organization_id,
        plan,
        status,
      });
      await load();
    } catch (e) {
      setError(e?.message || "Could not update the workspace plan.");
    } finally {
      setBusy("");
    }
  }

  async function extendTrial(account) {
    if (!account.organization_id) return;
    const key = `${account.organization_id}-trial`;
    setBusy(key);
    setError("");
    try {
      await extendAdminWorkspaceTrial(getSupabaseBrowserClient(), account.organization_id);
      await load();
      setMonitorRefreshKey(value => value + 1);
    } catch (e) {
      setError(e?.message || "Could not extend trial.");
    } finally { setBusy(""); }
  }

  async function setSuspended(account, suspended) {
    if (!account.organization_id) return;

    const key = `${account.organization_id}-suspend`;
    setBusy(key);
    setError("");

    try {
      await setAdminWorkspaceSuspension(getSupabaseBrowserClient(), {
        organizationId: account.organization_id,
        suspended,
        reason: suspended ? "Suspended by platform owner" : null,
      });
      await load();
    } catch (e) {
      setError(e?.message || "Could not update workspace access.");
    } finally {
      setBusy("");
    }
  }


  async function deleteAccount(account) {
    const label = account.email || account.full_name || "this account";
    const confirmation = window.prompt(
      `Delete ${label} permanently?\n\nThis removes the Auth account and any empty workspace owned only by this user. Type DELETE to continue.`
    );
    if (confirmation !== "DELETE") return;

    const key = `${account.user_id}-delete`;
    setBusy(key);
    setError("");

    try {
      await deleteAdminAccount(getSupabaseBrowserClient(), account.user_id);
      await load();
    } catch (e) {
      setError(e?.message || "Could not delete the account.");
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="page-kicker">PLATFORM CONTROL</span>
          <h1>Super Admin · Platform Monitor</h1>
          <p>Registered users, workspace access, trials and subscriptions across MetrixIQ.</p>
        </div>
        <div className="page-actions">
          <span className="saas-owner-chip">Platform Owner</span>
          <button className="btn ghost" disabled={loading} onClick={load}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      <PlatformMonitorDashboard refreshKey={monitorRefreshKey} />
      <AppPerformanceMonitor />
      <section className="saas-admin-summary">
        <article><span>REGISTERED USERS</span><strong>{summary.uniqueUsers}</strong><small>All accounts</small></article>
        <article><span>ACTIVE TRIALS</span><strong>{summary.trials}</strong><small>7-day premium access</small></article>
        <article><span>ACTIVE PLANS</span><strong>{summary.paid}</strong><small>Includes manually enabled plans</small></article>
        <article><span>SUSPENDED</span><strong>{summary.suspended}</strong><small>Workspace access blocked</small></article>
      </section>

      <section className="panel saas-admin-panel">
        <div className="saas-admin-toolbar">
          <div>
            <span>ACCOUNT DIRECTORY</span>
            <h2>Customers & subscriptions</h2>
          </div>

          <div className="saas-admin-filters">
            <input
              aria-label="Search platform accounts"
              placeholder="Search name, email or workspace…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select aria-label="Filter platform accounts" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All accounts</option>
              <option value="free">Free</option>
              <option value="trialing">Trial</option>
              <option value="paid">Paid</option>
              <option value="past_due">Past due</option>
              <option value="cancelled">Cancelled</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        {error && <div className="saas-error">{error}</div>}

        <div className="pm-mobile-accounts">
          {!loading && filtered.map(account => <article key={`mobile-${account.user_id}-${account.organization_id || "none"}`} className="pm-account-card">
            <div><strong>{account.full_name || "Unnamed account"}</strong><small>{account.email || "No email"}</small></div>
            <div><b>{account.organization_name || "No workspace"}</b><small>{account.workspace_role || "—"} · {account.subscription_status || "free"}{account.suspended ? " · Suspended" : ""}</small></div>
            {account.subscription_status==="trialing" && <small>Trial ends {dateLabel(account.trial_ends_at)} · {daysLeft(account.trial_ends_at)} days</small>}
            <small>Workspace activity: {dateTimeLabel(account.last_login_at)}</small>
            {account.organization_id && <div className="pm-mobile-controls">
              <select key={`mobile-plan-${account.organization_id}-${account.plan}`} aria-label={`Mobile plan for ${account.organization_name || account.email}`} defaultValue={account.plan || "free"} disabled={Boolean(busy)} onChange={e => updatePlan(account,e.target.value,e.target.value==="free"?"free":"active")}>
                <option value="free">Free</option><option value="pro">Starter</option><option value="business">Professional</option><option value="full">Business</option>
              </select>
              {["free","trialing"].includes(account.subscription_status || "free") && !account.suspended && <button type="button" disabled={Boolean(busy)} onClick={() => extendTrial(account)}>+7 days trial</button>}
              <button type="button" disabled={Boolean(busy)} onClick={() => setSuspended(account,!account.suspended)}>{account.suspended?"Restore":"Suspend"}</button>
              <button type="button" disabled={Boolean(busy)} onClick={() => deleteAccount(account)}>Delete</button>
            </div>}
          </article>)}
          {!loading && !filtered.length && <p>No accounts match this filter.</p>}
        </div>
        <div className="table-wrap pm-desktop-accounts">
          <table className="data-table saas-admin-table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Workspace</th>
                <th>Access</th>
                <th>Subscription</th>
                <th>Trial</th>
                <th>Workspace activity</th>
                <th>Registered</th>
                <th>Controls</th>
              </tr>
            </thead>
            <tbody>
              {loading && !accounts.length && (
                <tr><td colSpan="8">Loading accounts…</td></tr>
              )}

              {!loading && filtered.map((account) => {
                const planBusy = busy === `${account.organization_id}-plan`;
                const suspendBusy = busy === `${account.organization_id}-suspend`;

                return (
                  <tr key={`${account.user_id}-${account.organization_id || "none"}`}>
                    <td>
                      <div className="saas-admin-user">
                        <span>{String(account.full_name || account.email || "U").slice(0, 1).toUpperCase()}</span>
                        <div>
                          <b>{account.full_name || "Unnamed account"}</b>
                          <small>{account.email || "No email"}</small>
                        </div>
                      </div>
                    </td>

                    <td>
                      <b>{account.organization_name || "No workspace"}</b>
                      <small className="saas-cell-small">{account.workspace_role || "—"}</small>
                    </td>

                    <td>
                      {account.suspended
                        ? <span className="saas-status suspended">Suspended</span>
                        : <span className="saas-status active">Allowed</span>}
                    </td>

                    <td>
                      <b>{planLabel(account.plan)}</b>
                      <small className="saas-cell-small">{account.subscription_status || "free"}</small>
                    </td>

                    <td>
                      {account.subscription_status === "trialing"
                        ? <>
                            <b>{daysLeft(account.trial_ends_at)} days</b>
                            <small className="saas-cell-small">{dateLabel(account.trial_ends_at)}</small>
                          </>
                        : "—"}
                    </td>

                    <td>{dateTimeLabel(account.last_login_at)}<small className="saas-cell-small">{account.last_login_at && Date.now() - Date.parse(account.last_login_at) < 300000 ? "Recently opened workspace" : ""}</small></td>
                    <td>{dateLabel(account.created_at)}</td>

                    <td>
                      {account.organization_id ? (
                        <div className="saas-admin-actions">
                          <select
                            key={`${account.organization_id}-${account.plan}-${account.subscription_status}`}
                            aria-label={`Plan for ${account.organization_name || account.email || "workspace"}`}
                            defaultValue={account.plan || "free"}
                            onChange={(e) => updatePlan(
                              account,
                              e.target.value,
                              e.target.value === "free" ? "free" : "active"
                            )}
                            disabled={planBusy || suspendBusy}
                          >
                            <option value="free">Free</option>
                            <option value="pro">Starter</option>
                            <option value="business">Professional</option>
                            <option value="full">Business</option>
                          </select>

                          {["free","trialing"].includes(account.subscription_status || "free") && !account.suspended && (
                            <button type="button" className="restore" disabled={Boolean(busy)} onClick={() => extendTrial(account)}>
                              {busy === `${account.organization_id}-trial` ? "Extending…" : "Extend +7 days"}
                            </button>
                          )}
                          <button
                            className={account.suspended ? "restore" : "suspend"}
                            disabled={planBusy || suspendBusy || busy === `${account.user_id}-delete`}
                            onClick={() => setSuspended(account, !account.suspended)}
                          >
                            {suspendBusy ? "…" : account.suspended ? "Restore" : "Suspend"}
                          </button>
                          <button
                            className="suspend"
                            disabled={planBusy || suspendBusy || busy === `${account.user_id}-delete`}
                            onClick={() => deleteAccount(account)}
                          >
                            {busy === `${account.user_id}-delete` ? "Deleting…" : "Delete"}
                          </button>
                        </div>
                      ) : "—"}
                    </td>
                  </tr>
                );
              })}

              {!loading && !filtered.length && (
                <tr><td colSpan="8">No accounts match this filter.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="saas-billing-note">
        <b>Protected platform control</b>
        <p>
          The account directory and administrative actions are enforced by protected Supabase functions
          that only accept the platform owner.
        </p>
      </div>

      <style jsx>{`
        .pm-mobile-accounts{display:none}
        @media(max-width:800px){
          .pm-desktop-accounts{display:none}
          .pm-mobile-accounts{display:grid;gap:10px;margin:14px 0}
          .pm-account-card{padding:13px;border:1px solid #e0e9ef;border-radius:12px;background:#fff;display:grid;gap:8px;min-width:0}
          .pm-account-card strong,.pm-account-card b{display:block;overflow-wrap:anywhere;color:#193e53}
          .pm-account-card small{display:block;font-size:12px;color:#718294;overflow-wrap:anywhere}
          .pm-mobile-controls{display:flex;gap:6px;flex-wrap:wrap}
          .pm-mobile-controls button,.pm-mobile-controls select{max-width:100%;border-radius:8px;border:1px solid #d4e1eb;background:#f8fbfe;color:#194259;padding:8px;font-size:12px}
        }
      `}</style>
      <SaasStyles />
    </>
  );
}


