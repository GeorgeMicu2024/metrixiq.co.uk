"use client";
import { trialBannerState } from "../../lib/billing/trialBanner";

export default function TrialBanner({ access, platformAdmin = false, active = "", canOpenBilling = false, onChoosePlan }) {
  const state = trialBannerState(access, { platformAdmin, active });
  if (!state) return null;
  return (
    <div className={state.urgent ? "mx-trial-banner urgent" : "mx-trial-banner"} role="status">
      <span><b>{state.headline}</b> {state.detail}</span>
      {canOpenBilling && <button type="button" onClick={onChoosePlan}>Choose a plan →</button>}
      <style>{`
        .mx-trial-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 14px;padding:10px 14px;border-radius:12px;background:#eef5ff;border:1px solid #c9dcff;color:#163a6b;font-size:13px}
        .mx-trial-banner.urgent{background:#fff5ea;border-color:#f6cba9;color:#7c401d}
        .mx-trial-banner button{background:#2f6fe4;color:#fff;border:0;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer}
        .mx-trial-banner.urgent button{background:#d4621c}
      `}</style>
    </div>
  );
}
