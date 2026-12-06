// Sample ("demo") data for a new workspace.
//
// The data is built as ordinary report files (a weekly driver scorecard table
// and a weekly Customer Delivery Feedback page) and then goes through the same
// analyser and save path as a real import. That way every page fills in exactly
// as it would for a real customer, and nothing about the app needs a special
// "demo mode".
//
// Everything here is invented. Each record is marked so it can be found and
// removed again:
//   - station code   DEM1
//   - driver TRIDs   start with ADEMO
//   - file names     start with "MetrixIQ-Demo-"
//   - tracking IDs   start with DEMO

import { isoWeekDetails, isoWeekFromDate } from "../analyzer/core.js";

export const DEMO_SITE = "DEM1";
export const DEMO_TRID_PREFIX = "ADEMO";
export const DEMO_FILE_PREFIX = "MetrixIQ-Demo-";
export const DEMO_TRACKING_PREFIX = "DEMO";
export const DEMO_WEEKS = 6;

const DRIVERS = [
  ["Aaron Mitchell", "star", 0.2],
  ["Bethany Clarke", "star", 0],
  ["Callum Fraser", "good", 0.6],
  ["Daniel Okafor", "good", 0],
  ["Elena Popescu", "star", 0.1],
  ["Faisal Rahman", "good", 0.4],
  ["Grace Thompson", "good", -0.3],
  ["Harvey Wilson", "watch", 1],
  ["Imran Hussain", "good", 0.2],
  ["Jade Robinson", "watch", 0.8],
  ["Kacper Nowak", "good", 0],
  ["Liam O'Connor", "poor", 0.9],
  ["Megan Price", "star", 0],
  ["Nathan Brooks", "watch", -0.8],
  ["Olivia Bennett", "good", 0.3],
  ["Patryk Zielinski", "good", 0.1],
  ["Rhys Morgan", "poor", -0.5],
  ["Sophie Turner", "good", 0.5],
  ["Tomasz Wojcik", "watch", 0.2],
  ["Usman Ali", "good", 0],
  ["Victoria Hughes", "star", 0.2],
  ["William Shaw", "good", -0.2],
  ["Yusuf Demir", "watch", 0.6],
  ["Zoe Campbell", "good", 0.4],
];

// Real postcodes in Leeds LS6 (Headingley, Hyde Park, Woodhouse, Meanwood),
// so the Concessions heatmap can place them on the map. The first ones are
// listed several times to create clear hotspots.
const POSTCODES = [
  "LS6 1BB", "LS6 1BB", "LS6 1DL", "LS6 1DL", "LS6 1EE", "LS6 1HA", "LS6 1JA",
  "LS6 2JA", "LS6 2JA", "LS6 2LA", "LS6 2NA", "LS6 2PB", "LS6 2RA",
  "LS6 1AA", "LS6 1LA", "LS6 1NA", "LS6 1PA", "LS6 1QA", "LS6 1RA", "LS6 1SD",
  "LS6 2AB", "LS6 2BA", "LS6 2DA", "LS6 2EE", "LS6 2HA", "LS6 2QA", "LS6 2TD",
  "LS6 3AA", "LS6 3BA", "LS6 3DA", "LS6 3EA", "LS6 3HA", "LS6 3JA", "LS6 3LA",
  "LS6 3NA", "LS6 3PA", "LS6 3QA",
  "LS6 4AA", "LS6 4BA", "LS6 4DA", "LS6 4EA", "LS6 4HA", "LS6 4JB", "LS6 4LA",
  "LS6 4NA", "LS6 4PA", "LS6 4RA", "LS6 4SA",
];

const HOTSPOTS = 13; // the first POSTCODES entries

const FEEDBACK = [
  ["Delivery Experience", "Package not received", "Customer says package was not delivered"],
  ["Delivery Experience", "Delivered to wrong address", "Package left at a neighbour without a note"],
  ["Delivery Experience", "Did not follow delivery instructions", "Instructions asked for the back door"],
  ["Delivery Experience", "Package left in unsafe place", "Left on the doorstep in the rain"],
  ["Driver Behaviour", "Driver was unprofessional", "Customer reported a rude driver"],
  ["Delivery Experience", "Item damaged", "Box was crushed on arrival"],
];

