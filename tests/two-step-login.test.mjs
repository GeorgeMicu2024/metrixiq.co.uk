import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanCode, needsSecondStep, verifiedTotpFactor } from "../lib/auth/mfa.js";

test("the code step appears only when the account has 2FA and this session has not passed it", () => {
  assert.equal(needsSecondStep({ currentLevel: "aal1", nextLevel: "aal2" }), true);
  assert.equal(needsSecondStep({ currentLevel: "aal2", nextLevel: "aal2" }), false);
  assert.equal(needsSecondStep({ currentLevel: "aal1", nextLevel: "aal1" }), false);
  assert.equal(needsSecondStep(null), false);
});

test("only a finished authenticator setup counts", () => {
  assert.equal(verifiedTotpFactor({ all: [{ id: "a", factor_type: "totp", status: "unverified" }] }), null);
  assert.equal(verifiedTotpFactor({ totp: [{ id: "b", factor_type: "totp", status: "verified" }] }).id, "b");
  assert.equal(cleanCode(" 12 34-56 7"), "123456");
});

test("the app asks for the code before it opens and settings offer 2FA", () => {
  assert.ok(readFileSync(new URL("../app/app/page.jsx", import.meta.url), "utf8").includes("<MfaGate>"));
  assert.ok(readFileSync(new URL("../components/account/AccountSettingsView.jsx", import.meta.url), "utf8").includes("<TwoStepLoginPanel/>"));
});
