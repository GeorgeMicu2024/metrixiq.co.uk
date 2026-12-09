"use client";

import { useEffect, useMemo, useState } from "react";
import DriverScorecardsV22 from "./DriverScorecardsV22";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { fetchDriverScorecardData, fetchSiteCards } from "../../lib/data/scorecardData";
import { displayDriverName, isUsablePersonName, nameSignature, normalizeName } from "../../lib/identity";
import { TARGETS, targetLabel } from "../../lib/config/performance";
import {
  driverShape,
  num,
  pct,
  plain,
  weekSort,
} from "../../lib/scorecards/metrics";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  useLoad,
} from "./ScorecardPrimitives";


const SITE_TIER = {
  "fantastic-plus": {short:"F+", label:"Fantastic Plus", color:"#1e40af", bg:"#bfdbfe", rank:5},
  fantastic: {short:"F", label:"Fantastic", color:"#1d4ed8", bg:"#dbeafe", rank:4},
  great: {short:"G", label:"Great", color:"#256a70", bg:"#e2f4f1", rank:3},
  fair: {short:"Fa", label:"Fair", color:"#a16207", bg:"#fff3d6", rank:2},
  poor: {short:"P", label:"Poor", color:"#b42318", bg:"#fee4e2", rank:1},
  neutral: {short:"—", label:"Not rated", color:"#64748b", bg:"#f1f5f9", rank:0}
};
function portfolioTier(standing) {
  const key=String(standing||"").trim().toLowerCase().replace(/\s+/g,"-");
  return SITE_TIER[key] || SITE_TIER.neutral;
}
function portfolioWeekDate(card) {
  const year=Number(card?.year),week=Number(card?.week || String(card?.week_label||"").replace(/^W/i,""));
  if(!Number.isInteger(year)||year<2000||year>2200||!Number.isInteger(week)||week<1||week>53) return null;
  const jan4=new Date(Date.UTC(year,0,4));
  const monday=jan4.getTime()-((jan4.getUTCDay()+6)%7)*86400000+(week-1)*604800000;
  return monday;
}
function portfolioWeekLabel(time) {
  const thursday=new Date(time+3*86400000),year=thursday.getUTCFullYear();
  const week=Math.ceil((Math.floor((thursday.getTime()-Date.UTC(year,0,1))/86400000)+1)/7);
  return "W"+String(week).padStart(2,"0");
}
const PORTFOLIO_KPIS = [
  ["mentor_score","FICO"],["speeding_event_rate","Speeding Event Rate"],
  ["mentor_adoption_rate","Mentor Adoption Rate"],["vsa","Vehicle Audit Compliance"],
  ["dcr","Delivery Completion Rate"],["pod","Photo-On-Delivery"],["cc","Contact Compliance"],
  ["dsc_dpmo","Delivery Success Conditions DPMO"],["lor","Lost on Road DPMO"],
  ["cdf_dpmo","Customer Delivery Feedback DPMO"],["ce_dpmo","Customer Escalation DPMO"],
  ["psb","Pickup Success Behaviours"],["capacity_reliability","Capacity Reliability"]
];
function SitePortfolioOverview({cards,sites,onOpen,onImport}) {
  const grouped=new Map(sites.map(site=>[site,new Map()]));
  for(const card of cards.slice().sort(weekSort)){
    const site=String(card.site||"").trim().toUpperCase(), date=portfolioWeekDate(card);
    if(!site||date==null) continue;
    if(!grouped.has(site)) grouped.set(site,new Map());
    if(!grouped.get(site).has(date)) grouped.get(site).set(date,card);
  }
  const latest=Math.max(...[...grouped.values()].flatMap(history=>[...history.keys()]));
  const weeks=Number.isFinite(latest)?Array.from({length:10},(_,i)=>latest-(9-i)*604800000):[];
  const summaries=[...grouped.entries()].map(([site,history])=>{
    const date=Math.max(...history.keys()),card=history.get(date);
    const previous=history.get(date-604800000);
    const score=num(card?.overall_score),prior=num(previous?.overall_score);
    const delta=score==null||prior==null?null:score-prior;
    const candidates=PORTFOLIO_KPIS.map(([key,label])=>({label,tier:portfolioTier(card?.metrics?.[key]?.standing)})).filter(item=>item.tier.rank>0).sort((a,b)=>a.tier.rank-b.tier.rank);
    return {site,history,date,card,score,delta,tier:portfolioTier(card?.standing),worst:candidates[0],tied:candidates.filter(item=>item.tier.rank===candidates[0]?.tier.rank).map(item=>item.label)};
  }).sort((a,b)=>(b.score??-Infinity)-(a.score??-Infinity)||a.site.localeCompare(b.site));
  const updated=summaries.filter(item=>item.date===latest&&item.card).length;
  return <div className="siteportfolio">
    <header className="sitecmd-head"><div><span className="page-kicker">DSP WEEKLY SCORECARDS · ALL SITES</span><h1>All sites performance</h1><p>Latest official scorecard for every station · select a card to see full details.</p></div><div className="sitecmd-actions"><button type="button" className="btn primary" onClick={onImport}>Import scorecard</button></div></header>
    <div className="siteportfolio-summary"><strong>{summaries.length} sites</strong><span>{Number.isFinite(latest)?updated+" updated for "+portfolioWeekLabel(latest)+" / "+new Date(latest+3*86400000).getUTCFullYear():"No weekly reports yet"}</span><span className="siteportfolio-key">F+ Fantastic Plus · F Fantastic · G Great · Fa Fair · P Poor · — No data</span></div>
    <div className="siteportfolio-grid">
      {summaries.map(({site,history,date,card,score,delta,tier,worst,tied})=>{
        const stale=card&&date<latest;
        return <button key={site} type="button" className="siteportfolio-card" style={{"--tier-color":tier.color,"--tier-bg":tier.bg}} onClick={()=>card?onOpen(site,card.id):onImport?.()} aria-label={site+(card?" performance details":" import scorecard")}>
          <div className="siteportfolio-top"><strong>{site}</strong><span className={"siteportfolio-delta "+(delta==null?"neutral":delta<0?"negative":delta>0?"positive":"neutral")}>{delta==null?"—":(delta>0?"▲ +":delta<0?"▼ −":"")+" "+Math.abs(delta).toFixed(2)+" pts"}</span></div>
          <span className="siteportfolio-tier">{card?card.standing||"Not rated":"No scorecard"}</span>
          <div className="siteportfolio-period">{card?portfolioWeekLabel(date)+" / "+card.year:"Awaiting import"}{stale&&<span>Older report</span>}</div>
          <div className="siteportfolio-score"><span>Overall score</span><strong>{score==null?"—":score.toFixed(2)}</strong></div>
          <div className="siteportfolio-rank"><span>Site rank</span><strong>{num(card?.site_rank)>0?"#"+num(card.site_rank):"—"}</strong></div>
          <div className="siteportfolio-history"><span>LAST 10 WEEKS</span><div className="siteportfolio-weeks">{weeks.map(time=>{const entry=history.get(time),t=portfolioTier(entry?.standing);return <div key={time} title={portfolioWeekLabel(time)+" / "+new Date(time+3*86400000).getUTCFullYear()+": "+(entry?entry.standing||"Not rated":"No report")}><b style={{background:t.bg,color:t.color}}>{t.short}</b><small>{portfolioWeekLabel(time).slice(1)}</small></div>})}</div></div>
          <div className="siteportfolio-worst" title={tied.length>1?"Equal lowest-rated KPIs: "+tied.join(", "):undefined}><small>Lowest rated KPI</small><strong>{worst?worst.label:"Not available"}</strong>{worst&&<span style={{color:worst.tier.color}}>{worst.tier.label}</span>}</div>
          <span className="siteportfolio-open">{card?"View scorecard →":"Import scorecard →"}</span>
        </button>;
      })}
    </div>
    <style>{`
      .siteportfolio{display:grid;gap:16px;min-width:0}
      .siteportfolio-summary{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font-size:12px;color:#64748b;padding:12px 16px;border:1px solid #dbe5eb;background:#fff;border-radius:12px}
      .siteportfolio-summary strong{color:#142b40;font-size:14px}.siteportfolio-key{margin-left:auto}
      .siteportfolio-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:13px}
      .siteportfolio-card{display:flex;flex-direction:column;text-align:left;gap:10px;min-width:0;width:100%;border:1px solid #dbe5eb;border-top:4px solid var(--tier-color);border-radius:13px;background:linear-gradient(150deg,var(--tier-bg),#fff 33%);padding:14px;color:#142b40;font:inherit;cursor:pointer;box-shadow:0 4px 14px #1229400a;transition:box-shadow .15s,transform .15s}
      .siteportfolio-card:hover{box-shadow:0 9px 22px #12294018;transform:translateY(-2px)}.siteportfolio-card:focus-visible{outline:2px solid #0f766e;outline-offset:2px}
      .siteportfolio-top{display:flex;justify-content:space-between;gap:8px;align-items:center}.siteportfolio-top>strong{font-size:19px;font-weight:850;letter-spacing:-.025em}
      .siteportfolio-delta{font-size:11px;font-weight:800;white-space:nowrap;color:#64748b}.siteportfolio-delta.positive{color:#15803d}.siteportfolio-delta.negative{color:#c52222}
      .siteportfolio-tier{border-radius:7px;padding:6px 9px;font-size:12px;font-weight:800;background:var(--tier-bg);color:var(--tier-color);border:1px solid color-mix(in srgb,var(--tier-color) 20%,transparent)}
      .siteportfolio-period{display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:650;color:#64748b}.siteportfolio-period>span{background:#fff2cf;color:#92400e;padding:3px 6px;border-radius:5px;font-size:10px}
      .siteportfolio-score,.siteportfolio-rank{display:flex;align-items:baseline;justify-content:space-between;gap:8px;color:#64748b;font-size:12px}.siteportfolio-score strong{font-size:27px;font-weight:850;color:#142b40;letter-spacing:-.04em}.siteportfolio-rank strong{font-size:16px;color:#142b40}.siteportfolio-rank{padding-bottom:11px;border-bottom:1px solid #e2e8f0}
      .siteportfolio-history>span{font-size:10px;letter-spacing:.09em;font-weight:800;color:#64748b}.siteportfolio-weeks{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:3px;margin-top:7px;min-height:37px}.siteportfolio-weeks>div{display:grid;gap:4px;justify-items:center;min-width:0}.siteportfolio-weeks b{width:100%;text-align:center;font-size:9px;padding:5px 0;border-radius:5px}.siteportfolio-weeks small{font-size:9px;color:#64748b}
      .siteportfolio-worst{display:grid;gap:3px;min-height:75px;padding:9px;background:#fff5f4;border:1px solid #f3d4d0;border-radius:8px}.siteportfolio-worst small{font-size:10px;color:#92544f}.siteportfolio-worst strong{font-size:12px;color:#9f2d24;overflow-wrap:anywhere}.siteportfolio-worst>span{font-size:10px;font-weight:700}
      .siteportfolio-open{margin-top:auto;font-size:11px;color:#0f766e;font-weight:750}
      @media(max-width:600px){.siteportfolio-key{margin-left:0}.siteportfolio-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))}}
    `}</style>
  </div>;
}