const PROFILE = {
  star: { dcr: 99.8, pod: 99.9, cc: 99.5, fico: 875, dsc: 300, lor: 0, ce: 0, cdf: 400, psb: 100, feedback: 0.15 },
  good: { dcr: 99.55, pod: 99.75, cc: 98.9, fico: 848, dsc: 700, lor: 40, ce: 0, cdf: 900, psb: 99, feedback: 0.35 },
  watch: { dcr: 99.0, pod: 98.9, cc: 97.0, fico: 800, dsc: 1500, lor: 120, ce: 60, cdf: 1900, psb: 96, feedback: 0.8 },
  poor: { dcr: 98.2, pod: 97.2, cc: 94.0, fico: 740, dsc: 2600, lor: 260, ce: 180, cdf: 3200, psb: 92, feedback: 1.4 },
};

// Small seeded random generator, so the same week always gives the same data.
function random(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 1) => Number(value.toFixed(digits));

export function demoTrid(index) {
  return DEMO_TRID_PREFIX + String(index + 1).padStart(8, "0");
}

export function demoDrivers() {
  return DRIVERS.map(([name, profile, trend], index) => ({ trid: demoTrid(index), name, profile, trend, site: DEMO_SITE }));
}

// The last `count` finished ISO weeks before `now`, oldest first.
export function demoWeeks(now = new Date(), count = DEMO_WEEKS) {
  const current = isoWeekFromDate(now);
  const monday = new Date(current.periodStart + "T00:00:00Z");
  const weeks = [];
  for (let back = count; back >= 1; back -= 1) {
    const day = new Date(monday);
    day.setUTCDate(monday.getUTCDate() - back * 7);
    const week = isoWeekFromDate(day);
    weeks.push(isoWeekDetails(week.year, week.week));
  }
  return weeks;
}

function weekFileStem(week) {
  return `${DEMO_FILE_PREFIX}${DEMO_SITE}-${week.year}-${week.weekLabel}`;
}

function driverWeekMetrics(driver, index, weekIndex, weekCount) {
  const base = PROFILE[driver.profile];
  const rand = random(index * 1013 + weekIndex * 7919 + 17);
  // trend > 0 improves week on week, trend < 0 gets worse.
  const step = weekCount > 1 ? (weekIndex / (weekCount - 1)) * 2 - 1 : 0;
  const shift = driver.trend * step;
  const noise = () => rand() * 2 - 1;
  const delivered = Math.round(950 + rand() * 450);
  const dcr = clamp(base.dcr + shift * 0.3 + noise() * 0.15, 95, 100);
  const pod = clamp(base.pod + shift * 0.5 + noise() * 0.2, 88, 100);
  const cc = clamp(base.cc + shift * 1 + noise() * 0.5, 82, 100);
  const fico = Math.round(clamp(base.fico + shift * 20 + noise() * 10, 620, 900));
  const dsc = Math.max(0, Math.round(base.dsc - shift * 300 + noise() * 250));
  const lor = Math.max(0, Math.round(base.lor - shift * 50 + noise() * 40));
  const ce = Math.max(0, Math.round(base.ce - shift * 40 + noise() * 30));
  const cdf = Math.max(0, Math.round(base.cdf - shift * 400 + noise() * 300));
  // Synthetic pickup defects, not a success percentage. Keep random draw order stable.
  const psbSample = round(clamp(base.psb + shift + noise() * 0.8, 85, 100),2);
  const psb = psbSample >= 98.5 ? 0 : psbSample >= 95 ? 1 : 2;
  const concessions = Math.max(0, Math.round(base.feedback * 2 - shift + rand() * 1.5 - 0.5));
  const score = clamp(
    40 + (dcr - 95) * 6 + (pod - 88) * 1.2 + (cc - 82) * 0.6 + (fico - 620) / 28 - dsc / 500 - lor / 80,
    40,
    100
  );
  return {
    delivered,
    dcr: round(dcr, 2),
    pod: round(pod, 2),
    cc: round(cc, 2),
    fico,
    dsc,
    lor,
    ce,
    cdf,
    psb: round(psb, 2),
    sitePsbSample: psbSample,
    concessions,
    score: round(score, 2),
  };
}

