import "../driver-link.css";
import { loadDriverLinkPage } from "../../../lib/driverLinks/server";
import SeenBeacon from "./SeenBeacon";

export const dynamic = "force-dynamic";

// Link previews in WhatsApp/SMS read these tags, so they never name the driver.
export const metadata = {
  title: "Your driver scorecard",
  description: "Open to see your latest weekly scorecard.",
  alternates: { canonical: null },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  openGraph: { title: "Your driver scorecard", description: "Open to see your latest weekly scorecard.", url: null },
  twitter: { card: "summary", title: "Your driver scorecard", description: "Open to see your latest weekly scorecard." },
  referrer: "no-referrer",
};

const TIER_CLASS = {
  "Fantastic Plus": "top",
  Fantastic: "top",
  Great: "great",
  Fair: "fair",
  Poor: "poor",
};

const STATUS_TEXT = { good: "Full points", warn: "Can improve", bad: "No points", missing: "No data" };

function Shell({ children }) {
  return <main className="dl-page"><div className="dl-wrap">{children}<footer className="dl-footer">Powered by <b>MetrixIQ</b> · Private scorecard link · Do not forward.</footer></div></main>;
}

export default async function DriverLinkPage({ params, searchParams }) {
  const { token } = await params;
  const query = (await searchParams) || {};
  const week = typeof query.w === "string" ? query.w.slice(0, 40) : "";
  let page = null;
  let failed = false;
  try {
    page = await loadDriverLinkPage(token, { week });
  } catch (error) {
    failed = true;
    console.error("[metrixiq-error] driver-link-page", error?.message || error);
  }

  if (!page) {
    return <Shell><section className="dl-card dl-empty"><h1>{failed ? "Scorecard unavailable" : "This link is no longer active"}</h1><p>{failed ? "Please try again in a few minutes." : "Ask your manager to send you a new scorecard link."}</p></section></Shell>;
  }

  const { driver, company, scorecard } = page;
  const tierClass = TIER_CLASS[scorecard.tier] || "none";
  const maxTrend = 100;
  const report=scorecard.report;
  const signed=n=>n==null?"—":(n>0?"+":"")+n+" pts";

  return <Shell>
    <SeenBeacon token={token} />
    <header className="dl-head">
      <span className="dl-kicker">{company || "Your delivery team"}{driver.site ? " · " + driver.site : ""}</span>
      <h1>{driver.name}</h1>
      <p>{scorecard.weekLabel ? "Scorecard for " + scorecard.weekLabel + (scorecard.isLatest ? " (latest)" : "") : "No scorecard yet"}</p>
    </header>

    {scorecard.weekOptions?.length > 1 && <nav className="dl-card dl-weeks" aria-label="Choose a week">
      <h2>Choose a week</h2>
      <div className="dl-week-list">{scorecard.weekOptions.map((option) => <a key={option.key} href={"?w=" + encodeURIComponent(option.key)} aria-current={option.key === scorecard.selectedKey ? "page" : undefined} className={"tier-" + (TIER_CLASS[option.tier] || "none")}>
        <small>{option.label}</small><b>{option.score ?? "—"}</b>
      </a>)}</div>
    </nav>}

    {!scorecard.weekLabel ? <section className="dl-card dl-empty"><p>Your manager has not uploaded a scorecard for you yet. Check this link again after the next weekly scorecard.</p></section> : <>
      <section className={"dl-card dl-score tier-" + tierClass}>
        <div><span>Total score</span><strong>{scorecard.score ?? "—"}<small>/100</small></strong></div>
        <b>{scorecard.tier}</b>
      </section>

      {scorecard.summary && <section className="dl-card dl-explain">
        <h2>What happened in {scorecard.weekLabel}</h2>
        <p className="dl-summary">{scorecard.summary}</p>
        {scorecard.metrics.some((m) => m.lost > 0) && <ol className="dl-explain-list">{[...scorecard.metrics].filter((m) => m.lost > 0).sort((a, b) => b.lost - a.lost).map((m) => <li key={m.key} className={"is-" + m.status}>
          <div className="dl-explain-top"><b>{m.label}</b><em>-{m.lost} pts</em></div>
          <p>{m.text}</p>
          {m.next && <p className="dl-next">{m.next}</p>}
          {m.advice && <p className="dl-advice">How: {m.advice}</p>}
        </li>)}</ol>}
        {scorecard.metrics.some((m) => m.status === "good") && <p className="dl-ok">On target: {scorecard.metrics.filter((m) => m.status === "good").map((m) => m.label).join(", ")}.</p>}
      </section>}


      <section className="dl-card">
        <h2>Your metrics</h2>
        <ul className="dl-metrics">{scorecard.metrics.map((metric) => <li key={metric.key} className={"is-" + metric.status}>
          <div className="dl-metric-top"><span>{metric.label}</span><strong>{metric.value}</strong></div>
          <div className="dl-bar" aria-hidden="true"><i style={{ width: metric.maxPoints ? Math.round((metric.points / metric.maxPoints) * 100) + "%" : "0%" }} /></div>
          <small>{metric.points}/{metric.maxPoints} pts · {STATUS_TEXT[metric.status]}</small>
        </li>)}</ul>
      </section>

      {report && <section className="dl-card dl-report">
        <span className="dl-kicker">Individual performance report</span>
        <h2>Last {report.weeks} available weeks</h2>
        <div className="dl-report-kpis">
          <div><small>Average score</small><b>{report.average??"—"}</b></div>
          <div><small>Best score</small><b>{report.best??"—"}</b></div>
          <div><small>vs previous report</small><b>{signed(report.weekChange)}</b></div>
          <div><small>First to latest</small><b>{signed(report.periodChange)}</b></div>
        </div>
        <h3>Your action plan</h3>
        {report.actions.length?<ol className="dl-actions">{report.actions.map(item=><li key={item.key}><b>{item.label} · up to {item.latestGap} metric pts</b><strong>{item.target}</strong><p>{item.advice}</p><small>Below full points in {item.belowTargetWeeks} of {item.measuredWeeks} measured weeks.</small></li>)}</ol>:<p>No measured metric is below full points this week. Maintain your standards.</p>}
        {report.missing.length>0&&<p className="dl-report-note">Missing or non-applicable evidence: {report.missing.join(", ")}. Check with your manager; missing values are not treated as confirmed failures in this report.</p>}
        <h3>Recurring opportunities</h3>
        {report.recurringIssues.length?<ul className="dl-recurring">{report.recurringIssues.map(item=><li key={item.key}><span>{item.label}</span><b>{item.belowTargetWeeks}/{item.measuredWeeks} weeks</b></li>)}</ul>:<p>No recurring loss in the measured metrics.</p>}
        <details className="dl-history"><summary>View weekly metric breakdown</summary>{report.metrics.map(item=><section key={item.key}><h4>{item.label}</h4><div className="dl-history-weeks">{item.history.map((w,i)=><div key={w.periodEnd||i}><small>{w.weekLabel}</small><b>{w.value}</b><small>{w.points==null?"No data":w.points+"/"+w.maxPoints+" pts"}</small></div>)}</div></section>)}</details>
        <p className="dl-report-note">Guidance is based on available imported scorecards, not a determination of the cause of an exception. Discuss route and customer evidence with your manager. Metric points are not necessarily the same as changes in the normalised overall score.</p>
      </section>}
      {scorecard.trend.length > 1 && <section className="dl-card">
        <h2>Last {scorecard.trend.length} weeks</h2>
        <div className="dl-trend">{scorecard.trend.map((week) => <div key={week.weekLabel} className={"tier-" + (TIER_CLASS[week.tier] || "none")}>
          <b>{week.score ?? "—"}</b>
          <span className="dl-trend-bar" aria-hidden="true"><i style={{ height: Math.max(4, Math.round(((week.score || 0) / maxTrend) * 100)) + "%" }} /></span>
          <small>{week.weekLabel}</small>
        </div>)}</div>
      </section>}
    </>}
  </Shell>;
}
