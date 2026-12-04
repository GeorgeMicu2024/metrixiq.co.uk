// Text for the "free trial: N days left" banner shown inside the app.
export function trialDaysLeft(trialEndsAt, now = Date.now()) {
  const end = new Date(trialEndsAt || "").getTime();
  if (!Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil((end - now) / 86400000));
}

export function trialBannerState(access, { platformAdmin = false, active = "", now = Date.now() } = {}) {
  if (platformAdmin || !access || access.suspended) return null;
  if (String(access.subscription_status || "") !== "trialing") return null;
  if (active === "billing") return null;
  const days = trialDaysLeft(access.trial_ends_at, now);
  if (days == null || days <= 0) return null;
  const headline = days === 1 ? "Your free trial ends tomorrow." : `Your free trial has ${days} days left.`;
  return {
    days,
    urgent: days <= 2,
    headline,
    detail: "Choose a plan to keep every feature. If you don't, your workspace moves to the Free plan and your data stays safe.",
  };
}
