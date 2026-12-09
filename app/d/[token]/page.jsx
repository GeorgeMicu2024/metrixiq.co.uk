import "../driver-link.css";
import { loadDriverLinkPage } from "../../../lib/driverLinks/server";
import SeenBeacon from "./SeenBeacon";
import { headers } from "next/headers";
import { METRIC_GUIDE, bandText } from "../../../lib/driverLinks/guide";
import { DICTIONARIES, LANGUAGES, RTL_LANGUAGES, pickLanguage } from "../../../lib/driverLinks/i18n";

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

// Links keep the chosen week, view and language.
function linkTo({ week, view, lang }) {
  const params = new URLSearchParams();
  if (week) params.set("w", week);
  if (view) params.set("v", view);
  if (lang && lang !== "en") params.set("lang", lang);
  const query = params.toString();
  return query ? "?" + query : "?";
}

function Shell({ children, t, lang, here }) {
  const current = LANGUAGES.find(([code]) => code === lang)?.[1] || "English";
  return <main className="dl-page" lang={lang} dir={RTL_LANGUAGES.has(lang) ? "rtl" : "ltr"}><div className="dl-wrap">
    <details className="dl-lang">
      <summary aria-label="Language">🌐 {current}</summary>
      <div>{LANGUAGES.map(([code, name]) => <a key={code} href={linkTo({ ...here, lang: code })} lang={code} aria-current={code === lang ? "true" : undefined}>{name}</a>)}</div>
    </details>
    {children}
    <footer className="dl-footer">{t.footer}</footer>
  </div></main>;
}

export default async function DriverLinkPage({ params, searchParams }) {
  const { token } = await params;
  const query = (await searchParams) || {};
  const week = typeof query.w === "string" ? query.w.slice(0, 40) : "";
  const showTrend = query.v === "trend";
  const lang = pickLanguage(typeof query.lang === "string" ? query.lang : "", (await headers()).get("accept-language") || "");
  const t = DICTIONARIES[lang];
  const name = (key) => t.metrics[key]?.[0] || key;
  const here = { week, view: showTrend ? "trend" : "", lang };
  let page = null;
  let failed = false;
  try {
    page = await loadDriverLinkPage(token, { week });
  } catch (error) {
    failed = true;
    console.error("[metrixiq-error] driver-link-page", error?.message || error);
  }

  if (page?.expired) {
    return <Shell t={t} lang={lang} here={here}><section className="dl-card dl-empty"><h1>{t.expiredTitle}</h1><p>{t.expiredBody}</p></section></Shell>;
  }

  if (!page) {
    return <Shell t={t} lang={lang} here={here}><section className="dl-card dl-empty"><h1>{failed ? t.unavailableTitle : t.inactiveTitle}</h1><p>{failed ? t.unavailableBody : t.inactiveBody}</p></section></Shell>;
  }

  const { driver, company, scorecard } = page;
  const tierClass = TIER_CLASS[scorecard.tier] || "none";
  const summary = scorecard.summary;
  const summaryText = !summary ? t.summaryNoData : !summary.losses.length ? t.summaryPerfect(summary.score)
    : t.summaryLost(summary.score, summary.losses.reduce((sum, m) => sum + m.lost, 0), summary.losses.length, summary.losses.slice(0, 2).map((m) => `${name(m.key)} (-${m.lost})`).join(", "));

  return <Shell t={t} lang={lang} here={here}>
    <SeenBeacon token={token} />
    <header className="dl-head">
      <span className="dl-kicker">{company || t.yourTeam}{driver.site ? " · " + driver.site : ""}</span>
      <h1>{driver.name}</h1>
      <p>{scorecard.weekLabel ? t.scorecardFor(scorecard.weekLabel, scorecard.isLatest) : t.noScorecard}</p>
    </header>

    {scorecard.trendTable?.weeks?.length > 1 && <nav className="dl-tabs" aria-label={t.tabTrend}>
      <a href={linkTo({ week, lang })} aria-current={showTrend ? undefined : "page"}>{t.tabWeek}</a>
      <a href={linkTo({ week, view: "trend", lang })} aria-current={showTrend ? "page" : undefined}>{t.tabTrend}</a>
    </nav>}

    {showTrend && scorecard.trendTable?.weeks?.length > 1 ? <TrendView table={scorecard.trendTable} t={t} name={name} lang={lang} /> : <>
    {scorecard.weekOptions?.length > 1 && <nav className="dl-card dl-weeks" aria-label={t.chooseWeek}>
      <h2>{t.chooseWeek}</h2>
      <div className="dl-week-list">{scorecard.weekOptions.map((option) => <a key={option.key} href={linkTo({ week: option.key, lang })} aria-current={option.key === scorecard.selectedKey ? "page" : undefined} className={"tier-" + (TIER_CLASS[option.tier] || "none")}>
        <small>{option.label}</small><b>{option.score ?? "—"}</b>
      </a>)}</div>
    </nav>}

    {!scorecard.weekLabel ? <section className="dl-card dl-empty"><p>{t.noScorecardBody}</p></section> : <>
      <section className={"dl-card dl-score tier-" + tierClass}>
        <div><span>{t.totalScore}</span><strong dir="ltr">{scorecard.score ?? "—"}<small>/100</small></strong></div>
        <b>{scorecard.tier}</b>
      </section>

      <section className="dl-card dl-explain">
        <h2>{t.whatHappened(scorecard.weekLabel)}</h2>
        <p className="dl-summary">{summaryText}</p>
        {scorecard.metrics.some((m) => m.lost > 0) && <ol className="dl-explain-list">{[...scorecard.metrics].filter((m) => m.lost > 0).sort((a, b) => b.lost - a.lost).map((m) => <li key={m.key} className={"is-" + m.status}>
          <div className="dl-explain-top"><b>{name(m.key)}</b><em>-{m.lost} {t.pts}</em></div>
          <p>{t.had(m.value, m.points, m.maxPoints, m.lost)}</p>
          <p className="dl-next">{m.next ? t.nextStep(m.next.target, m.next.gain) + " " : ""}{t.fullPoints(m.fullTarget)}</p>
          <p className="dl-advice">{t.how} {t.metrics[m.key]?.[2]}</p>
        </li>)}</ol>}
        {scorecard.metrics.some((m) => m.status === "good") && <p className="dl-ok">{t.onTarget} {scorecard.metrics.filter((m) => m.status === "good").map((m) => name(m.key)).join(", ")}.</p>}
      </section>

      <section className="dl-card">
        <h2>{t.yourMetrics}</h2>
        <ul className="dl-metrics">{scorecard.metrics.map((metric) => <li key={metric.key} className={"is-" + metric.status}>
          <div className="dl-metric-top"><span>{name(metric.key)}</span><strong dir="ltr">{metric.value}</strong></div>
          <div className="dl-bar" aria-hidden="true"><i style={{ width: metric.maxPoints ? Math.round((metric.points / metric.maxPoints) * 100) + "%" : "0%" }} /></div>
          <small>{metric.points}/{metric.maxPoints} {t.pts} · {t.status[metric.status]}</small>
        </li>)}</ul>
      </section>
    </>}
    </>}
    {scorecard.weekLabel && <ScoreGuide t={t} />}
  </Shell>;
}

