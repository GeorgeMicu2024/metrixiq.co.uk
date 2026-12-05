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
  return <main className="dl-page"><div className="dl-wrap">{children}<footer className="dl-footer">Powered by <b>MetrixIQ</b> · Only you and your managers can see this page.</footer></div></main>;
}

export default async function DriverLinkPage({ params }) {
  const { token } = await params;
  let page = null;
  let failed = false;
  try {
    page = await loadDriverLinkPage(token);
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

  return <Shell>
    <SeenBeacon token={token} />
    <header className="dl-head">
      <span className="dl-kicker">{company || "Your delivery team"}{driver.site ? " · " + driver.site : ""}</span>
      <h1>{driver.name}</h1>
      <p>{scorecard.weekLabel ? "Scorecard for " + scorecard.weekLabel : "No scorecard yet"}</p>
    </header>

    {!scorecard.weekLabel ? <section className="dl-card dl-empty"><p>Your manager has not uploaded a scorecard for you yet. Check this link again after the next weekly scorecard.</p></section> : <>
      <section className={"dl-card dl-score tier-" + tierClass}>
        <div><span>Total score</span><strong>{scorecard.score ?? "—"}<small>/100</small></strong></div>
        <b>{scorecard.tier}</b>
      </section>

      {scorecard.focus.length > 0 && <section className="dl-card">
        <h2>Focus this week</h2>
        <ol className="dl-focus">{scorecard.focus.map((item) => <li key={item.metric}><div><b>{item.metric}</b><span>{item.action}</span></div><em>+{item.gain} pts</em></li>)}</ol>
      </section>}

      <section className="dl-card">
        <h2>Your metrics</h2>
        <ul className="dl-metrics">{scorecard.metrics.map((metric) => <li key={metric.key} className={"is-" + metric.status}>
          <div className="dl-metric-top"><span>{metric.label}</span><strong>{metric.value}</strong></div>
          <div className="dl-bar" aria-hidden="true"><i style={{ width: metric.maxPoints ? Math.round((metric.points / metric.maxPoints) * 100) + "%" : "0%" }} /></div>
          <small>{metric.points}/{metric.maxPoints} pts · {STATUS_TEXT[metric.status]}</small>
        </li>)}</ul>
      </section>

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
