"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./WeeklyCoach.module.css";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchDriverScorecardStartupData } from "../../lib/data/scorecardData";
import { applyMetricOverrides, fetchMetricOverrides } from "../../lib/data/governanceV2";
import { collectFeedbackPeriods } from "../../lib/scorecards/driverFeedback";
import { addDriverNames, buildWeeklyCoachInput, previousWeekPeriod } from "../../lib/ai-coach/weeklyCoach.mjs";
import { copyText } from "../../lib/clipboard";

async function callCoach(method, body) {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("Please sign in again.");
  const response = await fetch("/api/ai-coach/weekly", {
    method,
    cache: "no-store",
    headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Weekly Coach is unavailable right now.");
  return payload;
}

const FigureWarning = ({ figures }) => figures?.length
  ? <p className={styles.warning}>Check these figures before you use the text: {figures.join(", ")}</p> : null;

// Grows with the text, so a draft is never cut off on a phone.
function DraftMessage({ value, onChange }) {
  const field = useRef(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = field.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = el.scrollHeight + el.offsetHeight - el.clientHeight + "px";
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return <label>Draft message<textarea ref={field} rows={4} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

export default function WeeklyCoach({ organizationId, siteFilter = "all" }) {
  const [configured, setConfigured] = useState(null);
  const [rows, setRows] = useState(null);
  const [periodKey, setPeriodKey] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const run = useRef(0);

  useEffect(() => {
    let live = true;
    run.current += 1;
    setRows(null); setResult(null); setError(""); setBusy(false);
    if (!organizationId) return undefined;
    (async () => {
      try {
        const status = await callCoach("GET");
        if (!live) return;
        setConfigured(status.configured);
        if (!status.configured) return;
        const supabase = getSupabaseBrowserClient();
        const [data, overrides] = await Promise.all([
          fetchDriverScorecardStartupData(supabase, organizationId),
          fetchMetricOverrides(supabase, organizationId, "active"),
        ]);
        if (live) setRows(applyMetricOverrides(data.rows || [], overrides || []));
      } catch (e) {
        if (live) setError(e.message);
      }
    })();
    return () => { live = false; };
  }, [organizationId]);

  const periods = useMemo(() => collectFeedbackPeriods(rows || [], siteFilter), [rows, siteFilter]);
  const period = periods.find((item) => item.key === periodKey) || periods[0] || null;
  const input = useMemo(() => period ? buildWeeklyCoachInput(period, previousWeekPeriod(periods, period), rows || []) : null, [period, periods, rows]);

  // Results belong to one station and week; never show them under another.
  useEffect(() => { run.current += 1; setResult(null); setBusy(false); setCopied(""); }, [period?.key]);

  async function prepare() {
    const current = ++run.current;
    setBusy(true); setError(""); setResult(null);
    try {
      const reply = await callCoach("POST", input.payload);
      if (run.current === current) setResult(addDriverNames(reply, input.drivers));
    } catch (e) {
      if (run.current === current) setError(e.message);
    } finally {
      if (run.current === current) setBusy(false);
    }
  }

  const edit = (ref, message) => setResult((value) => ({ ...value, drivers: value.drivers.map((item) => item.ref === ref ? { ...item, message } : item) }));

  async function copy(item) {
    setCopied(await copyText(item.message) ? item.ref : "failed:" + item.ref);
  }

  return <section className={styles.coach} aria-labelledby="weekly-coach-title">
    <header className={styles.head}>
      <div>
        <h2 id="weekly-coach-title">Weekly Coach</h2>
        <p>A team summary and a draft message for the drivers to speak to first.</p>
      </div>
      {configured && periods.length > 0 && <label className={styles.period}>Scorecard
        <select value={period.key} onChange={(event) => setPeriodKey(event.target.value)}>
          {periods.map((item) => <option key={item.key} value={item.key}>{item.site} · {item.weekLabel} {item.year || ""}</option>)}
        </select>
      </label>}
    </header>

    {configured === false && <p className={styles.note}>Weekly Coach is off. Add ANTHROPIC_API_KEY in Vercel and redeploy to turn it on.</p>}
    {configured && !rows && !error && <p className={styles.note}>Loading scorecards…</p>}
    {rows && !period && <p className={styles.note}>Import a weekly scorecard to use Weekly Coach.</p>}
    {period && !input?.drivers.length && <p className={styles.note}>There are no drivers with enough metrics and room to improve in this scorecard.</p>}

    {input?.drivers.length > 0 && <div className={styles.actions}>
      <button type="button" className="btn primary" disabled={busy} onClick={prepare}>{busy ? "Preparing…" : result ? "Prepare again" : "Prepare coaching"}</button>
      <small>Scores only. Names, Transporter IDs and the station are not sent to Claude.{input.skipped ? ` ${input.skipped} driver${input.skipped === 1 ? "" : "s"} without enough metrics not included.` : ""}</small>
    </div>}
    {error && <p className={styles.error} role="alert">{error}</p>}

    {result && <div className={styles.result} role="region" aria-label="Weekly coaching drafts">
      <div className={styles.summary}><h3>Your team in {period.weekLabel}</h3><p>{result.summary}</p><FigureWarning figures={result.checkFigures} /></div>
      {result.drivers.map((item) => <article key={item.ref} className={styles.driver}>
        <h3>{item.name} <span>{item.score} · {item.tier}</span></h3>
        <p>{item.reason}</p>
        {(item.parcels || item.otherStations.length > 0) && <p className={styles.context}>
          {item.parcels ? item.parcels.toLocaleString("en-GB") + " parcels at " + period.site : ""}
          {item.parcels && item.otherStations.length ? " · " : ""}
          {item.otherStations.length ? "Also has " + period.weekLabel + " data at " + item.otherStations.join(", ") : ""}
        </p>}
        <DraftMessage value={item.message} onChange={(message) => edit(item.ref, message)} />
        <FigureWarning figures={item.checkFigures} />
        <div className={styles.buttons}>
          <button type="button" className="btn ghost compact" onClick={() => copy(item)}>{copied === item.ref ? "Copied ✓" : copied === "failed:" + item.ref ? "Select the text to copy" : "Copy"}</button>
          <a className="btn primary compact" href={"https://wa.me/?text=" + encodeURIComponent(item.message)} target="_blank" rel="noopener noreferrer">Open in WhatsApp</a>
        </div>
      </article>)}
      <p className={styles.note}>AI-written drafts. Read them before you send. Nothing is sent or saved automatically.</p>
    </div>}
  </section>;
}
