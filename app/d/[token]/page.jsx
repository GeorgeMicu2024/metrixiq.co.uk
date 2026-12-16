import "../driver-link.css";
import { loadDriverLinkPage } from "../../../lib/driverLinks/server";
import SeenBeacon from "./SeenBeacon";
import { headers } from "next/headers";
import { METRIC_GUIDE, bandText } from "../../../lib/driverLinks/guide";
import { LOWER_IS_BETTER, METRIC_TARGETS, linePoints, pathFor, weekNumber, weekRange } from "../../../lib/driverLinks/chart";
import { DICTIONARIES, LANGUAGES, RTL_LANGUAGES, pickLanguage } from "../../../lib/driverLinks/i18n";
import { CARD_KEYS, EXPLAINED_LANGUAGES, TAB_EXPLAINED, cardDefinition, explainedFor } from "../../../lib/driverLinks/explained";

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
  const [, current = "English", currentFlag = "🌐"] = LANGUAGES.find(([code]) => code === lang) || [];
  return <main className="dl-page" lang={lang} dir={RTL_LANGUAGES.has(lang) ? "rtl" : "ltr"}><div className="dl-wrap">
    <details className="dl-lang">
      <summary aria-label="Language"><span className="dl-flag" aria-hidden="true">{currentFlag}</span> {current}</summary>
      <div>{LANGUAGES.map(([code, name, flag]) => <a key={code} href={linkTo({ ...here, lang: code })} lang={code} aria-current={code === lang ? "true" : undefined}><span className="dl-flag" aria-hidden="true">{flag}</span> {name}</a>)}</div>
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
  const showExplained = query.v === "explained";
  const lang = pickLanguage(typeof query.lang === "string" ? query.lang : "", (await headers()).get("accept-language") || "");
  const t = DICTIONARIES[lang];
  const name = (key) => t.metrics[key]?.[0] || key;
  const here = { week, view: showTrend ? "trend" : showExplained ? "explained" : "", lang };
  const weekTitle = (label) => { const n = weekNumber(label); return n ? t.weekNo(n) : label; };
  const weekFull = (label, start, end) => [weekTitle(label), weekRange(start, end, lang)].filter(Boolean).join(" · ");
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
      <p>{scorecard.weekLabel ? t.scorecardFor(weekFull(scorecard.weekLabel, scorecard.periodStart, scorecard.periodEnd), scorecard.isLatest) : t.noScorecard}</p>
    </header>

    {scorecard.weekLabel && (() => {
      const hasTrend = scorecard.trendTable?.weeks?.length > 1;
      const tabs = [
        ["", t.tabWeek, !showTrend && !showExplained],
        ...(hasTrend ? [["trend", t.tabTrend, showTrend]] : []),
        ["explained", TAB_EXPLAINED[lang] || TAB_EXPLAINED.en, showExplained],
      ];
      return <nav className="dl-tabs" aria-label={t.tabWeek} style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map(([view, label, active]) => <a key={view || "week"} href={linkTo({ week, view, lang })} aria-current={active ? "page" : undefined}>{label}</a>)}
      </nav>;
    })()}

    {showExplained && scorecard.weekLabel ? <ExplainedView scorecard={scorecard} t={t} lang={lang} when={weekFull(scorecard.weekLabel, scorecard.periodStart, scorecard.periodEnd)} /> : showTrend && scorecard.trendTable?.weeks?.length > 1 ? <TrendView table={scorecard.trendTable} t={t} name={name} lang={lang} /> : <>
    {scorecard.weekOptions?.length > 1 && <nav className="dl-card dl-weeks" aria-label={t.chooseWeek}>
      <h2>{t.chooseWeek}</h2>
      <div className="dl-week-list">{scorecard.weekOptions.map((option) => <a key={option.key} href={linkTo({ week: option.key, lang })} aria-current={option.key === scorecard.selectedKey ? "page" : undefined} className={"tier-" + (TIER_CLASS[option.tier] || "none")}>
        <small>{weekTitle(option.label)}</small><b>{option.score ?? "—"}</b><small className="dl-week-dates">{weekRange(option.periodStart, option.periodEnd, lang)}</small>
      </a>)}</div>
    </nav>}

    {!scorecard.weekLabel ? <section className="dl-card dl-empty"><p>{t.noScorecardBody}</p></section> : <>
      <section className={"dl-card dl-score tier-" + tierClass}>
        <div><span>{t.totalScore}</span><strong dir="ltr">{scorecard.score ?? "—"}<small>/100</small></strong></div>
        <b>{scorecard.tier}</b>
      </section>

      <section className="dl-card dl-explain">
        <h2>{t.whatHappened(weekTitle(scorecard.weekLabel))}</h2>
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
        <p className="dl-trend-note">{t.guideIntro}</p>
        <ul className="dl-metrics">{scorecard.metrics.map((metric) => {
          const guide = METRIC_GUIDE.find((g) => g.key === metric.key);
          return <li key={metric.key} className={"is-" + metric.status}><details>
            <summary>
              <div className="dl-metric-top"><span>{name(metric.key)}</span><strong dir="ltr">{metric.value}</strong></div>
              <div className="dl-bar" aria-hidden="true"><i style={{ width: metric.maxPoints ? Math.round((metric.points / metric.maxPoints) * 100) + "%" : "0%" }} /></div>
              <small>{metric.points}/{metric.maxPoints} {t.pts} · {t.status[metric.status]} <span className="dl-more" aria-hidden="true">ⓘ</span></small>
            </summary>
            <div className="dl-metric-guide">
              <p>{t.metrics[metric.key]?.[1]}</p>
              {guide && <ul>{guide.bands.map((band) => <li key={band.join()}>{bandText(band, t)}</li>)}</ul>}
              {metric.lost === 0 && <p className="dl-next">{t.howImprove} {t.metrics[metric.key]?.[2]}</p>}
            </div>
          </details></li>;
        })}</ul>
      </section>
    </>}
    </>}
  </Shell>;
}