export function SiteScorecardsView({ organizationId, onImport, siteFilter = "all", sites = [], siteScope = [], inactiveSites = [] }) {
  const load = useLoad(async () => {
    const supabase = getSupabaseBrowserClient();
    // Site-level reporting only uses official site_scorecards. Driver metrics
    // are a separate, much larger dataset and must not delay this screen.
    const cards = await fetchSiteCards(supabase, organizationId);
    return { cards };
  }, [organizationId]);

  const [detailSite, setDetailSite] = useState("");
  useEffect(()=>{setDetailSite("");setActiveSection("Overview");},[siteFilter,organizationId]);
  const allowedCards = useMemo(() => {
    const allCards=load.data?.cards||[];
    const inactive = new Set(inactiveSites);
    return allCards.filter(item=>{
      const code=String(item.site||"").trim().toUpperCase();
      return !inactive.has(code)&&(!siteScope.length||siteScope.includes(code));
    });
  },[load.data,siteScope,inactiveSites]);
  const effectiveDetailSite=inactiveSites.includes(detailSite)?"":detailSite;
  useEffect(()=>{if(detailSite&&!effectiveDetailSite)setDetailSite("");},[detailSite,effectiveDetailSite]);
  const cards = useMemo(() => {
    const selection=siteFilter==="all"?effectiveDetailSite:siteFilter;
    if(!selection) return allowedCards;
    return allowedCards.filter(item=>String(item.site||"").trim().toUpperCase()===selection);
  },[allowedCards,siteFilter,effectiveDetailSite]);
  const sortedCards = useMemo(() => cards.slice().sort(weekSort), [cards]);
  const [selectedId, setSelectedId] = useState("");
  const [activeSection, setActiveSection] = useState("Overview");

  useEffect(() => {
    if (sortedCards.length && !sortedCards.some((item) => item.id === selectedId)) {
      // Select the latest available week, not an arbitrary older site.
      setSelectedId(sortedCards[0].id);
    }
  }, [sortedCards, selectedId]);

  const card = sortedCards.find((item) => item.id === selectedId) || sortedCards[0];

  const standingClass = (standing) => {
    const value = String(standing || "").trim().toLowerCase();
    if (value.includes("fantastic plus")) return "fantastic-plus";
    if (value.includes("fantastic")) return "fantastic";
    if (value.includes("great")) return "great";
    if (value.includes("fair")) return "fair";
    if (value.includes("poor")) return "poor";
    if (value.includes("compliance")) return "fantastic";
    return "neutral";
  };

  const standingPercent = (standing, fallback = null) => {
    if (num(fallback) != null) return Math.max(0, Math.min(100, Number(fallback)));
    const cls = standingClass(standing);
    if (cls === "fantastic-plus") return 100;
    if (cls === "fantastic") return 90;
    if (cls === "great") return 74;
    if (cls === "fair") return 52;
    if (cls === "poor") return 28;
    return 0;
  };

  const ScoreSegments = ({ standing, score = null }) => {
    const percent = standingPercent(standing, score);
    return <div className="sitepro-segments" aria-label={`${standing || "Not rated"} score`}>
      {[0,1,2,3,4].map((segment) => {
        const start = segment * 20;
        const fill = Math.max(0, Math.min(20, percent - start)) / 20 * 100;
        return <span key={segment}><i style={{ width: `${fill}%` }} /></span>;
      })}
    </div>;
  };

  const rawItemValue = (item) => item && typeof item === "object" ? item.value : item;
  const rawItemStanding = (item) => item && typeof item === "object" ? item.standing : null;

  const displayValue = (item, format = "plain") => {
    const value = rawItemValue(item);
    if (value == null || value === "") return "—";
    if (format === "pct" && num(value) != null) return `${Number(value).toFixed(2)}%`;
    if (format === "score" && num(value) != null) return Number(value).toFixed(0);
    if (format === "dpmo" && num(value) != null) return Math.round(Number(value)).toLocaleString();
    return String(value);
  };

  const MetricLine = ({ label, item, format = "plain", accent = false }) => {
    const standing = rawItemStanding(item);
    const cls = standingClass(standing);
    return <div className={`sitepro-metric ${accent ? "accent" : ""}`}>
      <span>{label}</span>
      <div>
        <b className={cls}>{displayValue(item, format)}</b>
        {standing && <em className={cls}>{standing}</em>}
      </div>
    </div>;
  };

  const metrics = card?.metrics || {};
  const safetyMetrics = [
    ["Safe Driving Metric (FICO)", metrics.mentor_score, "score"],
    ["Speeding Event Rate", metrics.speeding_event_rate, "plain"],
    ["Mentor Adoption Rate", metrics.mentor_adoption_rate, "pct"],
    ["Vehicle Audit Compliance", metrics.vsa, "pct"],
  ];
  const qualityMetrics = [
    ["Delivery Completion Rate", metrics.dcr, "pct"],
    ["Photo-On-Delivery", metrics.pod, "pct"],
    ["Contact Compliance", metrics.cc, "pct"],
    ["Delivery Success Conditions DPMO", metrics.dsc_dpmo, "dpmo"],
    ["Lost on Road DPMO", metrics.lor, "dpmo"],
    ["Customer Delivery Feedback DPMO", metrics.cdf_dpmo, "dpmo"],
    ["Customer Escalation DPMO", metrics.ce_dpmo, "dpmo"],
    ["Pickup Success Behaviours", metrics.psb, "plain"],
  ];
  const visibleMetrics = activeSection === "Safety" ? safetyMetrics
    : activeSection === "Quality" ? qualityMetrics
    : [...safetyMetrics.slice(0, 2), ...qualityMetrics.slice(0, 4)];

  const sourceFocus = Array.isArray(card?.focus_areas)
    ? card.focus_areas.filter(Boolean)
    : [];

  const generatedFocus = useMemo(() => {
    if (sourceFocus.length) return sourceFocus;

    const candidates = [
      ["Delivery Success Conditions (DSC) DPMO", metrics.dsc_dpmo],
      ["Mentor Adoption Rate", metrics.mentor_adoption_rate],
      ["Speeding Event Rate (Per 100 Trips)", metrics.speeding_event_rate],
      ["Customer Delivery Feedback", metrics.cdf_dpmo],
      ["Contact Compliance", metrics.cc],
      ["Delivery Completion Rate (DCR)", metrics.dcr],
      ["Photo-On-Delivery", metrics.pod],
      ["Pickup Success Behaviours", metrics.psb],
    ];

    const priority = { poor: 0, fair: 1, great: 2, neutral: 3, fantastic: 4, "fantastic-plus": 5 };

    return candidates
      .filter(([, item]) => item)
      .map(([label, item]) => ({
        label,
        rank: priority[standingClass(rawItemStanding(item))] ?? 3,
      }))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 3)
      .map((item) => item.label);
  }, [card]);

  if (load.loading) return <LoadingPanel text="Loading weekly scorecards…" />;
  if (load.error) return <ErrorPanel error={load.error} />;

  if (siteFilter === "all" && !effectiveDetailSite && (allowedCards.length || sites.some(site=>!inactiveSites.includes(site)&&(!siteScope.length||siteScope.includes(site))))) {
    return <SitePortfolioOverview cards={allowedCards} sites={sites.filter(site=>!inactiveSites.includes(site)&&(!siteScope.length||siteScope.includes(site)))} onImport={onImport} onOpen={(site,id)=>{setDetailSite(site);setSelectedId(id);setActiveSection("Overview");}} />;
  }

  if (!cards.length) {
    return <>
      <div className="page-heading">
        <div>
          <span className="page-kicker">SCORECARDS</span>
          <h1>Site scorecards</h1>
          <p>Weekly operational scorecards and source metrics.</p>
        </div>
      </div>
      <EmptyPanel
        title="No site scorecard stored yet"
        text="Import a DSP Scorecard PDF and MetrixIQ will build the weekly report automatically."
        action="Import scorecard"
        onAction={onImport}
      />
    </>;
  }

  const sameSiteCards = sortedCards.filter((item) => String(item.site || "").toUpperCase() === String(card.site || "").toUpperCase());
  const previousCardIndex = sameSiteCards.findIndex((item) => item.id === card.id);
  const previousCard = previousCardIndex >= 0 ? sameSiteCards[previousCardIndex + 1] : null;
  const scoreDelta =
    num(card.overall_score) != null && num(previousCard?.overall_score) != null
      ? Number(card.overall_score) - Number(previousCard.overall_score)
      : null;

  const rankNumber = num(card.site_rank);
  const priorRank = num(previousCard?.site_rank);
  const rankImprovement = rankNumber != null && priorRank != null
    ? priorRank - rankNumber
    : num(card.rank_delta);
  const rankChangeLabel = rankImprovement == null ? "No previous rank available"
    : rankImprovement === 0 ? "— Same position as last week"
    : rankImprovement > 0 ? "↑ " + rankImprovement + " place" + (rankImprovement === 1 ? "" : "s") + " better vs last week"
    : "↓ " + Math.abs(rankImprovement) + " place" + (rankImprovement === -1 ? "" : "s") + " lower vs last week";
  const medalClass = rankNumber === 1 ? "gold" : rankNumber === 2 ? "silver" : rankNumber === 3 ? "bronze" : "standard";
  const trendCards = sameSiteCards.slice(0, 8).reverse();
  const latestMetrics = [
    ["Overall", card.overall_score, ""],
    ["DCR", rawItemValue(metrics.dcr), "%"],
    ["POD", rawItemValue(metrics.pod), "%"],
    ["eMentor", rawItemValue(metrics.mentor_score), ""],
    ["CC", rawItemValue(metrics.cc), "%"],
  ];
  const trendDelta = (value, previous) => {
    const a = num(value), b = num(previous);
    if (a == null || b == null) return "No prior data";
    const d = a - b;
    return `${d >= 0 ? "↑" : "↓"} ${Math.abs(d).toFixed(2)} WoW`;
  };

  return <div className="sitecmd-root">
    <header className="sitecmd-head">
      <div>
        <span className="page-kicker">DSP WEEKLY SCORECARD · COMMAND VIEW</span>
        <h1>{card.site || "Site"} performance</h1>
        <p>Weekly site scorecard, operational signals and trend evidence in one management view.</p>
      </div>
      <div className="sitecmd-actions">
        {siteFilter==="all"&&detailSite&&<button type="button" className="btn ghost" onClick={()=>setDetailSite("")}>← All sites</button>}
        <select aria-label="Select scorecard period" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
          {sortedCards.map((item) => <option key={item.id} value={item.id}>{item.site} · {item.year} · {item.week_label}</option>)}
        </select>
        <button className="btn ghost" onClick={() => window.print()}>Export</button>
        <button className="btn primary" onClick={onImport}>Import scorecard</button>
      </div>
    </header>

    <nav className="sitecmd-tabs" aria-label="Scorecard sections">
      {["Overview", "Safety", "Quality", "Trends"].map((section) => <button key={section} type="button" className={activeSection === section ? "active" : ""} aria-current={activeSection === section ? "page" : undefined} onClick={() => setActiveSection(section)}>{section}</button>)}
    </nav>

    <section className="sitecmd-spotlight" aria-label="Amazon DSP weekly scorecard">
      <div className="sitecmd-spotlight-main">
        <span className="sitecmd-spotlight-eyebrow"><i /> OFFICIAL AMAZON DSP SCORECARD · WEEK {card.week || String(card.week_label || "").replace(/\D/g, "")} / {card.year}</span>
        <div className="sitecmd-spotlight-score">
          <div><small>Overall performance</small><strong>{num(card.overall_score) == null ? "—" : Number(card.overall_score).toFixed(2)}</strong></div>
          <span className={"sitecmd-tier-pill " + standingClass(card.standing)}>{card.standing || "Not rated"}</span>
        </div>
        <p>{card.site} · Week {card.week || String(card.week_label || "").replace(/\D/g, "")} · Official Amazon standing</p>
      </div>
      <div className="sitecmd-spotlight-stats">
        <div className="sitecmd-podium">
          <span>SITE RANK</span>
          <div className="sitecmd-podium-value">{rankNumber != null && rankNumber <= 3 && <span className={"sitecmd-trophy " + medalClass} role="img" aria-label={medalClass + " trophy"}>🏆</span>}<strong>{rankNumber == null ? "Not reported" : "#" + rankNumber}</strong></div>
          <small className={rankImprovement == null ? "neutral" : rankImprovement >= 0 ? "positive" : "negative"}>{rankChangeLabel}</small>
        </div>
        <div className="sitecmd-score-change">
          <span>SCORE VS LAST WEEK</span>
          <strong className={scoreDelta == null ? "" : scoreDelta >= 0 ? "positive" : "negative"}>{scoreDelta == null ? "No prior score" : (scoreDelta >= 0 ? "+" : "") + scoreDelta.toFixed(2) + " pts"}</strong>
        </div>
      </div>
    </section>

    {activeSection === "Overview" && <section className="sitecmd-kpis sitepro-health-grid">
      <article><span>Safety</span><strong className={standingClass(card.safety_standing)}>{card.safety_standing || "—"}</strong><small>FICO · Speeding · Compliance</small></article>
      <article><span>Delivery quality</span><strong className={standingClass(card.delivery_quality_standing)}>{card.delivery_quality_standing || "—"}</strong><small>DCR · POD · CC · Customer</small></article>
      <article><span>Capacity</span><strong className={standingClass(card.capacity_standing)}>{card.capacity_standing || "—"}</strong><small>Weekly reliability</small></article>
    </section>}

    {activeSection !== "Trends" && <section className={activeSection === "Overview" ? "sitecmd-grid" : "sitecmd-grid sitecmd-grid-single"}>
      <article className="panel sitecmd-metrics">
        <div className="sitecmd-title"><div><span>{activeSection === "Overview" ? "PERFORMANCE AT A GLANCE" : activeSection.toUpperCase() + " METRICS"}</span><h2>{activeSection === "Overview" ? "Performance signals" : activeSection + " breakdown"}</h2></div><b>{card.site}</b></div>
        <div className="sitecmd-metric-grid">
          {visibleMetrics.map(([label, item, format]) => <MetricLine key={label} label={label} item={item} format={format} />)}
        </div>
      </article>

      {activeSection === "Overview" && <article className="panel sitecmd-focus">
        <div className="sitecmd-title"><div><span>RECOMMENDED FOCUS AREAS</span><h2>Priority focus</h2></div></div>
        <ol>{generatedFocus.length ? generatedFocus.map((focus,index)=><li key={index}><b>{String(index+1).padStart(2,"0")}</b><span>{focus}</span></li>) : <li><span>No immediate focus areas supplied.</span></li>}</ol>
      </article>}
    </section>}

    {activeSection === "Trends" && <section className="panel sitecmd-trends">
      <div className="sitecmd-title"><div><span>SITE TREND</span><h2>{card.site} · weekly performance</h2></div><small>{trendCards.length} stored periods</small></div>
      <div className="sitecmd-trend-kpis">
        {latestMetrics.map(([label,value,suffix]) => {
          const previousValue = label === "Overall" ? previousCard?.overall_score : label === "DCR" ? rawItemValue(previousCard?.metrics?.dcr) : label === "POD" ? rawItemValue(previousCard?.metrics?.pod) : label === "eMentor" ? rawItemValue(previousCard?.metrics?.mentor_score) : rawItemValue(previousCard?.metrics?.cc);
          return <article key={label}><span>{label}</span><strong>{num(value)==null ? "—" : `${Number(value).toFixed(label==="eMentor"?0:2)}${suffix}`}</strong><small>{trendDelta(value,previousValue)}</small></article>
        })}
      </div>
      <div className="sitecmd-bars">{trendCards.map((item)=>{const v=Math.max(5,Math.min(100,Number(item.overall_score)||0));return <div key={item.id}><span style={{height:`${v}%`}} title={item.week_label + ": " + Number(item.overall_score).toFixed(2)} /><small>{item.week_label}</small></div>})}</div>
    </section>}
  </div>;}





