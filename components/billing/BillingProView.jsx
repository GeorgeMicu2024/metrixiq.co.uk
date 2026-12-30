"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/client";
import { dateLabel, daysLeft, planLabel, SaasStyles } from "../saas/SaasShared";
import { createBillingCheckout, createBillingPortal, fetchWorkspaceAccess, startWorkspaceTrial } from "../../lib/data/billing";
import { PLAN_CATALOG, formatPlanPrice } from "../../lib/config/plans";

export function BillingProView({ access, organizationId, onAccessChanged, platformAdmin = false }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [cycle, setCycle] = useState("month");

  const isolatedStaging = process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";
  const trialDays = daysLeft(access?.trial_ends_at);
  const effectivePlan = platformAdmin ? "full" : String(access?.effective_plan || "free");
  const status = platformAdmin ? "active" : String(access?.subscription_status || "free");

  async function refreshAccess() {
    if (!organizationId) return;
    const access = await fetchWorkspaceAccess(
      getSupabaseBrowserClient(),
      organizationId
    );
    onAccessChanged?.(access);
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("billing") !== "success") return;

    const timer = window.setTimeout(() => {
      refreshAccess().catch(() => {});
      window.history.replaceState({}, "", "/app");
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [organizationId]);

  async function startTrial() {
    if (!organizationId || busy) return;

    setBusy("trial");
    setError("");

    try {
      const access = await startWorkspaceTrial(
        getSupabaseBrowserClient(),
        organizationId
      );
      onAccessChanged?.(access);
    } catch (e) {
      setError(e?.message || "Could not start the trial.");
    } finally {
      setBusy("");
    }
  }

  async function beginCheckout(plan) {
    if (!organizationId || busy || isolatedStaging) return;

    setBusy(plan);
    setError("");

    try {
      const url = await createBillingCheckout(
        getSupabaseBrowserClient(),
        {
          organizationId,
          plan,
          interval: cycle,
        }
      );

      window.location.assign(url);
    } catch (e) {
      setError(e?.message || "Could not start Stripe Checkout.");
      setBusy("");
    }
  }

  async function openPortal() {
    if (!organizationId || busy || isolatedStaging) return;

    setBusy("portal");
    setError("");

    try {
      const url = await createBillingPortal(
        getSupabaseBrowserClient(),
        organizationId
      );

      window.location.assign(url);
    } catch (e) {
      setError(e?.message || "Could not open the billing portal.");
      setBusy("");
    }
  }



  const hasStripeSubscription = Boolean(access?.has_stripe_subscription);
  const manualActiveAccess = status === "active" && !hasStripeSubscription;

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="page-kicker">ACCOUNT</span>
          <h1>Plans & billing</h1>
          <p>Secure subscriptions powered by Stripe.</p>
        </div>

        <div className="page-actions">
          {hasStripeSubscription && !platformAdmin && !isolatedStaging && (
            <button className="btn ghost" disabled={Boolean(busy)} onClick={openPortal}>
              {busy === "portal" ? "Opening…" : "Manage subscription"}
            </button>
          )}
        </div>
      </div>

      {isolatedStaging && <div className="mx3-staging-notice" role="status"><b>Non-production billing preview</b><span>Plan comparison and trial controls are available. Stripe checkout and customer portal are intentionally disabled until an isolated test-mode payment integration is configured.</span></div>}
      <section className="saas-current-plan">
        <div>
          <span>CURRENT ACCESS</span>
          <h2>{platformAdmin ? "Platform Owner" : `${planLabel(effectivePlan)} plan`}</h2>
          <p>
            {status === "trialing"
              ? `Premium trial · ${trialDays} day${trialDays === 1 ? "" : "s"} remaining`
              : status === "active"
                ? (manualActiveAccess ? "Plan access enabled by administrator" : "Stripe subscription active")
                : status === "past_due"
                  ? "Payment requires attention"
                  : "Free workspace"}
          </p>
        </div>

        {status === "trialing" && (
          <div className="saas-trial-counter">
            <strong>{trialDays}</strong>
            <span>days left</span>
            <small>Ends {dateLabel(access?.trial_ends_at)}</small>
          </div>
        )}
      </section>

      <div className="saas-cycle-switch">
        <button type="button" aria-pressed={cycle==="month"} className={cycle === "month" ? "active" : ""} onClick={() => setCycle("month")}>
          Monthly
        </button>
        <button type="button" aria-pressed={cycle==="year"} className={cycle === "year" ? "active" : ""} onClick={() => setCycle("year")}>
          Annual
        </button>
      </div>

      {error && <div className="saas-error">{error}</div>}

      <div className="saas-billing-grid">
        {PLAN_CATALOG.map((plan) => {
          const active = effectivePlan === plan.key && (status === "active" || status === "free");
          const amount = formatPlanPrice(plan, cycle);
          const period = cycle === "year" ? "/year" : "/month";

          return (
            <article key={plan.key} className={(plan.key === "business" ? "recommended " : "")+(active?"mx3-current-tier":"")}>
              {plan.key === "business" && <span className="saas-recommended">MOST POPULAR</span>}
              <h3>{plan.name}</h3>
              <strong>{amount}<small>{plan.key === "free" ? "" : period}</small></strong>
              <p>{plan.description}</p>
              <ul>{plan.features.map((feature) => <li key={feature}>✓ {feature}</li>)}</ul>

              {active&&<span className="mx3-current-label">Current access</span>}
              {platformAdmin ? (
                <button className="saas-secondary wide" disabled>Owner access</button>
              ) : active ? (
                <button className="saas-secondary wide" disabled>Current plan</button>
              ) : plan.key === "free" ? (
                <button className="saas-secondary wide" disabled>Free access</button>
              ) : isolatedStaging ? (
                <button className="saas-secondary wide" disabled>Checkout unavailable in Preview</button>
              ) : hasStripeSubscription ? (
                <button className="saas-primary wide" disabled={Boolean(busy)} onClick={openPortal}>
                  Manage in Stripe
                </button>
              ) : (
                <button
                  className="saas-primary wide"
                  disabled={Boolean(busy)}
                  onClick={() => beginCheckout(plan.key)}
                >
                  {busy === plan.key ? "Opening Stripe…" : `Choose ${plan.name}`}
                </button>
              )}
            </article>
          );
        })}
      </div>
      <p className="saas-vat-note">All prices are in GBP. We’re not VAT registered, so no VAT is added.</p>

      {!platformAdmin && status === "free" && !access?.trial_started_at && (
        <div className="saas-billing-note">
          <b>Not ready to subscribe?</b>
          <p>You can still unlock the full platform for 30 days with no card required.</p>
          <button className="saas-secondary" disabled={Boolean(busy)} onClick={startTrial}>
            {busy === "trial" ? "Starting…" : "Start 30-Day Trial"}
          </button>
        </div>
      )}

      <div className="saas-billing-note">
        <b>{isolatedStaging?"Payment testing":"Live Stripe catalogue"}</b>
        <p>
          {isolatedStaging?"No live payment requests are sent from this preview. A separate Stripe test environment is required to validate payments.":"MetrixIQ uses the configured Stripe Starter, Professional and Business products. Checkout is hosted securely by Stripe."}
        </p>
      </div>

      <SaasStyles />
    </>
  );
}


