// Geometry for the small SVG line charts on the driver page. Pure, so the
// page stays server-rendered (no chart library) and tests can check it.

// Full-points threshold per metric, in the same units as the trend values.
export const METRIC_TARGETS = { fico: 849, dcr: 99.9, dsc_dpmo: 550, pod: 99.99, cc: 99.9, cdf_dpmo: 2500, ce_dpmo: 0, lor: 0, psb: 0 };
export const LOWER_IS_BETTER = new Set(["dsc_dpmo", "cdf_dpmo", "ce_dpmo", "lor", "psb"]);

// values: numbers or null, oldest first. Returns x/y for each point inside
// the box, plus the y of an optional target line.
export function linePoints(values, { width, height, left = 0, right = 0, top = 0, bottom = 0, min = null, max = null, target = null }) {
  const known = values.filter((v) => v != null && Number.isFinite(v));
  const pool = target == null ? known : [...known, target];
  let lo = min ?? (pool.length ? Math.min(...pool) : 0);
  let hi = max ?? (pool.length ? Math.max(...pool) : 1);
  if (hi === lo) { lo -= 1; hi += 1; }
  if (min == null || max == null) {
    const pad = (hi - lo) * 0.15;
    if (min == null) lo -= pad;
    if (max == null) hi += pad;
  }
  const innerW = width - left - right;
  const innerH = height - top - bottom;
  const step = values.length > 1 ? innerW / (values.length - 1) : 0;
  const y = (v) => top + innerH - ((v - lo) / (hi - lo)) * innerH;
  const points = values.map((v, i) => ({
    x: Math.round((values.length > 1 ? left + i * step : left + innerW / 2) * 10) / 10,
    y: v == null || !Number.isFinite(v) ? null : Math.round(y(v) * 10) / 10,
    v,
  }));
  return { points, y, targetY: target == null ? null : Math.round(y(target) * 10) / 10 };
}

// SVG path through the known points; a gap breaks the line.
export function pathFor(points) {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.y == null) { pen = false; continue; }
    d += (pen ? "L" : "M") + p.x + " " + p.y;
    pen = true;
  }
  return d;
}

// "W49" / "Week 49" / "2026-W49" -> 49
export function weekNumber(label) {
  const match = String(label || "").match(/(\d{1,2})\s*$/);
  return match ? Number(match[1]) : null;
}

// "30 Nov – 6 Dec" in the reader's language, or "" without dates.
export function weekRange(start, end, lang = "en") {
  const parse = (v) => (v ? new Date(String(v).slice(0, 10) + "T12:00:00Z") : null);
  const a = parse(start);
  const b = parse(end);
  if (!b || Number.isNaN(b.getTime())) return "";
  const from = a && !Number.isNaN(a.getTime()) ? a : new Date(b.getTime() - 6 * 86400000);
  let fmt;
  try { fmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "short", timeZone: "UTC", calendar: "gregory" }); }
  catch { fmt = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" }); }
  return fmt.format(from) + " – " + fmt.format(b);
}