function scorecardJson(week, weekIndex, weekCount) {
  const rows = demoDrivers().map((driver, index) => {
    const m = driverWeekMetrics(driver, index, weekIndex, weekCount);
    return {
      "Transporter ID": driver.trid,
      "Driver Name": driver.name,
      Site: DEMO_SITE,
      "Delivered Packages": m.delivered,
      "DCR %": m.dcr + "%",
      "POD Compliance %": m.pod + "%",
      "Contact Compliance %": m.cc + "%",
      "FICO Score": m.fico,
      "DSC DPMO": m.dsc,
      "LoR DPMO": m.lor,
      "CE DPMO": m.ce,
      "CDF DPMO": m.cdf,
      PSB: m.psb,
      Concessions: m.concessions,
      "Total Score": m.score,
    };
  });
  return JSON.stringify({ drivers: rows }, null, 1);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
}

export function demoFeedbackRows(week, weekIndex) {
  const rows = [];
  const drivers = demoDrivers();
  const rand = random(weekIndex * 104729 + 99);
  let counter = 0;
  drivers.forEach((driver, index) => {
    const base = PROFILE[driver.profile];
    const expected = base.feedback * (1 - driver.trend * 0.25 * ((weekIndex / Math.max(1, DEMO_WEEKS - 1)) * 2 - 1));
    const count = Math.max(0, Math.round(expected + rand() * 1.6 - 0.6));
    for (let i = 0; i < count; i += 1) {
      counter += 1;
      const [l0, l1, l2] = FEEDBACK[Math.floor(rand() * FEEDBACK.length)];
      // Most feedback falls in a few hotspots, the rest anywhere in LS6.
      const postcode = rand() < 0.6 ? POSTCODES[Math.floor(rand() * HOTSPOTS)] : POSTCODES[Math.floor(rand() * POSTCODES.length)];
      const day = new Date(week.periodStart + "T00:00:00Z");
      day.setUTCDate(day.getUTCDate() + Math.floor(rand() * 6));
      const date = day.toISOString().slice(0, 10);
      const hour = String(9 + Math.floor(rand() * 10)).padStart(2, "0");
      const minute = String(Math.floor(rand() * 60)).padStart(2, "0");
      const feedbackDate = new Date(day);
      feedbackDate.setUTCDate(day.getUTCDate() + 1);
      rows.push({
        trackingId: `${DEMO_TRACKING_PREFIX}${week.year}${String(week.week).padStart(2, "0")}${String(counter).padStart(4, "0")}`,
        trid: driver.trid,
        l0,
        l1,
        l2,
        feedbackDate: feedbackDate.toISOString().slice(0, 10),
        deliveryTime: `${date} ${hour}:${minute}`,
        city: "Leeds",
        postalCode: postcode,
        contactCompliance: rand() < 0.7 ? "Yes" : "No",
        phrCompliance: rand() < 0.8 ? "Yes" : "No",
        phrSafePlace: rand() < 0.5 ? "Front door" : "Porch",
        phrDeliveryLocation: rand() < 0.85 ? "Yes" : "No",
        scannedOver25m: rand() < 0.2 ? "Yes" : "No",
        dnrConcession: /not received|wrong address/i.test(l1) || rand() < 0.35 ? "Yes" : "No",
      });
    }
  });
  return rows;
}

