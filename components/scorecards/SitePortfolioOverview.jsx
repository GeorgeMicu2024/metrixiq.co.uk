"use client";

import { num, weekSort } from "../../lib/scorecards/metrics";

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
export default function SitePortfolioOverview({cards,sites,onOpen,onImport}) {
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

