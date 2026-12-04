// Automatic account emails for the free trial: welcome, "ends in 2 days" and
// "has ended". Pure helpers here; the daily cron route does the sending.

const DAY = 86400000;
export const LIFECYCLE_KINDS = Object.freeze(["welcome", "trial_ending", "trial_ended"]);
export const LIFECYCLE_PREF_TYPE = "lifecycle-emails";
// Only workspaces that started a trial recently are considered, so turning
// this on never emails old accounts.
export const LOOKBACK_DAYS = 40;

export function lifecycleEmailConfig(env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  const from = String(env.LIFECYCLE_EMAIL_FROM || "").trim();
  const replyTo = String(env.CONTACT_EMAIL || env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();
  const appUrl = String(env.NEXT_PUBLIC_APP_URL || "https://www.metrixiq.co.uk").replace(/\/$/, "");
  return { enabled: Boolean(apiKey && from), apiKey, from, replyTo, appUrl };
}

const time = (value) => {
  const t = new Date(value || "").getTime();
  return Number.isFinite(t) ? t : null;
};

// Which email (if any) a workspace should get now. `sent` lists kinds already sent.
export function dueLifecycleEmail(org, sent = {}, now = Date.now()) {
  if (!org || org.suspended_at) return null;
  const started = time(org.trial_started_at);
  if (started == null || started < now - LOOKBACK_DAYS * DAY || started > now) return null;
  const status = String(org.subscription_status || "");
  const ends = time(org.trial_ends_at);
  const trialRunning = status === "trialing" && ends != null && ends > now;
  // An expired trial is either still marked trialing with a past end date, or
  // already moved to free (the end date is cleared when that happens).
  const trialOver = (status === "trialing" && ends != null && ends <= now) || (status === "free" && ends == null);

  if (trialRunning) {
    const left = ends - now;
    if (left <= 2.5 * DAY && !sent.trial_ending) return "trial_ending";
    if (!sent.welcome && now - started <= 3 * DAY) return "welcome";
    return null;
  }
  if (trialOver && !sent.trial_ended) return "trial_ended";
  return null;
}

export function daysLeftText(org, now = Date.now()) {
  const ends = time(org?.trial_ends_at);
  if (ends == null) return "";
  const days = Math.max(1, Math.ceil((ends - now) / DAY));
  return days === 1 ? "1 day" : `${days} days`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function render({ subject, paragraphs, steps = [], button, appUrl }) {
  const text = [
    "Hi there,",
    "",
    ...paragraphs.flatMap((p) => [p, ""]),
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    steps.length ? "" : null,
    `${button.label}: ${button.href}`,
    "",
    "Questions? Just reply to this email.",
    "",
    "The MetrixIQ team",
  ].filter((line) => line !== null).join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f7fa;font-family:Arial,Helvetica,sans-serif;color:#10263a">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
<p style="font-size:20px;font-weight:bold;margin:0 0 18px">MetrixIQ</p>
<div style="background:#fff;border:1px solid #dfe7ec;border-radius:12px;padding:24px">
<p style="margin:0 0 14px">Hi there,</p>
${paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${escapeHtml(p)}</p>`).join("\n")}
${steps.length ? `<ol style="margin:0 0 18px;padding-left:20px;line-height:1.6">${steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>` : ""}
<p style="margin:20px 0"><a href="${escapeHtml(button.href)}" style="background:#2f6fe4;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold;display:inline-block">${escapeHtml(button.label)}</a></p>
<p style="margin:0;color:#5f6f80;font-size:13px">Questions? Just reply to this email.</p>
</div>
<p style="color:#8a99a8;font-size:12px;margin:16px 0 0">You are receiving this because you created a MetrixIQ workspace (${escapeHtml(appUrl.replace(/^https?:\/\//, ""))}).</p>
</div></body></html>`;
  return { subject, text, html };
}

export function buildLifecycleEmail(kind, org, { appUrl = "https://www.metrixiq.co.uk", now = Date.now() } = {}) {
  const app = `${appUrl}/app`;
  const name = String(org?.name || "your workspace").trim() || "your workspace";
  if (kind === "welcome") {
    return render({
      appUrl,
      subject: "Welcome to MetrixIQ: your first 3 steps",
      paragraphs: [
        `Your free trial for ${name} is running, with every feature unlocked for ${daysLeftText(org, now)}.`,
        "Most teams get value in the first 15 minutes by doing these three things:",
      ],
      steps: [
        "Import your latest weekly DSP scorecard PDF (Import Center). MetrixIQ reads it for you.",
        "Check your driver list so every report matches the right person.",
        "Open Driver Scorecards and send each driver their scorecard as a WhatsApp image or PDF.",
      ],
      button: { label: "Open MetrixIQ", href: app },
    });
  }
  if (kind === "trial_ending") {
    return render({
      appUrl,
      subject: `Your MetrixIQ trial ends in ${daysLeftText(org, now)}`,
      paragraphs: [
        `Your free trial for ${name} ends in ${daysLeftText(org, now)}.`,
        "To keep scorecards, quality reports, coaching and imports, choose a plan in Plans & Billing. It takes a minute and you can cancel any time.",
        "If you don't choose a plan, your workspace moves to the Free plan. Nothing is deleted.",
      ],
      button: { label: "Choose a plan", href: app },
    });
  }
  if (kind === "trial_ended") {
    return render({
      appUrl,
      subject: "Your MetrixIQ trial has ended. Your data is safe",
      paragraphs: [
        `The free trial for ${name} has ended and the workspace is now on the Free plan.`,
        "Your drivers, reports and history are all still there. Choose a plan whenever you are ready and everything unlocks again straight away.",
      ],
      button: { label: "See plans", href: app },
    });
  }
  throw new Error("Unknown lifecycle email: " + kind);
}
