import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "maplibreWebViewHtml.ts"), "utf8");

test("MapLibre WebView HTML posts webgl-unavailable when WebGL is missing", () => {
  assert.match(src, /webgl-unavailable/);
  assert.match(src, /getContext\("webgl2"\)/);
  assert.match(src, /setWorkerCount\(0\)/);
});
