// Small in-memory timing queue. No filenames, emails, workspace IDs or raw URLs are recorded.
const pending = [];
let flushing = false;
export const perfNow = () => typeof performance !== "undefined" ? performance.now() : Date.now();

export function recordAppTiming(metric, module, started) {
  if (typeof window === "undefined" || document.visibilityState !== "visible") return;
  const ms = Math.round(perfNow() - started);
  if (!Number.isFinite(ms) || ms < 0 || ms > 300000) return;
  const device = window.matchMedia("(max-width: 760px)").matches ? "mobile" : "desktop";
  if (pending.length >= 100) pending.shift();
  pending.push({ metric, module, ms, device });
}

export function clearAppTimings() { pending.length = 0; }

export async function flushAppTimings(supabase) {
  if (flushing || !pending.length) return;
  flushing = true;
  const batch = pending.splice(0, 20);
  try {
    // Best effort, never block an operational request or retry indefinitely.
    await supabase.rpc("record_app_performance", { p_samples: batch });
  } catch {} finally { flushing = false; }
}

export async function fetchAppPerformance(supabase) {
  const { data, error } = await supabase.rpc("admin_app_performance");
  if (error) throw error;
  return data || { days: 7, rows: [] };
}
