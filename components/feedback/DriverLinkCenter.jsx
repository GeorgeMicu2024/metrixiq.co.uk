"use client";

import "../../app/driver-link-center.css";

import { useEffect, useMemo, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchDriverScorecardStartupData } from "../../lib/data/scorecardData";
import { applyMetricOverrides, fetchMetricOverrides } from "../../lib/data/governanceV2";
import { compareDriverScorecardRank } from "../../lib/scorecards/driverRanking";
import { calculateDriverScorecard } from "../../lib/scorecards/driverScoreFormula";
import { collectFeedbackPeriods, scorecardTier } from "../../lib/scorecards/driverFeedback";
import { LoadingPanel, ErrorPanel, EmptyPanel, useLoad } from "../scorecards/ScorecardPrimitives";
import { copyText } from "../../lib/clipboard";
import { createDriverLink, createDriverLinks, driverLinkMessage, fetchDriverLinkStatuses } from "../../lib/driverLinks/client";

// Link Center: personal scorecard links for every driver of a station's
// scorecard. Create them all at once, send them, then see who opened their
// link, what they read (Week, Trend, Explained, CE) and for how long.

const idOf = (row) => String(row?.driver_id || row?.drivers?.id || "").trim();
const nameOf = (row) => String(row?.drivers?.full_name || row?.drivers?.trid || "Unknown driver").trim();
const shownScore = (value) => value == null ? "—" : Number(value).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
const TABS = [["week", "Week"], ["trend", "Trend"], ["explained", "Explained"]];

function duration(seconds) {
  const s = Math.round(Number(seconds) || 0);
  if (!s) return "—";
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  return m < 60 ? m + "m " + String(s % 60).padStart(2, "0") + "s" : Math.floor(m / 60) + "h " + (m % 60) + "m";
}

