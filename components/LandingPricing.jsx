"use client";

import { useState } from "react";
import { LandingAuthTrigger } from "./LandingAuth";
import { PLAN_CATALOG, formatPlanPrice } from "../lib/config/plans";

const icons = {
  free: "◇",
  pro: "▥",
  business: "↗",
  full: "♟",
};

export default function LandingPricing() {
  const [cycle, setCycle] = useState("month");

  return (
    <section id="pricing" className="mk-home-pricing" aria-labelledby="homepage-pricing-title">
      <div className="mk-home-pricing-head">
        <div>
          <span>TRANSPARENT PRICING</span>
          <h2 id="homepage-pricing-title">Simple pricing for every operation</h2>
          <p>Every new account gets 30 days of full access, free and with no card. After that, keep using the Free plan for as long as you like, or choose a paid plan. Upgrade, downgrade or cancel anytime.</p>
        </div>
        <div className="mk-home-pricing-controls">
          <div className="mk-home-cycle" aria-label="Billing cycle">
            <button type="button" className={cycle === "month" ? "active" : ""} onClick={() => setCycle("month")}>Monthly</button>
            <button type="button" className={cycle === "year" ? "active" : ""} onClick={() => setCycle("year")}>Annual</button>
          </div>
          <span className="mk-home-save">◇ <b>Save up to 38%</b> with annual billing</span>
        </div>
      </div>

      <p className="mk-swipe-hint" aria-hidden="true">Swipe to see all {PLAN_CATALOG.length} plans <b>→</b></p>
      <div className="mk-home-plan-grid">
        {PLAN_CATALOG.map((plan) => {
          const featured = plan.key === "business";
          const paid = plan.key !== "free";
          const href = paid
            ? `/login?mode=register&plan=${encodeURIComponent(plan.key)}`
            : "/login?mode=register";
          return (
            <article key={plan.key} className={featured ? "featured" : ""}>
              {featured && <span className="mk-home-popular">MOST POPULAR</span>}
              <div className="mk-home-plan-title">
                <i>{icons[plan.key] || "◇"}</i>
                <div><h3>{plan.name}</h3><p>{plan.description}</p></div>
              </div>
              <div className="mk-home-plan-price">
                <strong>{formatPlanPrice(plan, cycle)}</strong>
                <span>{paid ? (cycle === "year" ? "/year" : "/month") : "/month"}</span>
              </div>
              <ul>
                {plan.features.map((feature) => <li key={feature}><b>✓</b>{feature}</li>)}
              </ul>
              <LandingAuthTrigger
                className={featured ? "primary" : ""}
                mode="register"
                intent={paid ? "plan" : ""}
                plan={paid ? plan.key : ""}
                interval={cycle}
                fallbackHref={href}
                ctaLocation="homepage_pricing"
              >
                {plan.key === "free" ? "Start free" : `Choose ${plan.name}`}
              </LandingAuthTrigger>
            </article>
          );
        })}
      </div>
      <p className="mk-home-vat-note">All prices are in GBP. We’re not VAT registered, so no VAT is added. Unlimited drivers and stations on every plan. <a href="/pricing#whats-included">See what each plan includes</a></p>
    </section>
  );
}
