import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const files = ["app", "lib"].flatMap((dir) =>
  readdirSync(dir, { recursive: true }).filter((f) => /\.(js|jsx|mjs)$/.test(f)).map((f) => dir + "/" + f));

test("Supabase rpc builders have no catch(), so it must not be chained", () => {
  const client = createClient("http://127.0.0.1:9", "test", { auth: { persistSession: false } });
  assert.equal(typeof client.rpc("x").catch, "undefined");
  const bad = files.filter((f) => /\.rpc\("[^"]+"(?:,\s*\{(?:(?!\n\s*\}\)).)*?\n?\s*\})?\)\.catch\(/s.test(readFileSync(f, "utf8")));
  assert.deepEqual(bad, []);
});
