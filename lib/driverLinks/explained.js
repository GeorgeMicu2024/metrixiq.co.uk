// "Metrics explained" tab of the driver's personal scorecard page.
// Wording follows Amazon's DSP scorecard metric definitions (UK, 2026).
// `onCard` marks the nine metrics that make up the driver's own score; the
// rest are measured for the whole company (DSP) and shown for context.
// English and Romanian are written out; other languages show English.

const en = {
  title: "Metrics explained",
  intro: "The nine metrics that make up your score.",
  onCard: "Your scorecard",
  company: "Company",
  fantastic: "Fantastic",
  englishOnly: "",
  focusTitle: "What to improve this week",
  focusIntro: "The metrics where you lost points, biggest first. Fix these to raise your score.",
  allGood: "You got full points on every measured metric this week. Keep doing what you are doing.",
  yourValue: "You",
  target: "Fantastic",
  lost: (n) => `-${n} pts`,
  whatItIs: "What it is:",
  whatToDo: "What to do:",
  doingWell: "Doing well",
  doingWellIntro: "Full points this week:",
  allMetrics: "Your scorecard metrics",
  tapToOpen: "Tap a metric to see what it measures and how to get full points.",
  nextGoal: "Next goal:",
  noData: "No data this week.",
  noFico: "No eMentor score this week. Log in to the Mentor app on every route so your driving is scored.",
  statusText: { good: "Full points", warn: "Can improve", bad: "No points", missing: "No data" },
  scoreTitle: "How your score works",
  scoreIntro: "Each of the 9 metrics gives points. Added up, they make your score out of 100, and the score decides your tier.",
  youMark: "You",
  toNext: (points, tier) => `${points} more points and you reach ${tier}.`,
  topTier: "You are in the top tier. Keep it there.",
  planTitle: "Your plan for next week",
  planIntro: "Do these on every route, starting with the first one: it is worth the most points.",
  upTo: (n) => `up to +${n} pts`,
  scoredTitle: "How each metric is scored",
  scoredIntro: "Tap a metric to see what it measures and the points for each result. Your result is marked.",
  pointsCol: "Points",
  resultCol: "Result",
  groups: [
    {
      title: "Safety",
      note: "The company must be Fantastic in Safety to qualify for scorecard incentives.",
      metrics: [
        { key: "fico", name: "Safe Driving Metric (FICO)", onCard: true, target: "≥ 810",
          text: "Your eDriving Mentor FICO score: how you brake, accelerate, corner, use the phone and keep to the speed limit. 100–850, higher is better." },
        { key: "speeding", name: "Speeding Event Rate", target: "≤ 1 per 100 trips",
          text: "How often drivers speed. One event = 20% or more over the speed limit for at least 60 seconds." },
        { key: "mentor", name: "eMentor Adoption Rate", target: "≥ 90%",
          text: "The share of active drivers who use the Mentor app each week. Log in to Mentor on every route." },
        { key: "vsa", name: "Vehicle Audit (VSA) Compliance", target: "100%",
          text: "Vans that passed Amazon's vehicle check, out of all vans checked over the last two weeks. Do your DVIC properly every day." },
        { key: "fleet", name: "Fleet Execution",
          text: "Whether leased vans had their monthly Fleet Condition Assessment (FCA) done in PAVE. Lower is better." },
      ],
    },
    {
      title: "Compliance",
      metrics: [
        { key: "cas", name: "Comprehensive Audit Score (CAS)", target: "In Compliance",
          text: "Amazon's audit of the company: driver eligibility, operations, safety, pay, management and working hours. The company must be In Compliance to be scored at all." },
      ],
    },
    {
      title: "Delivery Quality",
      metrics: [
        { key: "dcr", name: "Delivery Completion Rate (DCR)", onCard: true, target: "≥ 99.2%",
          text: "The share of parcels given to you that you delivered to the customer and did not bring back to the station." },
        { key: "dnr", name: "Delivered Not Received (DNR DPMO)", target: "≤ 1,100",
          text: "Parcels marked delivered that the customer says they did not receive, per million delivered." },
        { key: "lor", name: "Lost on Road (LoR DPMO)", onCard: true, target: "≤ 20",
          text: "Parcels given to you that were neither delivered nor returned to the station, per million dispatched. Scan every parcel and bring every undelivered parcel back." },
        { key: "dsc_dpmo", name: "Delivery Success Conditions (DSC DPMO)", onCard: true, target: "≤ 764",
          text: "Parcels the customer says they did not receive, per million delivered, when the parcel was: handed to someone in the household, left with a receptionist or neighbour, put in a mailbox, left more than 25 metres from the address, left unattended without a photo, delivered against the customer's notes, or delivered with ‘simultaneous group stop’." },
      ],
    },
    {
      title: "Standard Work Compliance",
      metrics: [
        { key: "pod", name: "Photo on Delivery (POD)", onCard: true, target: "≥ 99.1%",
          text: "Usable delivery photos (clear enough to show the customer) out of all deliveries that need a photo." },
        { key: "cc", name: "Contact Compliance (CC)", onCard: true, target: "≥ 99%",
          text: "Calls and texts made through the Amazon Flex app, out of the parcels that need one: deliveries with a call or text, and parcels not delivered because of Unable to Access, Unable to Locate or No Safe Location." },
      ],
    },
    {
      title: "Customer Feedback",
      metrics: [
        { key: "cdf_dpmo", name: "Customer Delivery Feedback (CDF DPMO)", onCard: true, target: "≤ 5,377",
          text: "Negative customer feedback per million parcels delivered." },
        { key: "ce_dpmo", name: "Customer Escalations (CE)", onCard: true, target: "0",
          text: "Customer escalations about the driver. Violations count three times, other defects once. Only confirmed escalations count, four weeks later: Week 45's scorecard counts what happened in Week 41 and was not overturned on appeal." },
      ],
    },
    {
      title: "Capacity",
      metrics: [
        { key: "capacity", name: "Capacity Reliability",
          text: "The share of days the company completed all the routes it was planned for (Next Day and Same Day). Routes Amazon cancels do not count against the company." },
      ],
    },
    {
      title: "Pickup Quality",
      metrics: [
        { key: "psb", name: "Pickup Success Behaviours (PSB)", onCard: true, target: "≤ 3 per 100 stops",
          text: "Missed pickups per 100 pickup stops. A pickup counts as done when the parcel is scanned (or entered by hand) at the pickup address, or a reason is recorded there in time." },
      ],
    },
  ],
};

