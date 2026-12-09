import Link from "next/link";
import StationCostCalculator from "./StationCostCalculator";
import { FOUNDING_OFFER, MONEY_BACK_DAYS, SWITCH_OFFER, offerLive } from "../../lib/config/marketing";
import { PLAN_CATALOG, TRIAL_DAYS, formatPlanPrice } from "../../lib/config/plans";
import "./offers.css";

// Why choose MetrixIQ over per-station tools: trial, guarantee, free setup,
// founding and switching offers, and the station cost calculator.
export default function PricingOffers({ id = "offers" }) {
  const professional = PLAN_CATALOG.find((plan) => plan.key === "business");
  const flat = (professional?.monthlyPence || 14900) / 100;
  const founding = offerLive(FOUNDING_OFFER);
  const switching = offerLive(SWITCH_OFFER);
  return (
    <section className="mx-offers" id={id} aria-labelledby={`${id}-title`}>
      <div className="mx-offers-head">
        <span>MORE THAN OTHER DSP TOOLS</span>
        <h2 id={`${id}-title`}>Try it properly, with nothing to lose</h2>
      </div>

      <ul className="mx-offers-promises">
        <li><b>{TRIAL_DAYS}-day free trial</b><span>Every feature, no card needed.</span></li>
        <li><b>{MONEY_BACK_DAYS}-day money-back guarantee</b><span>Not right for you? Ask within {MONEY_BACK_DAYS} days of your first payment and we refund it in full.</span></li>
        <li><b>Free setup, done for you</b><span>Send us your last 4 weeks of Amazon reports and we load them, so your dashboards are full on day one.</span></li>
        <li><b>One price per company</b><span>Unlimited stations and drivers. Others charge for every station.</span></li>
      </ul>

      {(founding || switching) && (
        <div className="mx-offers-deals">
          {founding && (
            <article>
              <em>FOUNDING CUSTOMERS · FIRST {FOUNDING_OFFER.spots} COMPANIES</em>
              <h3>{FOUNDING_OFFER.percentOff}% off your first {FOUNDING_OFFER.months} months</h3>
              <p>And your price stays the same for as long as you stay subscribed, even if our prices go up.</p>
              <p className="code">Use code <b>{FOUNDING_OFFER.code}</b> at checkout.</p>
            </article>
          )}
          {switching && (
            <article>
              <em>MOVING FROM ANOTHER TOOL?</em>
              <h3>{SWITCH_OFFER.freeMonths} months free</h3>
              <p>Switch from your current scorecard or DSP tool and we move your reports across for you.</p>
              <p className="code">Use code <b>{SWITCH_OFFER.code}</b> at checkout.</p>
            </article>
          )}
        </div>
      )}

      <div className="mx-offers-compare">
        <div>
          <h3>Pay per company, not per station</h3>
          <p>Most DSP tools charge for every station. MetrixIQ {professional?.name || "Professional"} is {formatPlanPrice(professional || { monthlyPence: 14900 }, "month")} a month for your whole company, with unlimited stations and drivers.</p>
          <Link prefetch={false} className="mx-offers-setup" href="/contact#setup">Ask for your free setup →</Link>
        </div>
        <StationCostCalculator flat={flat} planName={professional?.name || "Professional"} />
      </div>
    </section>
  );
}
