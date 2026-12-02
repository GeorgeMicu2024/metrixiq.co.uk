import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const view = readFileSync(new URL("../components/feedback/DriverFeedbackView.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/driver-feedback.css", import.meta.url), "utf8");

test("mobile feedback remains responsive and has direct preview and return navigation", () => {
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(css, /\.feedback-driver-trid\{display:none\}/);
  assert.match(view, /feedback-preview-trid">TRID:/);
  assert.match(view, /revealMobilePanel\(previewRef\)/);
  assert.match(view, /revealMobilePanel\(listRef\)/);
  assert.match(view, /prefers-reduced-motion: reduce/);
});
test("copy status is set after successful clipboard write and existing actions remain", () => {
  assert.match(view, /await copyToClipboard\(message\);[\s\S]*?if \(key\) setCopiedKeys/);
  assert.match(view, /copiedKeys\.has\(rowKey\)/);
  assert.match(view, /onClick=\{downloadMessages\}/);
  assert.match(view, /aria-label="Edit individual feedback message"/);
  assert.match(view, /Reset text/);
  assert.match(view, /Open WhatsApp/);
  assert.match(view, /Name, TRID or rank/);
});