const ro = {
  title: "Metricile explicate",
  intro: "Cele nouă metrici din scorul tău.",
  onCard: "Scorecard-ul tău",
  company: "Firmă",
  fantastic: "Fantastic",
  englishOnly: "",
  focusTitle: "Ce să îmbunătățești săptămâna asta",
  focusIntro: "Metricile la care ai pierdut puncte, de la cea mai mare pierdere. Repară-le ca să-ți crească scorul.",
  allGood: "Ai luat punctaj maxim la toate metricile măsurate săptămâna asta. Continuă la fel.",
  yourValue: "Tu",
  target: "Fantastic",
  lost: (n) => `-${n} pct`,
  whatItIs: "Ce este:",
  whatToDo: "Ce să faci:",
  doingWell: "Merge bine",
  doingWellIntro: "Punctaj maxim săptămâna asta:",
  allMetrics: "Metricile din scorecard-ul tău",
  tapToOpen: "Apasă pe o metrică să vezi ce măsoară și cum iei punctaj maxim.",
  nextGoal: "Următorul pas:",
  noData: "Nu sunt date săptămâna asta.",
  noFico: "Nu ai scor eMentor săptămâna asta. Loghează-te în aplicația Mentor la fiecare rută ca să-ți fie notat condusul.",
  statusText: { good: "Punctaj maxim", warn: "Se poate mai bine", bad: "Fără puncte", missing: "Fără date" },
  scoreTitle: "Cum se calculează scorul",
  scoreIntro: "Fiecare dintre cele 9 metrici îți dă puncte. Adunate, fac scorul tău din 100, iar scorul îți dă nivelul.",
  youMark: "Tu",
  toNext: (points, tier) => `Încă ${points} puncte și ajungi la ${tier}.`,
  topTier: "Ești la cel mai bun nivel. Păstrează-l.",
  planTitle: "Planul tău pentru săptămâna viitoare",
  planIntro: "Fă asta la fiecare rută, începând cu primul punct: aduce cele mai multe puncte.",
  upTo: (n) => `până la +${n} pct`,
  scoredTitle: "Cum se punctează fiecare metrică",
  scoredIntro: "Apasă pe o metrică să vezi ce măsoară și câte puncte primești pentru fiecare rezultat. Rezultatul tău e marcat.",
  pointsCol: "Puncte",
  resultCol: "Rezultat",
  groups: [
    {
      title: "Siguranță",
      note: "Firma trebuie să fie Fantastic la Siguranță ca să primească bonusurile de scorecard.",
      metrics: [
        { key: "fico", name: "Condus în siguranță (FICO)", onCard: true, target: "≥ 810",
          text: "Scorul tău FICO din eDriving Mentor: cum frânezi, accelerezi, iei curbele, folosești telefonul și respecți limita de viteză. Între 100 și 850, mai mare e mai bine." },
        { key: "speeding", name: "Depășiri de viteză", target: "≤ 1 la 100 de curse",
          text: "Cât de des se depășește viteza. Un eveniment = cu 20% sau mai mult peste limită timp de cel puțin 60 de secunde." },
        { key: "mentor", name: "Folosirea eMentor", target: "≥ 90%",
          text: "Procentul de șoferi activi care folosesc aplicația Mentor în fiecare săptămână. Loghează-te în Mentor la fiecare rută." },
        { key: "vsa", name: "Verificarea dubelor (VSA)", target: "100%",
          text: "Dubele care au trecut verificarea Amazon, din toate dubele verificate în ultimele două săptămâni. Fă DVIC-ul corect în fiecare zi." },
        { key: "fleet", name: "Fleet Execution",
          text: "Dacă dubele în leasing au avut verificarea lunară (FCA) făcută în PAVE. Mai mic e mai bine." },
      ],
    },
    {
      title: "Conformitate",
      metrics: [
        { key: "cas", name: "Auditul complet (CAS)", target: "In Compliance",
          text: "Auditul Amazon al firmei: eligibilitatea șoferilor, operațiuni, siguranță, plată, management și ore de lucru. Firma trebuie să fie In Compliance ca să primească scor." },
      ],
    },
    {
      title: "Calitatea livrării",
      metrics: [
        { key: "dcr", name: "Rata de livrare (DCR)", onCard: true, target: "≥ 99,2%",
          text: "Procentul de colete primite de tine pe care le-ai livrat clientului și nu le-ai adus înapoi la stație." },
        { key: "dnr", name: "Livrat dar neprimit (DNR DPMO)", target: "≤ 1.100",
          text: "Colete marcate livrate pe care clientul spune că nu le-a primit, la un milion de colete livrate." },
        { key: "lor", name: "Pierdute pe drum (LoR DPMO)", onCard: true, target: "≤ 20",
          text: "Colete primite de tine care nu au fost nici livrate, nici aduse înapoi la stație, la un milion de colete. Scanează fiecare colet și adu înapoi tot ce nu ai livrat." },
        { key: "dsc_dpmo", name: "Condițiile livrării (DSC DPMO)", onCard: true, target: "≤ 764",
          text: "Colete pe care clientul spune că nu le-a primit, la un milion de colete livrate, când coletul a fost: dat cuiva din casă, lăsat la recepție sau la vecin, pus în cutia poștală, lăsat la mai mult de 25 de metri de adresă, lăsat nesupravegheat fără poză, livrat altfel decât scrie în notele clientului sau livrat cu „simultaneous group stop”." },
      ],
    },
    {
      title: "Respectarea procedurii",
      metrics: [
        { key: "pod", name: "Poza la livrare (POD)", onCard: true, target: "≥ 99,1%",
          text: "Pozele de livrare bune (destul de clare ca să fie arătate clientului), din toate livrările care cer poză." },
        { key: "cc", name: "Contactarea clientului (CC)", onCard: true, target: "≥ 99%",
          text: "Apelurile și mesajele făcute din aplicația Amazon Flex, din coletele care le cer: livrări cu apel sau mesaj și colete nelivrate din cauza Unable to Access, Unable to Locate sau No Safe Location." },
      ],
    },
    {
      title: "Părerea clienților",
      metrics: [
        { key: "cdf_dpmo", name: "Feedback clienți (CDF DPMO)", onCard: true, target: "≤ 5.377",
          text: "Feedback negativ de la clienți la un milion de colete livrate." },
        { key: "ce_dpmo", name: "Escaladări (CE)", onCard: true, target: "0",
          text: "Plângeri escaladate ale clienților despre șofer. Încălcările contează triplu, celelalte greșeli o dată. Contează doar escaladările confirmate, după patru săptămâni: scorecard-ul din Săptămâna 45 numără ce s-a întâmplat în Săptămâna 41 și nu a fost anulat la apel." },
      ],
    },
    {
      title: "Capacitate",
      metrics: [
        { key: "capacity", name: "Capacity Reliability",
          text: "Procentul de zile în care firma a făcut toate rutele planificate (Next Day și Same Day). Rutele anulate de Amazon nu se socotesc împotriva firmei." },
      ],
    },
    {
      title: "Calitatea ridicărilor",
      metrics: [
        { key: "psb", name: "Ridicări reușite (PSB)", onCard: true, target: "≤ 3 la 100 de opriri",
          text: "Ridicări ratate la 100 de opriri de ridicare. O ridicare e făcută când coletul e scanat (sau introdus manual) la adresa de ridicare sau când motivul e înregistrat acolo la timp." },
      ],
    },
  ],
};

