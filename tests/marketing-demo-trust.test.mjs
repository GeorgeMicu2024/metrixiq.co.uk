import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { demoHref, publishedTestimonials, videoEmbedUrl, videoFileUrl } from "../lib/config/marketing.js";

const read = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("demo button goes to the contact page until a booking link is set", () => {
  assert.equal(demoHref(), "/contact#demo");
  assert.ok(read("app/contact/page.jsx").includes('id="demo"'));
  assert.ok(read("components/Landing.jsx").includes("Book a 15-min demo"));
});

test("video link becomes a no-cookie YouTube embed and rejects anything else", () => {
  assert.equal(videoEmbedUrl("https://youtu.be/dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(videoEmbedUrl("https://evil.example/watch?v=dQw4w9WgXcQ"), "");
  assert.equal(videoEmbedUrl(""), "");
  assert.ok(read("next.config.mjs").includes("frame-src 'self' https://www.youtube-nocookie.com"));
});

test("empty or incomplete testimonials stay hidden", () => {
  assert.deepEqual(publishedTestimonials(), []);
  assert.deepEqual(publishedTestimonials([{ quote: "", name: "A" }, { quote: "Good", name: "" }]), []);
  assert.equal(publishedTestimonials([{ quote: "Good", name: "A" }]).length, 1);
});

test("product video can be a file served by the site", () => {
  assert.equal(videoFileUrl("/videos/metrixiq-tour.mp4"), "/videos/metrixiq-tour.mp4");
  assert.equal(videoFileUrl("https://evil.example/x.mp4"), "");
  assert.equal(videoFileUrl("/videos/../secret.mp4"), "");
  assert.equal(videoFileUrl(""), "");
  assert.equal(videoEmbedUrl("/videos/metrixiq-tour.mp4"), "");
});
