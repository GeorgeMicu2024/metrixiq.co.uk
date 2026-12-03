import { isoWeekFromDate } from "../analyzer/core.js";

// Legacy Wxx labels are not unique across years. Use ISO week-year from the
// stored date (not its calendar year), and reject contradictory/ambiguous data.
export function matchesScorecardPeriod(row, card) {
  const normalize = value => String(value ?? "").trim().toUpperCase();
  const rowSite = normalize(row?.site || row?.drivers?.site || row?.raw_data?.activity_site);
  const cardSite = normalize(card?.site);
  if (!rowSite || !cardSite || rowSite !== cardSite) return false;
  if (normalize(row?.raw_data?.metric_granularity) === "DAILY") return false;
  const label = normalize(row?.week_label).match(/^(?:(\d{4})-)?W(\d{1,2})$/);
  if (!label) return false;
  const year = Number(card?.year), week = Number(card?.week);
  if (!Number.isInteger(year) || year < 2000 || !Number.isInteger(week) || week < 1 || week > 53) return false;
  if (Number(label[2]) !== week || (label[1] && Number(label[1]) !== year)) return false;
  const dates = [row?.period_start, row?.period_end].filter(value => value != null && value !== "");
  if (!dates.length) return Boolean(label[1]);
  return dates.every(value => {
    const text = String(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    const date = new Date(text + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== text) return false;
    const period = isoWeekFromDate(date);
    return period.year === year && period.week === week;
  });
}