const EXPLAINED = { en, ro };

// Tab label in every language the page offers.
export const TAB_EXPLAINED = {
  en: "Explained", ro: "Explicații", pl: "Wyjaśnienia", bg: "Обяснения", pt: "Explicação", es: "Explicación",
  it: "Spiegazione", fr: "Explications", lt: "Paaiškinimai", hu: "Magyarázat", cs: "Vysvětlení", sk: "Vysvetlenie",
  sq: "Shpjegime", el: "Επεξήγηση", tr: "Açıklama", uk: "Пояснення", ru: "Пояснения", so: "Sharaxaad",
  ur: "وضاحت", hi: "व्याख्या", pa: "ਵਿਆਖਿਆ", bn: "ব্যাখ্যা", ps: "تشریح", ar: "شرح",
};

// The nine metrics of the driver's own score, in the order the page lists them.
export const CARD_KEYS = ["fico", "dcr", "dsc_dpmo", "pod", "cc", "cdf_dpmo", "ce_dpmo", "lor", "psb"];

export function cardDefinition(content, key) {
  for (const group of content.groups) {
    const found = group.metrics.find((m) => m.key === key);
    if (found) return found;
  }
  return null;
}

export function explainedFor(lang) {
  if (EXPLAINED[lang]) return EXPLAINED[lang];
  return { ...en, englishOnly: "This page is in English." };
}

export const EXPLAINED_LANGUAGES = Object.keys(EXPLAINED);