// "Explained" tab: what went wrong this week in plain words, what to do about
// it, then every scorecard metric as Amazon defines it, with the driver's own
// value next to the nine metrics that make up their score.
function ExplainedView({ scorecard, t, lang, when }) {
  const x = explainedFor(lang);
  // Advice comes from the same language as the rest of the tab.
  const advice = EXPLAINED_LANGUAGES.includes(lang) ? t : DICTIONARIES.en;
  const byKey = Object.fromEntries(scorecard.metrics.map((m) => [m.key, m]));
  const losses = scorecard.metrics.filter((m) => m.lost > 0).sort((a, b) => b.lost - a.lost);
  const good = CARD_KEYS.map((k) => byKey[k]).filter((m) => m?.status === "good");
  const label = (key) => cardDefinition(x, key)?.name || advice.metrics[key]?.[0] || key;
  return <>
    {x.englishOnly && <p className="dl-trend-note">{x.englishOnly}</p>}
    <section className="dl-card dl-explain">
      <h2>{x.focusTitle}</h2>
      <p className="dl-trend-note">{when}</p>
      {losses.length ? <>
        <p className="dl-summary">{x.focusIntro}</p>
        <ol className="dl-explain-list">{losses.map((m) => {
          const def = cardDefinition(x, m.key);
          return <li key={m.key} className={"is-" + m.status}>
            <div className="dl-explain-top"><b>{label(m.key)}</b><em>{x.lost(m.lost)}</em></div>
            <p className="dl-x-values"><span>{x.yourValue}: <b dir="ltr">{m.value}</b></span>{def?.target && <span>{x.target}: <b dir="ltr">{def.target}</b></span>}</p>
            {def && <p><b>{x.whatItIs}</b> {def.text}</p>}
            <p className="dl-next">{x.whatToDo} {advice.metrics[m.key]?.[2]}</p>
            {m.next && <p className="dl-x-goal"><b>{x.nextGoal}</b> <span dir="ltr">{m.next.target}{m.next.gain > 0 ? ` (+${m.next.gain} ${t.pts})` : ""}</span></p>}
          </li>;
        })}</ol>
      </> : <p className="dl-summary">{x.allGood}</p>}
      {losses.length > 0 && good.length > 0 && <p className="dl-ok"><b>{x.doingWell}.</b> {x.doingWellIntro} {good.map((m) => label(m.key)).join(", ")}.</p>}
    </section>

    <section className="dl-card">
      <h2>{x.allMetrics}</h2>
      <p className="dl-trend-note">{x.intro}</p>
      {/* Only the nine metrics of the driver's own score; company-level
          metrics (VSA, CAS, capacity…) do not concern the driver. */}
      <p className="dl-trend-note">{x.tapToOpen}</p>
      {x.groups.map((group) => ({ ...group, metrics: group.metrics.filter((def) => def.onCard) })).filter((group) => group.metrics.length).map((group) => <div key={group.title} className="dl-x-group">
        <h3>{group.title}</h3>
        <ul className="dl-x-list">{group.metrics.map((def) => {
          const mine = byKey[def.key];
          const status = mine?.status || "missing";
          return <li key={def.key} className={"is-" + status}><details>
            <summary>
              <div className="dl-x-head"><b>{def.name}</b><strong dir="ltr">{mine?.value ?? "—"}</strong></div>
              <small className="dl-x-status">{x.statusText[status]}{mine?.maxPoints ? ` · ${mine.points}/${mine.maxPoints} ${t.pts}` : ""} <span className="dl-more" aria-hidden="true">ⓘ</span></small>
            </summary>
            <div className="dl-x-body">
              {def.target && <p className="dl-x-values"><span>{x.target}: <b dir="ltr">{def.target}</b></span></p>}
              <p>{def.text}</p>
              {status === "missing" && <p className="dl-x-goal">{def.key === "fico" ? x.noFico : x.noData}</p>}
              <p className="dl-next">{x.whatToDo} {advice.metrics[def.key]?.[2]}</p>
            </div>
          </details></li>;
        })}</ul>
      </div>)}
    </section>
  </>;
}

const TIER_BANDS = [[0, 50, "poor", "Poor"], [50, 70, "fair", "Fair"], [70, 85, "great", "Great"], [85, 100, "top", "Fantastic"]];