function LegacyDriverScorecardsView({ organizationId, onOpenDriver, onImport, siteFilter = "all" }) {
  const load = useLoad(async () => {
    const supabase = getSupabaseBrowserClient();
    return fetchDriverScorecardData(supabase, organizationId);
  }, [organizationId]);

  const rows = load.data?.rows || [];
  const cards = load.data?.cards || [];

  const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, Number(value)));
  const linearScore = (value, points) => {
    const v = num(value);
    if (v == null) return null;
    const sorted = [...points].sort((a, b) => a[0] - b[0]);
    if (v <= sorted[0][0]) return sorted[0][1];
    if (v >= sorted.at(-1)[0]) return sorted.at(-1)[1];

    for (let i = 0; i < sorted.length - 1; i++) {
      const [x1, y1] = sorted[i];
      const [x2, y2] = sorted[i + 1];
      if (v >= x1 && v <= x2) {
        const ratio = (v - x1) / Math.max(0.000001, x2 - x1);
        return y1 + (y2 - y1) * ratio;
      }
    }

    return null;
  };

  const calculatedDriverScore = (row) => {
    const sourceScore = num(row.scorecard_score ?? row.raw_data?.scorecard_score);
    if (sourceScore != null) return { value: clamp(sourceScore), origin: "source" };

    const mentor = num(row.mentor_score ?? row.ementor ?? row.fico);
    const values = [
      {
        key: "concessions",
        value: num(row.concessions),
        weight: 15,
        score: (v) => clamp(100 - Number(v) * 12),
      },
      {
        key: "fico",
        value: mentor,
        weight: 10,
        score: (v) => linearScore(v, [[700,0],[750,30],[780,55],[800,75],[815,90],[850,100]]),
      },
      {
        key: "dcr",
        value: num(row.dcr),
        weight: 13,
        score: (v) => linearScore(v, [[97,20],[98,40],[98.5,60],[99,80],[99.2,90],[99.5,95],[100,100]]),
      },
      {
        key: "dsc",
        value: num(row.dsc_dpmo),
        weight: 13,
        score: (v) => linearScore(v, [[0,100],[500,90],[1000,75],[2000,55],[4000,30],[6000,15],[8000,5],[10000,0]]),
      },
      {
        key: "lor",
        value: num(row.lor),
        weight: 8,
        score: (v) => linearScore(v, [[0,100],[500,50],[1500,20],[3000,0]]),
      },
      {
        key: "pod",
        value: num(row.pod),
        weight: 12,
        score: (v) => linearScore(v, [[95,20],[98,45],[99,70],[99.6,90],[99.8,95],[100,100]]),
      },
      {
        key: "cc",
        value: num(row.cc),
        weight: 10,
        score: (v) => linearScore(v, [[80,0],[90,15],[95,35],[98,65],[99,85],[99.5,95],[100,100]]),
      },
      {
        key: "ce",
        value: num(row.ce_dpmo),
        weight: 5,
        score: (v) => Number(v) === 0 ? 100 : Number(v) <= 1 ? 50 : 0,
      },
      {
        key: "cdf",
        value: num(row.cdf_dpmo),
        weight: 10,
        score: (v) => linearScore(v, [[0,100],[2000,90],[4000,70],[6000,50],[8000,35],[12000,15],[18000,5],[25000,0]]),
      },
      {
        key: "psb",
        value: num(row.psb),
        weight: 4,
        score: (v) => linearScore(v, [[0,100],[5,80],[10,65],[50,0],[100,0]]),
      },
    ];

    const available = values
      .filter((item) => item.value != null)
      .map((item) => ({ ...item, component: item.score(item.value) }))
      .filter((item) => item.component != null);

    if (available.length < 4) return { value: null, origin: "insufficient" };

    const weightTotal = available.reduce((sum, item) => sum + item.weight, 0);
    const weighted = available.reduce((sum, item) => sum + item.component * item.weight, 0) / Math.max(1, weightTotal);
    const missingPenalty = Math.max(0, values.length - available.length) * 1.25;

    return {
      value: clamp(weighted - missingPenalty),
      origin: "calculated",
      coverage: available.length,
    };
  };

  const sourceTier = (score, sourceTierValue = "") => {
    const value = num(score);
    if (value != null) {
      if (value < 50) return { label: "Poor", cls: "poor" };
      if (value < 70) return { label: "Fair", cls: "fair" };
      if (value < 85) return { label: "Great", cls: "great" };
      if (value < 93) return { label: "Fantastic", cls: "fantastic" };
      return { label: "Fantastic Plus", cls: "fantastic-plus" };
    }

    const source = String(sourceTierValue || "").trim().toLowerCase();
    if (source.includes("fantastic plus")) return { label: "Fantastic Plus", cls: "fantastic-plus" };
    if (source === "fantastic") return { label: "Fantastic", cls: "fantastic" };
    if (source === "great") return { label: "Great", cls: "great" };
    if (source === "fair") return { label: "Fair", cls: "fair" };
    if (source === "poor") return { label: "Poor", cls: "poor" };
    return { label: "Unrated", cls: "unrated" };
  };

  const yearForRow = (row) => {
    const raw = String(row.period_end || row.period_start || "");
    const match = raw.match(/^(20\d{2})/);
    return match ? Number(match[1]) : null;
  };

  const siteForRow = (row) => {
    const value = String(row?.site || row?.drivers?.site || "").trim().toUpperCase();
    return value || "UNASSIGNED";
  };

  const periodKeyForRow = (row) =>
    `${yearForRow(row) || "unknown"}-${row.week_label || "Unknown"}-${siteForRow(row)}`;

  const periodMap = useMemo(() => {
    const map = new Map();

    for (const row of rows) {
      if (!row.week_label) continue;
      const key = periodKeyForRow(row);
      const current = map.get(key) || {
        key,
        year: yearForRow(row),
        weekLabel: row.week_label,
        periodEnd: row.period_end || "",
        rows: [],
      };
      current.rows.push(row);
      if (row.period_end && (!current.periodEnd || row.period_end > current.periodEnd)) current.periodEnd = row.period_end;
      map.set(key, current);
    }

    for (const card of cards) {
      const weekLabel = card.week_label || `W${String(card.week || "").padStart(2, "0")}`;
      const cardSite = String(card.site || "").trim().toUpperCase() || "UNASSIGNED";
      if (siteFilter !== "all" && cardSite !== siteFilter) continue;
      const key = `${card.year || "unknown"}-${weekLabel}-${cardSite}`;
      const current = map.get(key) || {
        key,
        year: card.year || null,
        weekLabel,
        site: cardSite,
        periodEnd: "",
        rows: [],
      };
      current.card = card;
      map.set(key, current);
    }

    return [...map.values()].sort((a, b) => {
      const ay = Number(a.year || 0);
      const by = Number(b.year || 0);
      if (ay !== by) return by - ay;
      const weekDelta = (Number(String(b.weekLabel || "").replace(/\D/g, "")) || 0) -
        (Number(String(a.weekLabel || "").replace(/\D/g, "")) || 0);
      if (weekDelta !== 0) return weekDelta;
      return String(a.site || "").localeCompare(String(b.site || ""));
    });
  }, [rows, cards, siteFilter]);

  const [periodKey, setPeriodKey] = useState("");
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");

  useEffect(() => {
    if (periodMap.length && !periodMap.some((period) => period.key === periodKey)) {
      setPeriodKey(periodMap[0].key);
    }
  }, [periodMap, periodKey]);

  const period = periodMap.find((item) => item.key === periodKey) || periodMap[0] || null;
  const card = period?.card || cards.find((item) =>
    item.week_label === period?.weekLabel &&
    (!period?.year || Number(item.year) === Number(period.year)) &&
    (String(item.site || "").trim().toUpperCase() || "UNASSIGNED") === period?.site
  ) || null;

  const enrichedRows = useMemo(() => {
    if (!period) return [];

    return period.rows.map((row) => {
      const score = calculatedDriverScore(row);
      const tier = sourceTier(score.value, row.tier ?? row.raw_data?.tier ?? row.raw_data?.scorecard_tier);
      return {
        ...row,
        displayScore: score.value,
        scoreOrigin: score.origin,
        scoreCoverage: score.coverage || 0,
        sourceRank: tier,
      };
    });
  }, [period]);

  const periodRows = useMemo(() => {
    const q = query.toLowerCase().trim();

    return enrichedRows
      .filter((row) => {
        const text = `${row.drivers?.full_name || ""} ${row.drivers?.trid || ""} ${row.site || row.drivers?.site || ""}`.toLowerCase();
        return !q || text.includes(q);
      })
      .filter((row) => groupFilter === "all" || row.sourceRank.cls === groupFilter)
      .sort((a, b) => {
        const as = a.displayScore ?? -1;
        const bs = b.displayScore ?? -1;
        if (as !== bs) return bs - as;
        return displayDriverName(a.drivers).localeCompare(displayDriverName(b.drivers));
      });
  }, [enrichedRows, query, groupFilter]);

  const groupOrder = [
    { label: "Fantastic Plus", cls: "fantastic-plus", min: "93+" },
    { label: "Fantastic", cls: "fantastic", min: "85–92.99" },
    { label: "Great", cls: "great", min: "70–84.99" },
    { label: "Fair", cls: "fair", min: "50–69.99" },
    { label: "Poor", cls: "poor", min: "≤49.99" },
  ];

  const groupCounts = groupOrder.reduce((acc, group) => {
    acc[group.cls] = enrichedRows.filter((row) => row.sourceRank.cls === group.cls).length;
    return acc;
  }, {});

  const totalDrivers = enrichedRows.length;
  const delivered = enrichedRows.reduce((sum, row) => sum + (num(row.delivered) || 0), 0);
  const concessions = enrichedRows.reduce((sum, row) => sum + (num(row.concessions) || 0), 0);
  const calculatedScores = enrichedRows.map((row) => num(row.displayScore)).filter((value) => value != null);
  const averageDriverScore = calculatedScores.length ? calculatedScores.reduce((a, b) => a + b, 0) / calculatedScores.length : null;
  const calculatedCount = enrichedRows.filter((row) => row.scoreOrigin === "calculated").length;
  const sourceCount = enrichedRows.filter((row) => row.scoreOrigin === "source").length;

  const overallScore = num(card?.overall_score);
  const overallStanding = card?.standing || (averageDriverScore != null ? sourceTier(averageDriverScore).label : "Not rated");

  const fmtPercentFlexible = (value) => {
    const nValue = num(value);
    return nValue == null ? "—" : `${nValue.toFixed(2)}%`;
  };

  const metricTone = (key, value) => {
    const v = num(value);
    if (v == null) return "neutral";
    if (key === "concessions") return v === 0 ? "good" : v < 3 ? "warn" : "bad";
    if (key === "fico") return v >= TARGETS.mentor ? "good" : v >= 800 ? "warn" : "bad";
    if (key === "dcr") return v >= TARGETS.dcr ? "good" : v >= 98 ? "warn" : "bad";
    if (key === "pod") return v >= TARGETS.pod ? "good" : v >= 99 ? "warn" : "bad";
    if (key === "cc") return v >= TARGETS.cc ? "good" : v >= Math.max(0, TARGETS.cc - 3) ? "warn" : "bad";
    if (key === "dsc_dpmo") return v === 0 ? "good" : v < 1000 ? "warn" : "bad";
    if (key === "lor") return v === 0 ? "good" : "bad";
    if (key === "ce_dpmo") return v === 0 ? "good" : "bad";
    if (key === "cdf_dpmo") return v < 4000 ? "good" : v < 8000 ? "warn" : "bad";
    if (key === "psb") return v === 0 ? "good" : "bad";
    return "neutral";
  };

  const metricCell = (key, value, formatter = plain) =>
    <span className={`scorex-metric ${metricTone(key, value)}`}>{formatter(value)}</span>;

  if (load.loading) return <LoadingPanel text="Loading weekly scorecard archive…" />;
  if (load.error) return <ErrorPanel error={load.error} />;

  if (!periodMap.length) {
    return <>
      <div className="page-heading">
        <div>
          <span className="page-kicker">SCORECARDS</span>
          <h1>Weekly scorecards</h1>
          <p>Upload an Amazon DSP scorecard and MetrixIQ will build the weekly driver table automatically.</p>
        </div>
      </div>
      <EmptyPanel
        title="No scorecard history stored yet"
        text="Import a DSP Scorecard PDF. MetrixIQ will combine its Transporter IDs and quality metrics with other evidence already stored for the same week."
        action="Import scorecard"
        onAction={onImport}
      />
    </>;
  }

  return <div className="scorex-root">
    <div className="page-heading scorex-heading">
      <div>
        <span className="page-kicker">WEEKLY SCORECARD ARCHIVE</span>
        <h1>Driver scorecards</h1>
        <p>Amazon weekly summary enriched automatically with driver identity, Mentor/FICO and concessions from the same reporting week.</p>
      </div>

      <div className="scorex-actions">
        <select aria-label="Select scorecard period" value={periodKey} onChange={(event) => setPeriodKey(event.target.value)}>
          {periodMap.map((item) =>
            <option key={item.key} value={item.key}>
              {item.year || "—"} · {item.weekLabel} · {item.site || "UNASSIGNED"} · {item.card?.standing || "Scorecard"}
            </option>
          )}
        </select>
        <button className="btn primary" onClick={onImport}>Import scorecard</button>
      </div>
    </div>

    <section className="scorex-hero">
      <div>
        <span>{period?.year || ""} · {period?.weekLabel || "WEEK"} · {period?.site || "UNASSIGNED"}</span>
        <h2>{period?.weekLabel || "WEEK"} — {String(overallStanding).toUpperCase()}</h2>
        <p>{card ? "Amazon source scorecard" : "MetrixIQ consolidated evidence"} · {totalDrivers} driver records linked by Transporter ID</p>
      </div>
      <strong>{overallScore != null ? `${overallScore.toFixed(2)}%` : averageDriverScore != null ? averageDriverScore.toFixed(2) : "—"}</strong>
    </section>

    <section className="scorex-info">
      <div>
        <b>Automatic driver enrichment</b>
        <span>The Amazon PDF contains Transporter ID + delivery-quality metrics, but not a per-driver Name, FICO, Concessions, TOTAL SCORE or Rank. MetrixIQ joins those fields from the same-week records already stored for that TRID.</span>
      </div>
      <div className="scorex-origin">
        <span><i className="source"/>Source scores {sourceCount}</span>
        <span><i className="calculated"/>Calculated scores {calculatedCount}</span>
      </div>
    </section>

    <section className="scorex-summary">
      <article><span>Drivers</span><strong>{totalDrivers}</strong><small>Linked for {period?.weekLabel}</small></article>
      <article><span>Delivered</span><strong>{Math.round(delivered).toLocaleString()}</strong><small>Amazon scorecard total</small></article>
      <article><span>Concessions</span><strong>{Math.round(concessions)}</strong><small>Same-week merged evidence</small></article>
      <article><span>Avg TOTAL SCORE</span><strong>{averageDriverScore == null ? "—" : averageDriverScore.toFixed(1)}</strong><small>Source when available, otherwise MetrixIQ-calculated</small></article>
    </section>

    <section className="scorex-archive">
      <div className="scorex-section-head">
        <div><span>HISTORY</span><h2>Weekly scorecard evidence</h2></div>
        <small>{periodMap.length} stored period{periodMap.length === 1 ? "" : "s"}</small>
      </div>
      <div className="scorex-archive-grid">
        {periodMap.slice(0, 12).map((item) => {
          const itemRows = item.rows.map((row) => {
            const score = calculatedDriverScore(row);
            return score.value;
          }).filter((value) => value != null);
          const avg = itemRows.length ? itemRows.reduce((a, b) => a + b, 0) / itemRows.length : null;
          const standing = item.card?.standing || (avg != null ? sourceTier(avg).label : "Stored");
          const cls = sourceTier(avg, standing).cls;

          return <button
            type="button"
            key={item.key}
            className={`${item.key === periodKey ? "active" : ""} ${cls}`}
            onClick={() => setPeriodKey(item.key)}
          >
            <span>{item.year || "—"}</span>
            <b>{item.weekLabel}</b>
            <em>{item.site || "UNASSIGNED"} · {standing}</em>
            <strong>{num(item.card?.overall_score) != null ? `${Number(item.card.overall_score).toFixed(2)}%` : avg != null ? avg.toFixed(1) : "—"}</strong>
            <small>{item.rows.length} drivers</small>
          </button>;
        })}
      </div>
    </section>

    <section className="scorex-rank-strip">
      {groupOrder.map((group) =>
        <button
          type="button"
          key={group.cls}
          className={`${group.cls} ${groupFilter === group.cls ? "active" : ""}`}
          onClick={() => setGroupFilter((current) => current === group.cls ? "all" : group.cls)}
        >
          <span>{group.label}</span>
          <strong>{groupCounts[group.cls] || 0}</strong>
          <small>{group.min}</small>
        </button>
      )}
    </section>

    <section className="panel scorex-table-panel">
      <div className="scorex-table-tools">
        <div>
          <span>SCORECARD REGISTER</span>
          <h2>{period?.weekLabel} driver ranking</h2>
        </div>
        <div>
          <input
            aria-label="Search scorecards"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name or Transporter ID…"
          />
          {groupFilter !== "all" &&
            <button type="button" className="scorex-clear" onClick={() => setGroupFilter("all")}>
              Clear rank filter
            </button>
          }
        </div>
      </div>

      <div className="table-wrap scorex-table-wrap">
        <table className="data-table scorex-table">
          <thead>
            <tr>
              <th>Transporter ID</th>
              <th>RANK</th>
              <th>Name</th>
              <th>Concessions</th>
              <th>TOTAL SCORE</th>
              <th>FICO</th>
              <th>Delivered</th>
              <th>DCR</th>
              <th>DSC DPMO</th>
              <th>LoR DPMO</th>
              <th>POD</th>
              <th>CC</th>
              <th>CE</th>
              <th>CDF DPMO</th>
              <th>PSB</th>
              <th />
            </tr>
          </thead>

          <tbody>
            {groupOrder.map((group) => {
              const groupRows = periodRows.filter((row) => row.sourceRank.cls === group.cls);
              if (!groupRows.length) return null;

              return [
                <tr key={`${group.cls}-header`} className={`scorex-group-row ${group.cls}`}>
                  <td colSpan="16">
                    <div>
                      <b>{group.label}</b>
                      <span>{group.min} TOTAL SCORE</span>
                      <strong>{groupRows.length} driver{groupRows.length === 1 ? "" : "s"}</strong>
                    </div>
                  </td>
                </tr>,
                ...groupRows.map((row) => {
                  const driver = row.drivers || {};
                  const mentor = num(row.mentor_score ?? row.ementor ?? row.fico);
                  return <tr key={`${row.driver_id}-${period?.key}`} className={`scorex-driver-row ${row.sourceRank.cls}`}>
                    <td><b className="scorex-trid">{driver.trid || "—"}</b></td>
                    <td><span className={`scorex-rank ${row.sourceRank.cls}`}>{row.sourceRank.label}</span></td>
                    <td><b>{displayDriverName(driver)}</b></td>
                    <td>{metricCell("concessions", row.concessions)}</td>
                    <td>
                      <span className={`scorex-total ${row.sourceRank.cls}`}>{row.displayScore == null ? "—" : row.displayScore.toFixed(0)}</span>
                      {row.scoreOrigin === "calculated" && <small className="scorex-calculated">CALC</small>}
                    </td>
                    <td>{metricCell("fico", mentor)}</td>
                    <td><span className="scorex-delivered">{plain(row.delivered)}</span></td>
                    <td>{metricCell("dcr", row.dcr, fmtPercentFlexible)}</td>
                    <td>{metricCell("dsc_dpmo", row.dsc_dpmo)}</td>
                    <td>{metricCell("lor", row.lor)}</td>
                    <td>{metricCell("pod", row.pod, fmtPercentFlexible)}</td>
                    <td>{metricCell("cc", row.cc, fmtPercentFlexible)}</td>
                    <td>{metricCell("ce_dpmo", row.ce_dpmo)}</td>
                    <td>{metricCell("cdf_dpmo", row.cdf_dpmo)}</td>
                    <td>{metricCell("psb", row.psb)}</td>
                    <td><button className="profile-link" onClick={() => onOpenDriver?.(driverShape(row))}>Open →</button></td>
                  </tr>;
                })
              ];
            })}

            {!periodRows.length &&
              <tr>
                <td colSpan="16"><div className="ops-mini-empty">No drivers match this selection.</div></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    
  </div>;
}





export function DriverScorecardsView(props) {
  return <DriverScorecardsV22 {...props} />;
}
