import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { appendPayloadScript, payloadChunks } from "./maplibreInject";
import { MAPLIBRE_HTML } from "./maplibreWebViewHtml";

const htmlFile = join(dirname(fileURLToPath(import.meta.url)), "maplibreWebViewHtml.ts");
const src = readFileSync(htmlFile, "utf8");

test("MapLibre WebView HTML is a small shell that posts errors and WebGL fallback", () => {
  assert.ok(
    Buffer.byteLength(src) < 80_000,
    "bootstrap source must stay far under Android Binder limits",
  );
  assert.doesNotMatch(src, /from "\.\/maplibreJs"/);
  assert.doesNotMatch(src, /japanLandGeoJSON/);
  assert.doesNotMatch(src, /setWorkerCount\(0\)/);
  assert.match(src, /webgl-unavailable/);
  assert.match(src, /getContext\("webgl2"\)/);
  assert.match(src, /unhandledrejection/);
  assert.match(src, /main-thread shim/);
  assert.match(src, /setWorkerCount\(1\)/);
  assert.match(src, /__CR_START/);
});

test("compiled WebView HTML embeds compact land, skips attribution, and stays under Binder", () => {
  assert.ok(Buffer.byteLength(MAPLIBRE_HTML) < 250_000, Buffer.byteLength(MAPLIBRE_HTML).toString());
  assert.match(MAPLIBRE_HTML, /__CR_LAND_PACK/);
  assert.match(MAPLIBRE_HTML, /crDecodeLand/);
  assert.match(MAPLIBRE_HTML, /attributionControl: false/);
  assert.doesNotMatch(MAPLIBRE_HTML, /AttributionControl/);
  assert.match(MAPLIBRE_HTML, /localIdeographFontFamily/);
  assert.match(MAPLIBRE_HTML, /crJapanCamera/);
});

test("payloadChunks stay under the Android Binder limit", () => {
  const chunks = payloadChunks("abcdefghij", 3);
  assert.deepEqual(chunks, ["abc", "def", "ghi", "j"]);
  const script = appendPayloadScript("__CR_ML_SRC", 'foo"bar');
  assert.match(script, /window\.__CR_ML_SRC=/);
  assert.match(script, /foo\\"bar/);
});
