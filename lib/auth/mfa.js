// Two-step login (TOTP authenticator apps) through Supabase Auth MFA.

export function verifiedTotpFactor(factors) {
  return (factors?.totp || factors?.all || []).find((factor) => factor.factor_type === "totp" && factor.status === "verified") || null;
}

// True when the account has 2FA turned on but this browser session has not
// entered a code yet.
export function needsSecondStep(level) {
  return level?.nextLevel === "aal2" && level?.currentLevel !== "aal2";
}

export function cleanCode(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 6);
}
