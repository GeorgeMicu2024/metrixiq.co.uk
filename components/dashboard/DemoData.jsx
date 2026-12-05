"use client";
import { useState } from "react";

function useAction(action) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err?.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, start };
}

// Shown on Home in a new, empty workspace.
export function DemoDataOffer({ onLoad }) {
  const { busy, error, start } = useAction(onLoad);
  return (
    <section className="mx-demo-offer" aria-label="Sample data">
      <div>
        <b>Want to look around first?</b>
        <small>Fill this workspace with sample data: 24 drivers, 6 weeks of scorecards and customer feedback. You can remove it with one click.</small>
        {error && <small className="mx-demo-error" role="alert">{error}</small>}
      </div>
      <button type="button" onClick={start} disabled={busy}>{busy ? "Loading sample data…" : "Load sample data"}</button>
      <style>{`
        .mx-demo-offer{display:flex;align-items:center;gap:16px;background:linear-gradient(90deg,#eef5ff,#f3fbff);border:1px dashed #9dbcf0;border-radius:14px;padding:14px 18px;margin:0 0 16px;color:#10263a}
        .mx-demo-offer>div{flex:1;min-width:0}
        .mx-demo-offer b{display:block;font-size:15px}
        .mx-demo-offer small{display:block;font-size:12px;color:#4d6176;margin-top:3px}
        .mx-demo-offer .mx-demo-error{color:#b42318}
        .mx-demo-offer button{flex:0 0 auto;background:#10263a;color:#fff;border:0;border-radius:8px;padding:10px 14px;font-size:13px;font-weight:700;cursor:pointer}
        .mx-demo-offer button:disabled{opacity:.7;cursor:progress}
        @media(max-width:640px){.mx-demo-offer{flex-direction:column;align-items:stretch}}
      `}</style>
    </section>
  );
}

// Shown at the top of every page while sample data is in the workspace.
export function DemoDataBanner({ canRemove, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const { busy, error, start } = useAction(onRemove);
  return (
    <div className="mx-demo-banner" role="status">
      <span className="mx-demo-pill">SAMPLE DATA</span>
      <p>You are looking at sample data (station DEM1). It is not real. {canRemove ? "Remove it before you import your own reports." : "Ask the workspace owner to remove it."}</p>
      {canRemove && !confirming && <button type="button" onClick={() => setConfirming(true)}>Remove sample data</button>}
      {canRemove && confirming && (
        <span className="mx-demo-confirm">
          <button type="button" className="danger" onClick={start} disabled={busy}>{busy ? "Removing…" : "Yes, remove it"}</button>
          {!busy && <button type="button" className="ghost" onClick={() => setConfirming(false)}>Cancel</button>}
        </span>
      )}
      {error && <small role="alert">{error}</small>}
      <style>{`
        .mx-demo-banner{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;background:#fff8e6;border:1px solid #f3cf72;border-radius:12px;padding:10px 14px;margin:0 0 14px;color:#4a3500;font-size:13px}
        .mx-demo-banner p{flex:1;min-width:220px;margin:0}
        .mx-demo-pill{background:#f5b400;color:#2b1f00;border-radius:99px;padding:3px 9px;font-size:10px;font-weight:900;letter-spacing:.08em}
        .mx-demo-banner button{background:#4a3500;color:#fff;border:0;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer}
        .mx-demo-banner button.danger{background:#b42318}
        .mx-demo-banner button.ghost{background:none;color:#4a3500;text-decoration:underline}
        .mx-demo-banner button:disabled{opacity:.7;cursor:progress}
        .mx-demo-confirm{display:flex;gap:6px}
        .mx-demo-banner small{flex-basis:100%;color:#b42318}
      `}</style>
    </div>
  );
}
