import Image from "next/image";
import { RESOURCE_ARTICLES } from "../lib/seo/resources";
import Link from "next/link";
import Brand from "./Brand";
import CookieSettingsButton from "./CookieSettingsButton";
import TrackedLink from "./TrackedLink";
import TrackedPhoneLink from "./TrackedPhoneLink";
import LandingPricing from "./LandingPricing";
import PricingOffers from "./offers/PricingOffers";
import LandingAuthModal, { LandingAuthTrigger } from "./LandingAuth";
import { PLAN_CATALOG, formatPlanPrice } from "../lib/config/plans";
import { CONTACT_PHONE_DISPLAY, CONTACT_PHONE_E164, PUBLIC_CONTACT_EMAIL, PUBLIC_LINKEDIN_URL } from "../lib/seo/site";
import { demoHref, publishedTestimonials, videoEmbedUrl, videoFileUrl } from "../lib/config/marketing";
import { HOME_FAQS } from "../lib/seo/homeFaqs";
import { FAMILY, companyLegalLine } from "../lib/config/company";

const benefits=["Scorecards","Compliance","Coaching","Multi-site"];
const carriers=[
  ["amazon","Amazon Logistics"],
  ["prime","Prime"],
  ["evri","Evri"],
  ["dpd","DPD"],
  ["dhl","DHL"],
  ["ups","UPS"],
  ["fedex","FedEx"],
  ["yodel","Yodel"],
];

const solutionLinks=[
  ["/driver-performance-scorecards","Driver Performance Scorecards","KPIs, trends and coaching context at driver level."],
  ["/fleet-compliance-monitoring","Fleet Compliance Monitoring","Operational exceptions and site trends in one view."],
  ["/delivery-operations-software","Delivery Operations Software","Recurring site workflows and management reporting."],
  ["/driver-coaching-software","Driver Coaching Software","Performance evidence into targeted follow-up."],
  ["/fleet-data-analytics","Fleet Data Analytics","Driver and site detail connected to fleet trends."],
  ["/fleet-performance-management","Fleet Performance Management","Move from KPI movement into management action."],
];