function cdfHtml(week, weekIndex) {
  const headers = [
    "Tracking ID", "Transporter ID", "Feedback L0", "Feedback L1", "Feedback L2", "Feedback Date",
    "Delivery Time", "City", "Postal Code", "Contact Compliance", "PHR - Compliance", "PHR - Safe Place",
    "PHR - Delivery Location", "Package Scanned > 25m Distance", "DNR Concession",
  ];
  const body = demoFeedbackRows(week, weekIndex).map((row) => [
    row.trackingId, row.trid, row.l0, row.l1, row.l2, row.feedbackDate, row.deliveryTime, row.city,
    row.postalCode, row.contactCompliance, row.phrCompliance, row.phrSafePlace, row.phrDeliveryLocation,
    row.scannedOver25m, row.dnrConcession,
  ]);
  const cells = (values, tag) => values.map((value) => `<${tag}>${escapeHtml(value)}</${tag}>`).join("");
  return `<!DOCTYPE html><html><head><title>Customer Delivery Feedback ${DEMO_SITE} Week ${week.week} ${week.year} (sample data)</title></head><body>
<section data-tab="negative_feedback_tracking_ids"><table><thead><tr>${cells(headers, "th")}</tr></thead><tbody>
${body.map((row) => `<tr>${cells(row, "td")}</tr>`).join("\n")}
</tbody></table></section></body></html>`;
}

// One site scorecard per week (what the DSP Scorecard PDF would give).
export function demoSiteScorecards(weeks = demoWeeks()) {
  const standings = ["Great", "Great", "Fantastic", "Great", "Fantastic", "Fantastic"];
  return weeks.map((week, weekIndex) => {
    const drivers = demoDrivers().map((driver, index) => driverWeekMetrics(driver, index, weekIndex, weeks.length));
    const avg = (key) => drivers.reduce((sum, row) => sum + row[key], 0) / drivers.length;
    const overall = round(clamp(82 + weekIndex * 1.6 + (weekIndex === 3 ? -1.8 : 0), 0, 100), 2);
    const standing = standings[weekIndex % standings.length];
    const metric = (value, metricStanding = standing) => ({ value, standing: metricStanding });
    return {
      site: DEMO_SITE,
      year: week.year,
      week: week.week,
      weekLabel: week.weekLabel,
      overallScore: overall,
      standing: overall >= 90 ? "Fantastic" : overall >= 80 ? "Great" : "Fair",
      siteRank: Math.max(1, 14 - weekIndex * 2),
      rankDelta: weekIndex ? 2 : null,
      safetyStanding: "Fantastic",
      deliveryQualityStanding: overall >= 90 ? "Fantastic" : "Great",
      capacityStanding: "Fantastic",
      pickupQualityStanding: "Great",
      metrics: {
        mentor_score: metric(Math.round(avg("fico"))),
        ce_dpmo: metric(Math.round(avg("ce"))),
        cdf_dpmo: metric(Math.round(avg("cdf"))),
        pod: metric(round(avg("pod"), 2)),
        cc: metric(round(avg("cc"), 2)),
        dcr: metric(round(avg("dcr"), 2)),
        lor: metric(Math.round(avg("lor"))),
        dsc_dpmo: metric(Math.round(avg("dsc"))),
        psb: metric(round(avg("sitePsbSample"), 2)),
      },
      focusAreas: ["Contact Compliance", "Photo-On-Delivery", "Customer Delivery Feedback"],
      sourceFile: `${weekFileStem(week)}-Scorecard.json`,
    };
  });
}

// Report files for the last few weeks, as { name, type, text }.
export function buildDemoFiles(now = new Date()) {
  const weeks = demoWeeks(now);
  const files = [];
  weeks.forEach((week, weekIndex) => {
    files.push({ name: `${weekFileStem(week)}-Scorecard.json`, type: "application/json", text: scorecardJson(week, weekIndex, weeks.length) });
    files.push({ name: `${weekFileStem(week)}-CDF.html`, type: "text/html", text: cdfHtml(week, weekIndex) });
  });
  return { weeks, files };
}

export function isDemoFileName(name) {
  return String(name || "").startsWith(DEMO_FILE_PREFIX);
}

export function isDemoTrid(trid) {
  return String(trid || "").toUpperCase().startsWith(DEMO_TRID_PREFIX);
}