function ScoreGuide({ t }) {
  return <section className="dl-card dl-guide">
    <h2>{t.guideTitle}</h2>
    <p className="dl-trend-note">{t.guideIntro}</p>
    {METRIC_GUIDE.map((m) => <details key={m.key}>
      <summary><span>{t.metrics[m.key][0]}</span><small>{t.upTo(m.max)}</small></summary>
      <p>{t.metrics[m.key][1]}</p>
      <ul>{m.bands.map((band) => <li key={band.join()}>{bandText(band, t)}</li>)}</ul>
      <p className="dl-next">{t.howImprove} {t.metrics[m.key][2]}</p>
    </details>)}
  </section>;
}

function TrendView({ table, t, name, lang }) {
  const weeks = table.weeks;
  return <>
    <section className="dl-card">
      <h2>{t.scoreTrend(weeks.length)}</h2>
      <div className="dl-trend dl-trend-wide" dir="ltr">{weeks.map((w) => <a key={w.key} href={linkTo({ week: w.key, lang })} className={"tier-" + (TIER_CLASS[w.tier] || "none")}>
        <b>{w.score ?? "—"}</b>
        <span className="dl-trend-bar" aria-hidden="true"><i style={{ height: Math.max(4, Math.round(w.score || 0)) + "%" }} /></span>
        <small>{w.label}</small>
      </a>)}</div>
      <p className="dl-trend-note">{t.tapWeek}</p>
    </section>
    <section className="dl-card">
      <h2>{t.metricsByWeek}</h2>
      <p className="dl-trend-note">{t.legend}</p>
      <div className="dl-trend-metrics">{table.metrics.map((m) => {
        const measured = m.cells.filter((c) => c.points != null);
        const full = measured.filter((c) => c.status === "good").length;
        return <section key={m.key}>
          <div className="dl-trend-metric-head"><b>{name(m.key)}</b><small>{measured.length ? t.fullWeeks(full, measured.length) : t.noData}</small></div>
          <div className="dl-trend-cells">{m.cells.map((c, i) => ({ c, w: weeks[i] })).reverse().map(({ c, w }) => <div key={w.key} className={"is-" + c.status}>
            <small>{w.label}</small><b dir="ltr">{c.value}</b><small dir="ltr">{c.points == null ? "—" : c.points + "/" + c.maxPoints}</small>
          </div>)}</div>
        </section>;
      })}</div>
    </section>
  </>;
}