const flowSteps=[
  ["01","Import","Upload the weekly scorecard, CDF, POD, DCR and eMentor files as Excel, CSV or PDF.",<path key="i" d="M12 15V4m0 0-4 4m4-4 4 4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>],
  ["02","Match","Transporter IDs are linked to the right driver automatically, every week.",<path key="m" d="M8 7h11m0 0-3-3m3 3-3 3M16 17H5m0 0 3-3m-3 3 3 3"/>],
  ["03","Analyse","See every driver's scores, trends and who has dropped below target.",<path key="a" d="M4 20V10m6 10V4m6 16v-7m4 7H3"/>],
  ["04","Act","Coach drivers, send each one their scorecard on WhatsApp and track follow-up.",<path key="c" d="m5 12.5 4.5 4.5L19 7.5"/>],
];

const mobileKpis=[["611","Active drivers","blue"],["98.8%","DCR this week","green"],["54","Drivers to coach","red"]];

function CarrierLogo({kind,name}){
  if(kind==="amazon") return <span className="carrier-logo carrier-amazon" aria-label={name}><b>amazon</b><i>⌣</i><small>logistics</small></span>;
  if(kind==="prime") return <span className="carrier-logo carrier-prime" aria-label={name}><b>prime</b><i>⌣</i></span>;
  if(kind==="evri") return <span className="carrier-logo carrier-evri" aria-label={name}><strong>EVRi</strong><small>parcel delivery</small></span>;
  if(kind==="dpd") return <span className="carrier-logo carrier-dpd" aria-label={name}><i>◇</i><strong>dpd</strong></span>;
  if(kind==="dhl") return <span className="carrier-logo carrier-dhl" aria-label={name}><i/><strong>DHL</strong></span>;
  if(kind==="ups") return <span className="carrier-logo carrier-ups" aria-label={name}><i>ups</i></span>;
  if(kind==="fedex") return <span className="carrier-logo carrier-fedex" aria-label={name}><strong>Fed</strong><b>Ex</b></span>;
  return <span className="carrier-logo carrier-yodel" aria-label={name}><strong>YODEL</strong></span>;
}

function HeroDashboardPreview(){
  const metrics=[
    ["♟","Active Drivers","611","Current scope","blue"],
    ["▥","eMentor (Avg)","806","Below target","red"],
    ["◇","IADC","73.8%","Needs attention","green"],
    ["◆","DCR","98.8%","On target","gold"],
    ["◉","FICO (Avg)","806","Live score","cyan"],
  ];
  const priorities=[
    ["↗","Check eMentor drivers below 815","54 drivers below target","red"],
    ["△","Review IADC failures","46 drivers below 80% this week","amber"],
    ["◷","Monitor wave timings","Review today’s waves","blue"],
  ];
  const sites=[
    ["DDN1","83.38","Great","99.06%","867","39"],
    ["DEH1","71.90","Great","97.47%","261","0"],
  ];
  return <div className="mk-live-preview" role="img" aria-label="Preview of the MetrixIQ dashboard: weekly driver scores, coaching priorities and site performance">
    <aside>
      <div className="mk-live-brand"><span>W</span><b>MetrixIQ</b></div>
      <div className="mk-live-nav on">⌂ <span>Home</span></div>
      <div className="mk-live-nav">▦ <span>Command Center</span></div>
      <small>OPERATION</small>
      {["Daily Dispatch","IADC","POD","DCR","Customer Compliance","Driver Coaching","Incidents","Reports"].map((item)=><div className="mk-live-nav" key={item}>◇ <span>{item}</span></div>)}
    </aside>
    <section>
      <header className="mk-live-topbar">
        <div className="mk-live-site">▣ <b>All Sites</b>⌄</div>
        <div className="mk-live-top-actions"><span>▣ Week 42</span><i>✉</i><i>♧</i><b>Workspace Admin⌄</b></div>
      </header>
      <div className="mk-live-heading">
        <div><b className="mk-lh3">Good morning, Team</b><p>Here’s today’s overview for all sites</p></div>
        <span><small>LIVE DASHBOARD</small><b>All Sites</b></span>
      </div>
      <div className="mk-live-kpis">{metrics.map(([icon,label,value,detail,tone])=><article className={tone} key={label}><i>{icon}</i><div><small>{label}</small><strong>{value}</strong><em>{detail}</em></div></article>)}</div>
      <div className="mk-live-grid">
        <article className="mk-live-priorities">
          <b className="mk-lh4">Today’s Priorities <b>4</b></b>
          {priorities.map(([icon,title,detail,tone])=><div key={title}><i className={tone}>{icon}</i><span><b>{title}</b><small>{detail}</small></span><em>›</em></div>)}
        </article>
        <article className="mk-live-sites">
          <div className="mk-live-sites-head"><b className="mk-lh4">Site Performance</b><span>View Details</span></div>
          <div className="mk-live-table-head"><b>Site</b><b>Overall Score</b><b>DCR</b><b>DSC DPMO</b><b>LoR</b></div>
          {sites.map((row)=><div className="mk-live-table-row" key={row[0]}><b>{row[0]}</b><span>{row[1]} <i>{row[2]}</i></span><span className={row[3].startsWith("97")?"bad":""}>{row[3]}</span><span>{row[4]}</span><span>{row[5]}</span></div>)}
        </article>
      </div>
    </section>
  </div>
}


const customServices = [
  ["Custom Reports", "Bespoke daily, weekly and management reports built around your operational data.", "M6 3h9l4 4v14H6z M14 3v5h5 M9 16v-3m3 3v-5m3 5v-7"],
  ["Wave Plan Automation", "Turn dispatch and route reports into loading schedules, wave plans and shareable outputs.", "M3 6h18v14H3z M3 10h18 M8 3v5m8-5v5 M7 14h4m2 0h4m-10 3h4"],
  ["Custom Dashboards", "Bring your most important KPIs, site performance and trends into a tailored dashboard.", "M3 3h8v8H3z M13 3h8v5h-8z M3 13h8v8H3z M13 10h8v11h-8z"],
  ["Intelligent Rota Planning", "Plan shifts and staffing around route volumes, availability and your own operational rules.", "M4 5h16v15H4z M4 10h16 M8 3v4m8-4v4 M8 15l2 2 5-5"],
  ["Workflow Automation", "Reduce repetitive tasks by connecting your reports, checks and management workflows.", "M3 3h6v6H3z M15 15h6v6h-6z M6 9v9h9 M12 5h6v6 M15 8l3 3 3-3"],
  ["Excel & Data Processing", "Combine, clean and transform Excel, CSV and PDF reports into practical operational outputs.", "M5 3h14v18H5z M5 8h14 M5 13h14 M5 17h14 M11 8v13"]
];

function CustomSolutionsSection() {
  return <section id="custom-solutions" className="mk-custom-solutions" aria-labelledby="custom-solutions-heading">
    <div className="mk-custom-inner">
      <div className="mk-custom-intro">
        <span className="mk-custom-kicker">CUSTOM REPORTS &amp; AUTOMATION</span>
        <h2 id="custom-solutions-heading">Your operation. Your data. <em>Your solution.</em></h2>
        <p>Need something beyond standard reporting? We build bespoke reports, dashboards and automated workflows around the way your delivery operation works.</p>
      </div>
      <div className="mk-custom-grid">
        {customServices.map(([title,description,path])=><article key={title}>
          <div className="mk-custom-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg></div>
          <h3>{title}</h3><p>{description}</p>
        </article>)}
      </div>
      <div className="mk-custom-footer">
        <div><h3>Have a different requirement?</h3><p>Tell us what you need. We'll explore the best approach, scope and pricing for your business.</p></div>
        <div className="mk-custom-actions">
          <TrackedLink className="mk-custom-primary" href="/contact#custom-request" eventParams={{cta_label:"Request a custom solution",cta_location:"homepage_custom_solutions"}}>Request a Custom Solution <span aria-hidden="true">→</span></TrackedLink>
          <TrackedLink className="mk-custom-secondary" href={demoHref()} eventParams={{cta_label:"Discuss your requirements",cta_location:"homepage_custom_solutions"}}>Discuss your requirements</TrackedLink>
        </div>
      </div>
      <p className="mk-custom-note">Tailored to your data, workflows and business needs. Bespoke development is quoted separately.</p>
    </div>
  </section>;
}

const HOME_GUIDES = [
  "amazon-dsp-scorecard-explained",
  "reduce-cdf-dpmo-amazon-dsp",
  "reduce-dsc-dnr-concessions-amazon-dsp",
  "ementor-fico-score-coaching",
  "amazon-dsp-weekly-performance-routine",
  "import-amazon-reports-overview",
];

export default function Landing(){
 const plans=PLAN_CATALOG;
 const planPrice=(plan)=>formatPlanPrice(plan,"month");
 const demo=demoHref();
 const demoIsExternal=demo.startsWith("https://");
 const demoProps=demoIsExternal?{target:"_blank",rel:"noopener noreferrer"}:{};
 const testimonials=publishedTestimonials();
 const videoUrl=videoEmbedUrl();
 const videoFile=videoFileUrl();
 return <main className="marketing mk-home">
  <header className="mk-header"><Link prefetch={false} href="/"><Brand inverse/></Link><nav aria-label="Main"><a href="#features">Features</a><Link prefetch={false} href="/solutions">Solutions</Link><Link prefetch={false} href="/pricing">Pricing</Link><Link prefetch={false} href="/resources">Resources</Link><Link prefetch={false} href="/about">About</Link><TrackedLink href={demo} {...demoProps} eventParams={{ cta_label: "Book a demo", cta_location: "homepage_header" }}>Book a demo</TrackedLink></nav><div><LandingAuthTrigger mode="signin" fallbackHref="/login" ctaLocation="homepage_header">Sign in</LandingAuthTrigger><LandingAuthTrigger className="mk-get" mode="register" intent="trial" fallbackHref="/login?mode=register&start=trial" ctaLocation="homepage_header">Start 30-Day Free Trial <b>→</b></LandingAuthTrigger></div></header>

  <section className="mk-hero">
    <Image
      className="mk-hero-photo"
      src="https://assets.aboutamazon.com/49/85/bc84c02248f388b84841f22255f5/unp-amazon-41776-dst1-stoke-on-trent-34.JPG"
      alt=""
      aria-hidden="true"
      fill
      preload
      sizes="100vw"
    />
    <div className="mk-hero-bg"/>
    <div className="mk-hero-amazon-sign" aria-hidden="true"><b>amazon</b><i>⌣</i></div>
    <div className="mk-hero-copy">
      <span>SCORECARD SOFTWARE FOR UK DELIVERY SERVICE PARTNERS (DSPs)</span>
      <h1>Turn fleet data into <em>clear action.</em></h1>
      <p>Import your weekly DSP scorecard, CDF, POD and eMentor reports. See every driver&apos;s scores, who needs coaching and how each station is trending, without rebuilding spreadsheets every week.</p>
      <div className="mk-actions"><LandingAuthTrigger mode="register" intent="trial" fallbackHref="/login?mode=register&start=trial" ctaLocation="homepage_hero">Start 30-Day Free Trial <b>→</b></LandingAuthTrigger><TrackedLink href={demo} {...demoProps} eventParams={{ cta_label: "Book a demo", cta_location: "homepage_hero" }}>Book a 15-min demo</TrackedLink><a className="mk-how-link" href="#how-it-works">See how it works</a></div>
      <TrackedPhoneLink className="mk-hero-phone" phoneE164={CONTACT_PHONE_E164} location="homepage_hero"><small>Call us</small> <strong>{CONTACT_PHONE_DISPLAY}</strong></TrackedPhoneLink>
      <a className="mk-custom-hero-link" href="#custom-solutions">Don&apos;t see the feature you need? We can build it for you. <span aria-hidden="true">→</span></a>
      <div className="mk-benefits mk-trial-benefits">
        <span><i>✓</i><b>No card required</b></span>
        <span><i>✓</i><b>Every feature free for 30 days</b></span>
        <span><i>✓</i><b>Then stay on Free or pick a plan</b></span>
      </div>
    </div>
    <div className="mk-hero-product-preview"><HeroDashboardPreview/></div>
  </section>

  <section className="mk-network-strip" aria-label="Delivery network examples">
    <div><span>DELIVERY NETWORK WORKFLOWS</span><small>Examples only — no affiliation implied.</small></div>
    <div className="mk-network-logos" role="region" aria-label="Delivery network logos" tabIndex={0}>{carriers.map(([key,name])=><CarrierLogo kind={key} name={name} key={key}/>)}</div>
    <div className="mk-network-callout"><span>Works across<br/>all your delivery partners</span><i>▱▱</i></div>
  </section>

  {testimonials.length?<section className="mk-testimonials" aria-label="What customers say">
    <div className="mk-feature-intro compact"><span>CUSTOMERS</span><h2>What delivery teams say.</h2></div>
    <div className="mk-testimonials-grid">{testimonials.map((t)=><figure key={t.name+t.quote}><blockquote>“{t.quote}”</blockquote><figcaption><b>{t.name}</b>{[t.role,t.company].filter(Boolean).length?<small>{[t.role,t.company].filter(Boolean).join(", ")}</small>:null}</figcaption></figure>)}</div>
  </section>:null}

  <section id="how-it-works" className="mk-flow mk-flow-steps">
    <div className="mk-feature-intro compact"><span>HOW IT WORKS</span><h2>From report to action in four steps.</h2></div>
    <div className="mk-flow-grid">
      {flowSteps.map(([num,title,body,icon])=><article key={num}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg><b>{num}</b><h3>{title}</h3><p>{body}</p></article>)}
    </div>
    {videoFile?<div className="mk-video"><video src={videoFile} poster={videoFile.replace(/\.mp4$/,".jpg")} controls muted playsInline preload="none" aria-label="MetrixIQ product tour with sample data"/></div>:videoUrl?<div className="mk-video"><iframe src={videoUrl} title="MetrixIQ product tour" loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/></div>:null}
  </section>

  <section id="features" className="mk-product-showcase mk-product-compact">
    <div className="mk-product-copy">
      <span>WHY METRIXIQ</span>
      <h2>See the fleet. Find the exception. Take action.</h2>
      <p>One operational workspace for recurring reports, driver performance, compliance and coaching — without rebuilding spreadsheets every week.</p>
      <div className="mk-product-points mk-product-points-six">
        <span>✓ Smart Import</span>
        <span>✓ Driver Scorecards</span>
        <span>✓ Compliance</span>
        <span>✓ Coaching</span>
        <span>✓ Multi-site</span>
        <span>✓ Reporting</span>
      </div>
      <TrackedLink href="/solutions" eventParams={{ cta_label: "Explore solutions", cta_location: "homepage_product" }}>Explore the platform →</TrackedLink>
    </div>
    <div className="mk-dashboard-wrap mk-dashboard-wrap-live"><HeroDashboardPreview/></div>
    <div className="mk-mobile-kpis" aria-label="Example dashboard numbers">{mobileKpis.map(([value,label,tone])=><div className={tone} key={label}><strong>{value}</strong><span>{label}</span></div>)}<small>Example numbers from the sample workspace</small></div>
  </section>

  <CustomSolutionsSection/>

  <LandingPricing/><PricingOffers id="home-offers"/>

  <section className="mk-solution-links mk-solutions-compact">
    <div className="mk-feature-intro compact"><span>EXPLORE SOLUTIONS</span><h2>Three workflows that cover the core operation.</h2></div>
    <div className="mk-solution-links-grid">{solutionLinks.slice(0,3).map(([href,title,body],index)=><Link prefetch={false} href={href} key={href}><i>{String(index+1).padStart(2,"0")}</i><b>{title}</b><p>{body}</p><span>Explore →</span></Link>)}</div>
    <div className="mk-compact-more"><Link prefetch={false} href="/use-cases">Explore all use cases →</Link></div>
  </section>

  <section className="mk-qa-resources" aria-label="Operations resources">
    <div><span>OPERATIONS RESOURCES</span><h2>Practical guidance for delivery teams.</h2><p>Explore scorecard, compliance and operational reporting guides.</p></div>
    <Link prefetch={false} href="/resources">Browse resources →</Link>
    {/* Direct links to the Amazon DSP guides, so search engines reach them from the most-visited page. */}
    <ul className="mk-guide-links">{HOME_GUIDES.map((slug) => RESOURCE_ARTICLES[slug]).filter(Boolean).map((article) => <li key={article.slug}><Link prefetch={false} href={article.path}>{article.seoTitle || article.title}</Link></li>)}</ul>
  </section>
  <section id="faq" className="mk-faq mk-faq-compact">
    <div className="mk-feature-intro compact"><span>FAQ</span><h2>Questions DSP owners ask.</h2></div>
    <div className="mk-faq-grid">{HOME_FAQS.map(([q,a])=><details key={q}><summary>{q}<span>＋</span></summary><p>{a}</p></details>)}</div>
  </section>

  <section id="get-started" className="mk-closing" data-plan-count={plans.length} data-starting-price={planPrice(plans[0])}><div><span>READY TO SEE IT IN YOUR OPERATION?</span><h2>Bring the data together. Make the next action obvious.</h2></div><div className="mk-closing-actions"><LandingAuthTrigger mode="register" intent="trial" fallbackHref="/login?mode=register&start=trial" ctaLocation="homepage_closing">Start free trial →</LandingAuthTrigger><TrackedLink className="mk-closing-demo" href={demo} {...demoProps} eventParams={{ cta_label: "Book a demo", cta_location: "homepage_closing" }}>Book a demo</TrackedLink></div></section>

  <section className="mk-family" aria-labelledby="mk-family-title">
    <div>
      <h2 id="mk-family-title">Need someone to answer the phone too?</h2>
      <p>{FAMILY.sister} is our AI receptionist for UK small businesses. It takes the caller&apos;s name, number and request, then emails them to you. We use it on MetrixIQ&apos;s own phone line.</p>
    </div>
    <a href={FAMILY.sisterUrl}>Visit {FAMILY.sister} <span aria-hidden="true">→</span></a>
  </section>

  <footer className="mk-public-footer">
    <Link prefetch={false} href="/"><Brand inverse/></Link>
    <p>Fleet and driver performance intelligence for modern delivery operations.</p>
    <small className="mk-legal-line">{companyLegalLine()} MetrixIQ and <a href={FAMILY.sisterUrl}>{FAMILY.sister}</a> are both part of {FAMILY.name}.</small>
    <nav aria-label="Footer"><Link prefetch={false} href="/use-cases">Use cases</Link><Link prefetch={false} href="/resources">Resources</Link><Link prefetch={false} href="/about">About</Link><Link prefetch={false} href="/contact">Contact</Link>{PUBLIC_CONTACT_EMAIL ? <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>Email</a> : null}{PUBLIC_LINKEDIN_URL ? <a href={PUBLIC_LINKEDIN_URL} rel="me noopener noreferrer" target="_blank">LinkedIn</a> : null}<Link prefetch={false} href="/security">Security</Link><Link prefetch={false} href="/privacy">Privacy</Link><Link prefetch={false} href="/terms">Terms</Link><CookieSettingsButton /></nav>
  </footer>
  <LandingAuthModal/>
 </main>
}
