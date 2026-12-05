import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IMPORT_GUIDES } from "../lib/config/importGuides.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const resources = read("lib/seo/resources.js");

test("every Import Center guide link points to a published guide", () => {
  assert.ok(IMPORT_GUIDES.length >= 8);
  for (const guide of IMPORT_GUIDES) {
    assert.ok(resources.includes(`path: "${guide.path}"`), "Missing guide " + guide.path);
  }
  assert.match(read("components/imports/ImportCenterV2.jsx"), /How do I get these reports\?/);
});

test("guides and DSP articles are listed on the resources hub", () => {
  const hub = read("app/resources/page.jsx");
  assert.match(hub, /IMPORT_GUIDE_LIST\.map/);
  assert.match(hub, /DSP_ARTICLE_LIST\.map/);
  assert.equal((resources.match(/kind: "import-guide"/g) || []).length, 8);
  assert.ok((resources.match(/kind: "dsp-article"/g) || []).length >= 5);
  assert.match(read("components/ResourceArticle.jsx"), /resource-steps/);
});

test("the CDF guide explains that only the Import Center CDF report feeds the heatmap", () => {
  assert.match(resources, /Files uploaded on the Concessions page do not change the heatmap/);
});

test("homepage hero keeps the Amazon photo but serves it optimised through next/image", () => {
  const landing = read("components/Landing.jsx");
  const config = read("next.config.mjs");
  assert.match(landing, /import Image from "next\/image"/);
  assert.match(landing, /<Image\s+className="mk-hero-photo"/);
  assert.match(landing, /sizes="100vw"/);
  assert.match(config, /hostname: "assets\.aboutamazon\.com"/);
});
