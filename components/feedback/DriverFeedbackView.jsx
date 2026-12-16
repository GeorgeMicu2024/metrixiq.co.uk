"use client";

import "../../app/driver-feedback.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchDriverScorecardStartupData, fetchWeeklyScorecardRows } from "../../lib/data/scorecardData";
import { applyMetricOverrides, fetchMetricOverrides } from "../../lib/data/governanceV2";
import {
  buildDriverScorecardConcessionMap,
  fetchDriverScorecardConcessionSnapshots,
} from "../../lib/data/concessions";
import { compareDriverScorecardRank } from "../../lib/scorecards/driverRanking";
import { calculateDriverScorecard } from "../../lib/scorecards/driverScoreFormula";
import {
  buildDriverFeedback,
  buildGroupFeedback,
  collectFeedbackPeriods,
  driverFeedbackIssues,
  scorecardActivitySite,
  scorecardTier,
} from "../../lib/scorecards/driverFeedback";
import { LoadingPanel, ErrorPanel, EmptyPanel, useLoad } from "../scorecards/ScorecardPrimitives";
import DriverLinkPanel from "../drivers/DriverLinkPanel";
import { fetchDriverLinkStatuses } from "../../lib/driverLinks/client";

const driverId = (row) => String(row?.driver_id || row?.drivers?.id || row?.drivers?.trid || "").trim();
const driverName = (row) => String(row?.drivers?.full_name || row?.drivers?.trid || "Unknown driver").trim();
const shownScore = (value) => value == null ? "—" : Number(value).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");

async function copyToClipboard(value) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Some in-app browsers block the clipboard API.
    }
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.focus();
  field.select();
  const copied = document.execCommand("copy");
  document.body.removeChild(field);
  if (!copied) throw new Error("Copy is blocked by this browser. Select the text and copy it manually.");
}


function prepareFeedbackRows(rows, overrides, concessionSnapshots) {
  const effectiveRows = applyMetricOverrides(rows || [], overrides || []);
  const concessionMap = buildDriverScorecardConcessionMap(concessionSnapshots || []);
  const concessionOverrides = new Map();
  for (const override of overrides || []) {
    if (override.status === "active" && override.metric_key === "concessions") {
      concessionOverrides.set(String(override.driver_id) + "::" + override.week_label, Number(override.override_value));
    }
  }
  return effectiveRows.map((row) => {
    const site = scorecardActivitySite(row);
    const id = driverId(row) + "::" + row.week_label;
    const snapshotKey = site + "::" + row.week_label + "::" + String(row.drivers?.trid || "").trim().toUpperCase();
    const snapshot = concessionMap.get(snapshotKey);
    const concessions = concessionOverrides.has(id)
      ? concessionOverrides.get(id)
      : snapshot ? snapshot.dnr : row.concessions;
    return { ...row, concessions };
  });
}

