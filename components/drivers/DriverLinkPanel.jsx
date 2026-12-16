"use client";

import { useEffect, useState } from "react";
import {
  createDriverLink,
  driverLinkMessage,
  driverLinkUrl,
  expiryLabel,
  fetchDriverLink,
  seenLabel,
  turnOffDriverLink,
} from "../../lib/driverLinks/client";

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(value); return true; } catch {}
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(field);
  return ok;
}

// Personal scorecard link for one driver: create it, send it by WhatsApp or
// SMS, see whether the driver opened it, replace it or turn it off.
export default function DriverLinkPanel({ organizationId, driverId, driverName, site = "", onInsert, onChange }) {
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState("load");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmOff, setConfirmOff] = useState(false);

  useEffect(() => {
    let live = true;
    setLink(null); setError(""); setNotice(""); setConfirmOff(false);
    if (!organizationId || !driverId) { setBusy(""); return undefined; }
    setBusy("load");
    fetchDriverLink(organizationId, driverId)
      .then((value) => { if (live) setLink(value); })
      .catch((e) => { if (live) setError(e.message); })
      .finally(() => { if (live) setBusy(""); });
    return () => { live = false; };
  }, [organizationId, driverId]);

  async function run(kind, action, message) {
    setBusy(kind); setError(""); setNotice(""); setConfirmOff(false);
    try {
      const value = await action();
      setLink(value);
      onChange?.(driverId, value);
      if (message) setNotice(message);
      return value;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy("");
    }
  }

  const expired = Boolean(link?.active && link.expired);
  const url = expired ? "" : driverLinkUrl(link);
  const message = url ? driverLinkMessage(driverName, url) : "";
  const seen = Boolean(link?.lastViewedAt);
  // The link shows one station's scorecard. A link made for another station
  // (or before links had a station) must be replaced before it is sent from here.
  const otherStation = Boolean(site && link?.active && !expired && (link.site || "") !== site);

  return <section className="driver-link-panel" aria-label="Personal scorecard link">
    <div className="driver-link-head">
      <div>
        <h3>Personal scorecard link</h3>
        <p>The driver opens their own scorecards on their phone. No login needed. Each link works for 24 hours.</p>
      </div>
      {link?.active && <span className={"driver-link-seen" + (seen ? " seen" : "")}>{seen ? "✓ " : ""}{seenLabel(link)}</span>}
    </div>

    {busy === "load" ? <p className="driver-link-muted">Loading…</p> : !link?.active || expired || otherStation ? <div className="driver-link-actions">
      {expired && <p className="driver-link-muted">The last link expired 24 hours after it was made. Create a new one to send.</p>}
      {otherStation && <p className="driver-link-muted">The current link shows {link.site ? "the " + link.site : "another station's"} scorecard. Create a link for {site} to send this scorecard; the old link stops working.</p>}
      <button type="button" className="btn primary compact" disabled={Boolean(busy)} onClick={() => run("create", () => createDriverLink(organizationId, driverId, expired || otherStation, site), "Link created. It works for 24 hours. Send it to the driver.")}>{otherStation ? "Create " + site + " link" : expired ? "Create new link" : "Create link"}</button>
    </div> : <>
      {link.site && <p className="driver-link-muted">Shows the {link.site} scorecard.</p>}
      <input className="driver-link-url" readOnly value={url} aria-label="Driver scorecard link" onFocus={(e) => e.target.select()} />
      <p className="driver-link-muted">{expiryLabel(link)}</p>
      <div className="driver-link-actions">
        <a className="btn primary compact" href={"https://wa.me/?text=" + encodeURIComponent(message)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a className="btn ghost compact" href={"sms:?&body=" + encodeURIComponent(message)}>SMS</a>
        <button type="button" className="btn ghost compact" onClick={async () => setNotice((await copyText(message)) ? "Message with link copied." : "Copy is blocked. Select the link and copy it.")}>Copy message</button>
        {onInsert && <button type="button" className="btn ghost compact" onClick={() => onInsert(url)}>Add to message</button>}
      </div>
      <div className="driver-link-actions secondary">
        <button type="button" className="driver-link-text" disabled={Boolean(busy)} onClick={() => run("renew", () => createDriverLink(organizationId, driverId, true, site), "New link created. It works for 24 hours; the old link no longer works.")}>New link</button>
        <button type="button" className="driver-link-text danger" disabled={Boolean(busy)} onClick={() => {
          if (!confirmOff) { setConfirmOff(true); return; }
          run("off", () => turnOffDriverLink(organizationId, driverId), "Link turned off. The driver can no longer open it.");
        }}>{confirmOff ? "Click again to turn off" : "Turn off link"}</button>
      </div>
    </>}
    {error && <p className="driver-link-error" role="alert">{error}</p>}
    {notice && <p className="driver-link-notice" role="status">{notice}</p>}
  </section>;
}
