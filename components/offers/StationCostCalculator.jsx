"use client";

import { useState } from "react";
import { PER_STATION_MONTHLY, stationCostComparison } from "../../lib/config/marketing";

const gbp = (n) => "£" + Math.round(n).toLocaleString("en-GB");

export default function StationCostCalculator({ flat = 149, planName = "Professional" }) {
  const [stations, setStations] = useState(3);
  const c = stationCostComparison(stations, { flat });
  return (
    <div className="mx-offer-calc" aria-live="polite">
      <label>
        <span>How many stations do you run?</span>
        <span className="mx-offer-calc-input">
          <button type="button" aria-label="One station fewer" onClick={() => setStations(Math.max(1, c.stations - 1))}>−</button>
          <input type="number" min="1" max="50" inputMode="numeric" value={stations} aria-label="Number of stations"
            onChange={(e) => setStations(e.target.value)} onBlur={() => setStations(c.stations)} />
          <button type="button" aria-label="One more station" onClick={() => setStations(Math.min(50, c.stations + 1))}>+</button>
        </span>
      </label>
      <div className="mx-offer-calc-rows">
        <div><span>Tools that charge per station</span><b>{gbp(c.perStationLow)} – {gbp(c.perStationHigh)}</b><small>a month</small></div>
        <div className="ours"><span>MetrixIQ {planName}, all {c.stations} station{c.stations === 1 ? "" : "s"}</span><b>{gbp(c.flat)}</b><small>a month</small></div>
      </div>
      <p className="mx-offer-calc-save">
        {c.saveHigh > 0
          ? <>You could save <b>{c.saveLow > 0 ? `${gbp(c.saveLow)} – ` : "up to "}{gbp(c.saveHigh)}</b> a month.</>
          : <>One price for your whole company, however many stations you add.</>}
      </p>
      <small className="mx-offer-calc-note">Per-station prices are based on other DSP tools&apos; published UK prices in December 2026 (about {gbp(PER_STATION_MONTHLY.low)} to {gbp(PER_STATION_MONTHLY.high)} a month per station). Check their websites for current prices.</small>
    </div>
  );
}
