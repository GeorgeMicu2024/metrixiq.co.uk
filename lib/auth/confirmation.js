// Auth's response must not be used to reveal whether a submitted email exists.
// A request is not a guarantee of email delivery.
export const CONFIRMATION_RESEND_COOLDOWN_MS = 60000;
export const CONFIRMATION_RESEND_NOTICE = "If your account is awaiting confirmation, a new link may arrive shortly. Check your inbox and spam. Already confirmed? Sign in or use Forgot password.";

export async function requestSignupConfirmation(supabase, email, origin) {
  const clean = String(email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(clean)) throw new Error("Enter a valid email address first.");
  // Keep feedback neutral for existing, unknown, unconfirmed and rate-limited accounts.
  // Supabase independently enforces its server-side email limits.
  try {
    await supabase.auth.resend({
      type: "signup",
      email: clean,
      options: { emailRedirectTo: origin + "/auth/callback?next=/app" },
    });
  } catch {
    // Do not expose provider errors or claim that delivery succeeded.
  }
  return CONFIRMATION_RESEND_NOTICE;
}
