// How points are given for each scorecard metric: the same bands as
// lib/scorecards/driverScoreFormula.js. Words come from lib/driverLinks/i18n.js.
export const METRIC_GUIDE = [
  { key: "fico", max: 17, bands: [["gte", "849", 17], ["range", "825", "848", 15], ["range", "810", "824", 10], ["range", "800", "809", 8], ["range", "780", "799", 5], ["lt", "780", 0]] },
  { key: "dcr", max: 17, bands: [["gte", "99.90%", 17], ["range", "99.20%", "99.89%", 15], ["range", "98.85%", "99.19%", 10], ["range", "98.60%", "98.84%", 5], ["lt", "98.60%", 0]] },
  { key: "dsc_dpmo", max: 17, bands: [["lte", "550", 17], ["range", "551", "740", 13], ["range", "741", "870", 10], ["range", "871", "965", 6], ["range", "966", "1,130", 3], ["gt", "1,130", 0]] },
  { key: "pod", max: 8, bands: [["gte", "99.99%", 8], ["range", "99.00%", "99.98%", 7], ["range", "98.50%", "98.99%", 5], ["range", "97.00%", "98.49%", 3], ["lt", "97%", 0]] },
  { key: "cc", max: 8, bands: [["gte", "99.90%", 8], ["range", "99.00%", "99.89%", 7], ["range", "96.00%", "98.99%", 5], ["range", "95.00%", "95.99%", 2], ["lt", "95%", 0]] },
  { key: "cdf_dpmo", max: 10, bands: [["lte", "2,500", 10], ["range", "2,501", "5,000", 7], ["range", "5,001", "7,500", 4], ["range", "7,501", "10,000", 2], ["gt", "10,000", 0]] },
  { key: "ce_dpmo", max: 10, bands: [["eq", "0", 10], ["range", "1", "2", 6], ["gte", "3", 0]] },
  { key: "lor", max: 6, bands: [["eq", "0", 6], ["gte", "1", 0]] },
  { key: "psb", max: 7, bands: [["eq", "0", 7], ["gte", "1", 0]] },
];

export function bandText(band, dict) {
  const [kind, a, b, c] = band;
  const points = kind === "range" ? c : b;
  const range = kind === "range" ? dict.band.range(a, b) : dict.band[kind](a);
  return `${range}: ${points} ${dict.pts}`;
}