export default function DriverFeedbackView({
  organizationId,
  siteFilter = "all",
  allowedSites = [],
  refreshKey = 0,
}) {
  const [refreshTick, setRefreshTick] = useState(0);
  const [periodKey, setPeriodKey] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [detail, setDetail] = useState("short");
  const [tone, setTone] = useState("professional");
  const [language,setLanguage]=useState("en");
  const [groupEdit,setGroupEdit]=useState({key:"",text:""});
  const [editedFor, setEditedFor] = useState("");
  const [editedMessage, setEditedMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedKeys, setCopiedKeys] = useState(() => new Set());
  const [linkStatuses, setLinkStatuses] = useState({});
  useEffect(() => {
    let live = true;
    setLinkStatuses({});
    if (organizationId) fetchDriverLinkStatuses(organizationId).then((value) => { if (live) setLinkStatuses(value); }).catch(() => {});
    return () => { live = false; };
  }, [organizationId]);
  const listRef = useRef(null);
  const previewRef = useRef(null);

  const load = useLoad(async () => {
    const supabase = getSupabaseBrowserClient();
    const [data, overrides, concessionSnapshots] = await Promise.all([
      fetchDriverScorecardStartupData(supabase, organizationId),
      fetchMetricOverrides(supabase, organizationId, "active"),
      fetchDriverScorecardConcessionSnapshots(supabase, organizationId),
    ]);
    return {
      rows: prepareFeedbackRows(data.rows || [], overrides, concessionSnapshots),
      overrides,
      concessionSnapshots,
    };
  }, [organizationId, refreshKey, refreshTick]);

  // Render feedback for recent scorecards first; load older weeks in the
  // background, preserving the same score/override and concession rules.
  const [archive, setArchive] = useState({ organizationId: "", rows: null, loading: false, error: "" });
  useEffect(() => {
    if (load.loading || !load.data || !organizationId) return;
    let alive = true;
    setArchive({ organizationId, rows: null, loading: true, error: "" });
    const timer = window.setTimeout(() => {
      // The last 6 weeks are enough for feedback; the whole archive (every
      // week since the first import) took 10+ seconds to load.
      fetchWeeklyScorecardRows(getSupabaseBrowserClient(), organizationId, { since: new Date(Date.now() - 42 * 86400000).toISOString().slice(0, 10) })
        .then((result) => {
          if (!alive) return;
          setArchive({
            organizationId,
            rows: prepareFeedbackRows(
              result.rows || [], load.data.overrides || [], load.data.concessionSnapshots || []
            ),
            loading: false,
            error: "",
          });
        })
        .catch((error) => {
          if (!alive) return;
          setArchive({ organizationId, rows: null, loading: false,
            error: error?.message || "Could not load older feedback weeks." });
        });
    }, 300);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [organizationId, load.loading, load.data]);

  const currentRows = archive.organizationId === organizationId && archive.rows
    ? archive.rows : load.data?.rows || [];
  const allowedKey = (allowedSites || []).join("|");
  const periods = useMemo(
    () => collectFeedbackPeriods(currentRows, siteFilter, allowedKey ? allowedKey.split("|") : []),
    [currentRows, siteFilter, allowedKey]
  );
  const period = periods.find((item) => item.key === periodKey) || periods[0] || null;

  const drivers = useMemo(() => {
    if (!period) return [];
    return period.rows.map((row) => {
      const scored = calculateDriverScorecard(row);
      return {
        ...row,
        displayScore: scored.value,
        issueCount: driverFeedbackIssues(row).length,
        scoreCoverage: scored.coverage || 0,
        tier: scorecardTier(scored.value),
      };
    }).sort(compareDriverScorecardRank).map((row, index) => ({ ...row, rank: index + 1 }));
  }, [period]);

  const filtered = useMemo(() => {
    const phrase = search.trim().toLowerCase();
    return drivers.filter((row) => {
      if (filter === "attention" && !row.issueCount) return false;
      if (filter === "on-track" && (row.issueCount || row.displayScore == null)) return false;
      if (!phrase) return true;
      return [driverName(row), row.drivers?.trid, row.rank].some((value) =>
        String(value || "").toLowerCase().includes(phrase)
      );
    });
  }, [drivers, filter, search]);

  const selectedRow = filtered.find((row) => driverId(row) === selectedId) || filtered[0] || null;
  const generated = selectedRow
    ? buildDriverFeedback(selectedRow, { site: period.site, weekLabel: period.weekLabel+" "+(period.year||""), tone, detail, language })
    : null;
  const messageKeyFor = row => organizationId+"::"+period?.key+"::"+driverId(row)+"::"+tone+"::"+detail+"::"+language+"::"+messageFor(row);
  const selectedKey = selectedRow ? messageKeyFor(selectedRow) : "";
  const draft = editedFor === selectedKey ? editedMessage : generated?.message || "";
  const groupGenerated=period?buildGroupFeedback(drivers,{site:period.site,weekLabel:period.weekLabel+" "+(period.year||""),language}):"";
  const groupKey=organizationId+"::"+period?.key+"::"+language+"::"+groupGenerated;
  const groupDraft=groupEdit.key===groupKey?groupEdit.text:groupGenerated;
  const attentionCount = drivers.filter((row) => row.issueCount > 0).length;
  const needData = drivers.filter((row) => row.displayScore == null).length;
  const onTrackCount = drivers.filter((row) => !row.issueCount && row.displayScore != null).length;

  function revealMobilePanel(ref) {
    if (window.matchMedia("(max-width: 900px)").matches) {
      window.requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    }
  }

  async function copyMessage(message, name, key = "") {
    try {
      await copyToClipboard(message);
      setNotice("Copied message for " + name + ".");
      if (key) setCopiedKeys((current) => new Set([...current, key]));
    } catch (error) {
      setNotice(error?.message || "Could not copy this message.");
    }
  }

  function messageFor(row) {
    return buildDriverFeedback(row, { site: period.site, weekLabel: period.weekLabel+" "+(period.year||""), tone, detail, language }).message;
  }

  function downloadMessages() {
    if (!filtered.length || !period) return;
    const contents = filtered.map((row) =>
      "===== " + driverName(row) + " =====\n" + messageFor(row)
    ).join("\n\n----------------------------------------\n\n");
    const file = new Blob([contents], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "MetrixIQ-Driver-Feedback-" + period.site + "-" + period.weekLabel + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Downloaded " + filtered.length + " individual messages.");
  }

  if (load.loading) return <LoadingPanel text="Preparing recent scorecard feedback…" />;
  if (load.error) return <ErrorPanel error={load.error} />;

  return (
    <main className="feedback-page">
      <header className="feedback-hero">
        <div>
          <span className="feedback-kicker">METRIXIQ · DRIVER COACHING</span>
          <h1>WhatsApp Message Center</h1>
          <p>Personal WhatsApp-ready messages based on each driver's actual weekly scorecard. Review and edit before sending.</p>
        </div>
        <button type="button" className="feedback-refresh" onClick={() => { setRefreshTick((value) => value + 1); setNotice(""); }}>
          ↻ Refresh scorecards
        </button>
      </header>

      {periods.length === 0 ? (
        <EmptyPanel title="No weekly driver scorecards found" text="Import a DSP scorecard for an accessible site first. Feedback is never generated from unrelated daily or POD uploads." />
      ) : (
        <>
          <section className="feedback-toolbar" aria-label="Feedback filters">
            <label>
              <span>WEEK & SITE</span>
              <select value={period.key} onChange={(event) => { setPeriodKey(event.target.value); setSelectedId(""); setNotice(""); }}>
                {periods.map((item) => (
                  <option key={item.key} value={item.key}>{item.site} · {item.weekLabel} · {item.year || "—"} · {item.rows.length} drivers</option>
                ))}
              </select>
            </label>
            <label>
              <span>SEARCH DRIVER</span>
              <input type="search" placeholder="Name, TRID or rank…" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <label>
              <span>SHOW</span>
              <select value={filter} onChange={(event) => { setFilter(event.target.value); setSelectedId(""); }}>
                <option value="all">All drivers</option>
                <option value="attention">Needs attention</option>
                <option value="on-track">No flagged issues</option>
              </select>
            </label>
          </section>

          <section className="feedback-summary" aria-label="Weekly feedback summary">
            <article><span>DRIVERS</span><strong>{drivers.length}</strong><small>Official scorecard cohort</small></article>
            <article><span>NEED FEEDBACK</span><strong>{attentionCount}</strong><small>Metrics with lost points</small></article>
            <article><span>NO FLAGGED ISSUES</span><strong>{onTrackCount}</strong><small>Available scorecard metrics</small></article>
            <article><span>MISSING SCORES</span><strong>{needData}</strong><small>Not treated as driver errors</small></article>
          </section>

          <section className="feedback-toolbar" aria-label="Message language"><label><span>MESSAGE LANGUAGE</span><select aria-label="Message language" value={language} onChange={e=>{setLanguage(e.target.value);setNotice("");}}><option value="en">English</option><option value="ro">Română</option></select></label></section>
          <details className="panel mx2-detail" style={{padding:14,marginBottom:14}}><summary>Team message · {period.site} · {period.weekLabel} {period.year}</summary><p className="feedback-message-hint">Aggregate summary of all drivers in the selected scorecard period, without names or individual scores. Search filters affect individual messages only.</p><textarea aria-label="Edit team message" style={{width:"100%",boxSizing:"border-box"}} value={groupDraft} onChange={e=>setGroupEdit({key:groupKey,text:e.target.value})} rows={8}/><div className="feedback-actions"><button type="button" className="feedback-copy-main" onClick={()=>copyMessage(groupDraft,period.site+" team")} disabled={!groupDraft.trim()}>Copy team message</button>{groupDraft.trim()&&<a className="feedback-share-main" href={"https://wa.me/?text="+encodeURIComponent(groupDraft)} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>}<button type="button" onClick={()=>setGroupEdit({key:"",text:""})}>Reset team message</button></div><p className="feedback-whatsapp-hint">Review the draft and select the correct group yourself. Nothing is sent automatically.</p></details>
          <div className="feedback-workspace">
            <section ref={listRef} className="feedback-list-card" aria-label="Drivers">
              <div className="feedback-list-head">
                <div><h2>Driver messages</h2><p>{filtered.length} driver{filtered.length === 1 ? "" : "s"} in this view</p></div>
                <button type="button" onClick={downloadMessages} disabled={!filtered.length}>↓ Export TXT</button>
              </div>
              {notice && <p className="feedback-list-notice">{notice}</p>}
              <div className="feedback-list">
                {filtered.length ? filtered.map((row) => {
                  const active = selectedRow && driverId(row) === driverId(selectedRow);
                  const rowKey = messageKeyFor(row);
                  const copied = copiedKeys.has(rowKey);
                  return (
                    <div className={"feedback-driver" + (active ? " selected" : "")} key={driverId(row)}>
                      <button type="button" className="feedback-driver-select" aria-pressed={Boolean(active)} onClick={() => { setSelectedId(driverId(row)); setNotice(""); revealMobilePanel(previewRef); }}>
                        <span className="feedback-driver-rank">#{row.rank}</span>
                        <span className="feedback-driver-info">
                          <strong>{driverName(row)}</strong>
                          <small><span className="feedback-driver-trid">{row.drivers?.trid || period.site} · </span>{row.displayScore == null ? "Score unavailable" : row.issueCount ? row.issueCount + " to review" : "No flagged issues"}{linkStatuses[driverId(row)] && <span className={"feedback-driver-link" + (linkStatuses[driverId(row)].lastViewedAt ? "" : " unseen")} title={linkStatuses[driverId(row)].lastViewedAt ? "Opened their scorecard link" : "Scorecard link not opened yet"}>{linkStatuses[driverId(row)].lastViewedAt ? "✓ Seen" : "Link not opened"}</span>}</small>
                        </span>
                        <span className={"feedback-driver-score " + row.tier.cls}>
                          <b>{shownScore(row.displayScore)}</b>
                          <small>{row.tier.label}</small>
                        </span>
                      </button>
                      <button type="button" className={"feedback-quick-copy" + (copied ? " copied" : "")} onClick={() => copyMessage(messageFor(row), driverName(row), rowKey)} aria-label={(copied ? "Copied feedback for " : "Copy feedback for ") + driverName(row)} title={copied ? "Copied" : "Copy feedback"}>{copied ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>}<span>{copied ? "Copied" : "Copy"}</span></button>
                    </div>
                  );
                }) : <p className="feedback-no-results">No drivers match these filters.</p>}
              </div>
            </section>

            <section ref={previewRef} className="feedback-message-card" aria-label="Individual message preview">
              {selectedRow ? (
                <>
                  <button type="button" className="feedback-back-list" onClick={() => revealMobilePanel(listRef)}>↑ Back to drivers</button>
                  <div className="feedback-message-head">
                    <div>
                      <span className="feedback-kicker">MESSAGE PREVIEW</span>
                      <h2>{driverName(selectedRow)}</h2>
                      <p>#{selectedRow.rank} · {period.weekLabel} · {period.site} · {selectedRow.tier.label}</p>
                      <p className="feedback-preview-trid">TRID: {selectedRow.drivers?.trid || "—"}</p>
                    </div>
                    <span className={"feedback-issue-badge" + (selectedRow.issueCount ? " attention" : "")}>
                      {selectedRow.displayScore == null ? "Check data" : selectedRow.issueCount ? selectedRow.issueCount + " areas to review" : "On track"}
                    </span>
                  </div>
                  <div className="feedback-message-options">
                    <label><span>TONE</span><select value={tone} onChange={(event) => setTone(event.target.value)}>
                      <option value="professional">Professional</option>
                      <option value="firm">Firm</option>
                    </select></label>
                    <label><span>LENGTH</span><select value={detail} onChange={(event) => setDetail(event.target.value)}>
                      <option value="short">WhatsApp · concise</option>
                      <option value="detailed">Detailed · all issues</option>
                    </select></label>
                  </div>
                  <textarea aria-label="Edit individual feedback message" value={draft} onChange={(event) => {
                    setEditedFor(selectedKey);
                    setEditedMessage(event.target.value);
                  }} rows={13} spellCheck />
                  <p className="feedback-message-hint">
                    Generated from recorded values and scorecard point bands. Suggestions are coaching advice, not proof of a specific driving event.
                  </p>
                  <div className="feedback-actions">
                    <button type="button" className="feedback-copy-main" onClick={() => copyMessage(draft, driverName(selectedRow), draft === generated?.message ? selectedKey : "")}>⧉ Copy message</button>
                    <a className="feedback-share-main" href={`https://wa.me/?text=${encodeURIComponent(draft)}`} target="_blank" rel="noopener noreferrer">↗ Open WhatsApp</a>
                    <button type="button" onClick={() => { setEditedFor(""); setEditedMessage(""); }}>Reset text</button>
                  </div>
                  <p className="feedback-whatsapp-hint">Opens WhatsApp with this message ready. Choose the driver and press Send; nothing is sent automatically.</p>
                  {notice && <p className="feedback-notice" role="status">{notice}</p>}
                  {selectedRow.driver_id && <DriverLinkPanel
                    organizationId={organizationId}
                    driverId={selectedRow.driver_id}
                    driverName={driverName(selectedRow)}
                    site={period.site && period.site !== "UNASSIGNED" ? period.site : ""}
                    weekLabel={period.weekLabel + " " + (period.year || "")}
                    onChange={(id, link) => setLinkStatuses((current) => {
                      const next = { ...current };
                      if (link?.active) next[id] = { lastViewedAt: link.lastViewedAt, viewCount: link.viewCount, createdAt: link.createdAt };
                      else delete next[id];
                      return next;
                    })}
                    onInsert={(url) => {
                      if (draft.includes(url)) { setNotice("The link is already in this message."); return; }
                      setEditedFor(selectedKey);
                      setEditedMessage(draft.trimEnd() + "\n\nYour full scorecard: " + url);
                      setNotice("Link added to the message.");
                    }}
                  />}
                </>
              ) : <p className="feedback-no-results">Choose a driver to prepare a message.</p>}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