function ScoreChart({ weeks, lang, weekTitle }) {
  const W = 340, H = 200, L = 8, R = 62, T = 22, B = 30;
  const { points, y } = linePoints(weeks.map((w) => w.score), { width: W, height: H, left: L + 10, right: R + 10, top: T, bottom: B, min: 0, max: 100 });
  const labelAll = weeks.length <= 8;
  return <svg className="dl-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={weeks.map((w) => `${weekTitle(w.label)}: ${w.score ?? "—"}`).join(", ")}>
    {TIER_BANDS.map(([lo, hi, cls, label]) => <g key={cls}>
      <rect className={"dl-band band-" + cls} x={L} y={y(hi)} width={W - L - R} height={y(lo) - y(hi)} />
      <text className="dl-band-label" x={W - R + 6} y={(y(lo) + y(hi)) / 2 + 4}>{label}</text>
    </g>)}
    <path className="dl-line" d={pathFor(points)} />
    {points.map((p, i) => p.y == null ? null : <a key={weeks[i].key} href={"?w=" + encodeURIComponent(weeks[i].key) + (lang !== "en" ? "&lang=" + lang : "")}>
      <title>{`${weekTitle(weeks[i].label)} · ${weekRange(weeks[i].periodStart, weeks[i].periodEnd, lang)}: ${p.v}`}</title>
      <circle className={"dl-dot tier-" + (TIER_CLASS[weeks[i].tier] || "none")} cx={p.x} cy={p.y} r="5" />
      <circle cx={p.x} cy={p.y} r="16" fill="transparent" />
      {(labelAll || i === points.length - 1) && <text className="dl-point-label" x={p.x} y={p.y - 10} textAnchor="middle">{Math.round(p.v)}</text>}
    </a>)}
    {points.map((p, i) => (labelAll || i % 2 === (points.length - 1) % 2) && <text key={"x" + i} className="dl-axis-label" x={p.x} y={H - 10} textAnchor="middle">{"W" + (weekNumber(weeks[i].label) ?? weeks[i].label)}</text>)}
  </svg>;
}

function MetricChart({ metric, weeks }) {
  const W = 300, H = 74;
  const values = metric.cells.map((c) => c.n);
  const target = METRIC_TARGETS[metric.key];
  const { points, targetY } = linePoints(values, { width: W, height: H, left: 30, right: 30, top: 18, bottom: 8, target });
  const last = [...points].reverse().find((p) => p.y != null);
  return <svg className="dl-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={metric.cells.map((c, i) => `W${weekNumber(weeks[i].label) ?? ""}: ${c.value}`).join(", ")}>
    {targetY != null && <line className="dl-target" x1="0" x2={W} y1={targetY} y2={targetY} />}
    <path className="dl-line thin" d={pathFor(points)} />
    {points.map((p, i) => p.y == null ? null : <g key={i}>
      <title>{`W${weekNumber(weeks[i].label) ?? ""}: ${metric.cells[i].value}`}</title>
      <circle className={"dl-dot is-" + metric.cells[i].status} cx={p.x} cy={p.y} r="4.5" />
      {(points.length <= 6 || p === last) && <text className="dl-point-label small" x={p.x} y={Math.max(11, p.y - 8)} textAnchor="middle">{metric.cells[i].value}</text>}
    </g>)}
  </svg>;
}

function TrendView({ table, t, name, lang }) {
  const weeks = table.weeks;
  const weekTitle = (label) => { const n = weekNumber(label); return n ? t.weekNo(n) : label; };
  const first = weeks[0], last = weeks.at(-1);
  return <>
    <section className="dl-card">
      <h2>{t.scoreByWeek}</h2>
      <p className="dl-trend-note">{weekTitle(first.label)} → {weekTitle(last.label)} · {weekRange(first.periodStart, last.periodEnd, lang)}</p>
      <ScoreChart weeks={weeks} lang={lang} weekTitle={weekTitle} />
      <p className="dl-trend-note">{t.tapWeek}</p>
    </section>
    <section className="dl-card">
      <h2>{t.metricByWeek}</h2>
      <p className="dl-trend-note">{t.targetLine}</p>
      <div className="dl-trend-metrics">{table.metrics.map((m) => {
        const measured = m.cells.filter((c) => c.points != null);
        const full = measured.filter((c) => c.status === "good").length;
        const known = m.cells.filter((c) => c.n != null);
        const now = known.at(-1), before = known.at(-2);
        const better = now && before && now.n !== before.n ? (LOWER_IS_BETTER.has(m.key) ? now.n < before.n : now.n > before.n) : null;
        return <section key={m.key}>
          <div className="dl-trend-metric-head"><b>{name(m.key)}</b><small>{measured.length ? t.fullWeeks(full, measured.length) : t.noData}{better != null && <span className={better ? "dl-up" : "dl-down"}> {better ? "▲" : "▼"}</span>}</small></div>
          {known.length ? <MetricChart metric={m} weeks={weeks} /> : null}
        </section>;
      })}</div>
    </section>
  </>;
}
