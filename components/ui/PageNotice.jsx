"use client";
import { useEffect, useState } from "react";

// In-page replacement for the browser's alert() pop-up. Any component can call
// showNotice("text") or showNotice("text", "success"); <PageNotices /> (rendered
// once in the app shell) shows the messages without blocking the page.
const EVENT = "metrixiq:notice";
let nextId = 1;

export function showNotice(message, tone) {
  if (typeof window === "undefined") return;
  const text = String(message || "").trim();
  if (!text) return;
  const resolved = tone || (/^(could not|no |import stopped|route plan mismatch|some |upload |generate |dcsl header|wave \d+ is not)/i.test(text) ? "error" : "info");
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { id: nextId++, text, tone: resolved } }));
}

export default function PageNotices() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const timers = new Map();
    const dismiss = (id) => {
      clearTimeout(timers.get(id));
      timers.delete(id);
      setItems((current) => current.filter((item) => item.id !== id));
    };
    const onNotice = (event) => {
      const item = event.detail;
      setItems((current) => [...current.filter((x) => x.text !== item.text), item].slice(-3));
      // Errors stay until closed; other messages fade after a while.
      if (item.tone !== "error") timers.set(item.id, setTimeout(() => dismiss(item.id), 9000));
    };
    window.addEventListener(EVENT, onNotice);
    window.__metrixiqDismissNotice = dismiss;
    return () => {
      window.removeEventListener(EVENT, onNotice);
      timers.forEach(clearTimeout);
      delete window.__metrixiqDismissNotice;
    };
  }, []);
  if (!items.length) return null;
  return (
    <div className="page-notices" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={"page-notice " + item.tone} role={item.tone === "error" ? "alert" : "status"}>
          <span className="page-notice-icon" aria-hidden="true">{item.tone === "error" ? "!" : item.tone === "success" ? "✓" : "i"}</span>
          <p>{item.text}</p>
          <button type="button" aria-label="Close message" onClick={() => window.__metrixiqDismissNotice?.(item.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