function when(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// What the link tells us about the driver's interest.
export function linkState(status, site) {
  if (!status) return { key: "none", label: "No link" };
  if (status.expired) return { key: "expired", label: "Expired", seen: Boolean(status.lastViewedAt) };
  if ((status.site || "") !== (site || "")) return { key: "other", label: status.site ? "Link for " + status.site : "Old link (no station)" };
  if (!status.lastViewedAt) return { key: "unopened", label: "Not opened" };
  const views = status.views || {};
  const detail = Number(status.seconds || 0) >= 45 || Number(views.explained || 0) > 0 || Number(views.trend || 0) > 0 || Number(status.viewCount || 0) >= 2;
  return detail ? { key: "read", label: "Read it" } : { key: "opened", label: "Opened briefly" };
}

export default function DriverLinkCenter({ organizationId, siteFilter = "all", allowedSites = [], refreshKey = 0 }) {
  const [periodKey, setPeriodKey] = useState("");
  const [filter, setFilter] = useState("all");
  const [statuses, setStatuses] = useState({});
  const [statusTick, setStatusTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const load = useLoad(async () => {
    const supabase = getSupabaseBrowserClient();
    const [data, overrides] = await Promise.all([
      fetchDriverScorecardStartupData(supabase, organizationId),
      fetchMetricOverrides(supabase, organizationId, "active"),
    ]);
    return { rows: applyMetricOverrides(data.rows || [], overrides || []) };
  }, [organizationId, refreshKey]);

  // Link statuses refresh every minute while the page is open.
  useEffect(() => {
    let live = true;
    if (!organizationId) return undefined;
    fetchDriverLinkStatuses(organizationId)
      .then((value) => { if (live) { setStatuses(value || {}); setUpdatedAt(new Date()); } })
      .catch((e) => { if (live) setError(e.message); });
    const timer = window.setTimeout(() => setStatusTick((n) => n + 1), 60000);
    return () => { live = false; window.clearTimeout(timer); };
  }, [organizationId, statusTick]);

  const allowedKey = (allowedSites || []).join("|");
  const periods = useMemo(
    () => collectFeedbackPeriods(load.data?.rows || [], siteFilter, allowedKey ? allowedKey.split("|") : []),
    [load.data, siteFilter, allowedKey]
  );
  const period = periods.find((item) => item.key === periodKey) || periods[0] || null;

  const drivers = useMemo(() => {
    if (!period) return [];
    return period.rows.map((row) => {
      const score = calculateDriverScorecard(row).value;
      return { ...row, displayScore: score, tier: scorecardTier(score) };
    }).sort(compareDriverScorecardRank).map((row, index) => {
      const status = statuses[idOf(row)];
      return { ...row, rank: index + 1, status, state: linkState(status, period.site) };
    });
  }, [period, statuses]);

  const count = (keys) => drivers.filter((row) => keys.includes(row.state.key)).length;
  const working = count(["unopened", "opened", "read"]);
  const opened = count(["opened", "read"]);
  const read = count(["read"]);
  // A working link for another station is not replaced in bulk: the driver
  // may still need it. It can be replaced on its own row.
  const needLink = drivers.filter((row) => ["none", "expired"].includes(row.state.key));
  const otherStation = drivers.filter((row) => row.state.key === "other");
  const FILTERS = [
    ["all", "All", drivers.length],
    ["unopened", "Not opened", count(["unopened"])],
    ["opened", "Opened briefly", count(["opened"])],
    ["read", "Read it", read],
    ["need", "Need a link", needLink.length + otherStation.length],
  ];
  const shown = drivers.filter((row) => filter === "all" || (filter === "need" ? ["none", "expired", "other"].includes(row.state.key) : row.state.key === filter));

  const urlFor = (row) => (["unopened", "opened", "read"].includes(row.state.key) && row.status?.path ? window.location.origin + row.status.path : "");

  async function replaceOne(row) {
    setBusy(idOf(row)); setError(""); setNotice("");
    try {
      const link = await createDriverLink(organizationId, idOf(row), true, period.site);
      setStatuses((current) => ({ ...current, [idOf(row)]: { ...link, views: link.views || {}, seconds: link.seconds || 0 } }));
      setNotice("New " + period.site + " link for " + nameOf(row) + ". The old link no longer works.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function createAll() {
    if (!needLink.length || !period) return;
    setBusy("create"); setError(""); setNotice("");
    try {
      const result = await createDriverLinks(organizationId, needLink.map(idOf), period.site);
      setStatuses((current) => {
        const next = { ...current };
        for (const [id, link] of Object.entries(result.links || {})) next[id] = { ...link, views: link.views || {}, seconds: link.seconds || 0 };
        return next;
      });
      setNotice(`${result.created} link${result.created === 1 ? "" : "s"} created for ${period.site}. They work for 24 hours: send them today.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  // The button itself says it worked: on a phone the notice at the top is off screen.
  async function copyOne(row) {
    const url = urlFor(row);
    if (!url) return;
    // Copy gives the link alone; the WhatsApp button sends the full message.
    const ok = await copyText(url);
    setCopied(ok ? idOf(row) : "failed:" + idOf(row));
    window.setTimeout(() => setCopied((current) => (current.endsWith(idOf(row)) ? "" : current)), 2500);
  }

  if (load.loading) return <LoadingPanel text="Loading scorecards and links…" />;
  if (load.error) return <ErrorPanel error={load.error} />;
  if (!period) return <EmptyPanel title="No scorecards yet" text="Import a weekly scorecard to send drivers their links." />;

  return <div className="dlc">
    <header className="dlc-head">
      <div>
        <h1>Link Center</h1>
        <p>Send every driver their personal scorecard and see who opened it. Links work for 24 hours.</p>
      </div>
      <label className="dlc-period"><span>Scorecard</span>
        <select value={period.key} onChange={(e) => { setPeriodKey(e.target.value); setFilter("all"); setNotice(""); }}>
          {periods.map((item) => <option key={item.key} value={item.key}>{item.site} · {item.weekLabel} {item.year || ""}</option>)}
        </select>
      </label>
    </header>

    <section className="dlc-tiles" aria-label="Summary">
      <div><small>Drivers</small><b>{drivers.length}</b><span>{period.site} · {period.weekLabel}</span></div>
      <div><small>Links working</small><b>{working}</b><span>{needLink.length + otherStation.length ? needLink.length + otherStation.length + " need a link" : "Everyone has a link"}</span></div>
      <div className="is-opened"><small>Opened</small><b>{opened}</b><span>{working ? Math.round((opened / working) * 100) + "% of links" : "—"}</span></div>
      <div className="is-read"><small>Read it</small><b>{read}</b><span>Read the plan or trend, or stayed 45s+</span></div>
      <div className="is-unopened"><small>Not opened</small><b>{count(["unopened"])}</b><span>Remind them</span></div>
    </section>

    <section className="dlc-actions">
      <button type="button" className="btn primary" disabled={!needLink.length || Boolean(busy)} onClick={createAll}>
        {busy === "create" ? "Creating…" : needLink.length ? `Create links for ${needLink.length} driver${needLink.length === 1 ? "" : "s"}` : "All links created"}
      </button>
      <button type="button" className="btn ghost" disabled={Boolean(busy)} onClick={() => setStatusTick((n) => n + 1)}>↻ Refresh</button>
      {updatedAt && <small>Updated {updatedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · refreshes every minute</small>}
    </section>
    {notice && <p className="dlc-notice" role="status">{notice}</p>}
    {error && <p className="dlc-error" role="alert">{error}</p>}

    <nav className="dlc-filters" aria-label="Filter drivers">{FILTERS.map(([key, label, n]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label} <b>{n}</b></button>)}</nav>

    <section className="dlc-table" aria-label="Drivers">
      <div className="dlc-row dlc-row-head" aria-hidden="true"><span>#</span><span>Driver</span><span>Score</span><span>Link</span><span>Pages read</span><span>Time</span><span /></div>
      {shown.length ? shown.map((row) => {
        const url = urlFor(row);
        const live = ["unopened", "opened", "read"].includes(row.state.key);
        const views = row.status?.views || {};
        return <div key={idOf(row)} className={"dlc-row is-" + row.state.key}>
          <span className="dlc-rank">#{row.rank}</span>
          <span className="dlc-name"><b>{nameOf(row)}</b><small>{row.drivers?.trid || ""}</small></span>
          <span className={"dlc-score " + row.tier.cls}><b>{shownScore(row.displayScore)}</b><small>{row.tier.label}</small></span>
          <span className="dlc-state">
            <em className={"dlc-pill is-" + row.state.key}>{row.state.label}</em>
            <small>{row.status?.lastViewedAt ? "Last " + when(row.status.lastViewedAt) + (row.status.viewCount > 1 ? " · " + row.status.viewCount + " opens" : "") : row.status?.createdAt && live ? "Sent " + when(row.status.createdAt) : ""}</small>
          </span>
          <span className="dlc-views">{row.status?.lastViewedAt ? TABS.map(([key, label]) => <i key={key} className={Number(views[key] || 0) ? "is-on" : ""} title={label + ": " + Number(views[key] || 0)}>{label}{Number(views[key] || 0) > 1 ? " ×" + views[key] : ""}</i>) : <small>—</small>}</span>
          <span className="dlc-time">{duration(row.status?.seconds)}</span>
          <span className="dlc-buttons">
            {url ? <>
              <a className="btn primary compact" href={"https://wa.me/?text=" + encodeURIComponent(driverLinkMessage(nameOf(row), url))} target="_blank" rel="noopener noreferrer">WhatsApp</a>
              <button type="button" className={"btn ghost compact" + (copied === idOf(row) ? " is-copied" : "")} onClick={() => copyOne(row)}>{copied === idOf(row) ? "Link copied ✓" : copied === "failed:" + idOf(row) ? "Use WhatsApp" : "Copy link"}</button>
            </> : row.state.key === "other" ? <button type="button" className="btn ghost compact" disabled={Boolean(busy)} onClick={() => replaceOne(row)}>{busy === idOf(row) ? "Creating…" : "Make " + period.site + " link"}</button>
              : <small>{row.state.key === "none" ? "Create links above" : "Create a new link above"}</small>}
          </span>
        </div>;
      }) : <p className="dlc-empty">No drivers in this filter.</p>}
    </section>
    <p className="dlc-foot">“Opened” counts only when the driver opens the page in a browser; WhatsApp link previews do not count. Pages read and time are recorded for links opened from now on.</p>
  </div>;
}
