import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MAPLIBRE_INJECT_CHUNK, appendPayloadScript, payloadChunks } from "./maplibreInject";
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
  assert.match(src, /blobSrc/);
  assert.match(src, /style\.load/);
  assert.match(src, /WorkerGlobalScope/);
  assert.doesNotMatch(src, /fetch\(String\(url\)\)/);
});

test("compiled WebView HTML embeds compact land, skips attribution, and stays under Binder", () => {
  assert.ok(Buffer.byteLength(MAPLIBRE_HTML) < 250_000, Buffer.byteLength(MAPLIBRE_HTML).toString());
  assert.match(MAPLIBRE_HTML, /__CR_LAND_PACK/);
  assert.match(MAPLIBRE_HTML, /crDecodeLand/);
  assert.match(MAPLIBRE_HTML, /attributionControl: false/);
  assert.doesNotMatch(MAPLIBRE_HTML, /AttributionControl/);
  assert.match(MAPLIBRE_HTML, /localIdeographFontFamily/);
  assert.match(MAPLIBRE_HTML, /crJapanCamera/);
  assert.match(MAPLIBRE_HTML, /"url":"https:\/\/tiles\.openfreemap\.org\/planet"/);
  assert.match(MAPLIBRE_HTML, /"maxzoom":14/);
  assert.match(MAPLIBRE_HTML, /"#16a34a"/);
  assert.match(MAPLIBRE_HTML, /"#7c3aed"/);
  assert.match(MAPLIBRE_HTML, /"#dc2626"/);
  assert.match(MAPLIBRE_HTML, /"#ea580c"/);
  assert.match(MAPLIBRE_HTML, /"#d97706"/);
  assert.match(MAPLIBRE_HTML, /"#92400e"/);
  assert.match(MAPLIBRE_HTML, /"#b91c1c"/);
  assert.match(MAPLIBRE_HTML, /ensureIcons\(\[\]\)/);
  assert.match(MAPLIBRE_HTML, /for \(var t in ISSUE_COLORS\) byType\[t\] = ISSUE_COLORS\[t\]/);
  assert.doesNotMatch(MAPLIBRE_HTML, /stroke="#1a1a1a"/);
  assert.doesNotMatch(MAPLIBRE_HTML, /id="cr-boot"/);
  assert.doesNotMatch(MAPLIBRE_HTML, /hideBootPreview/);
  assert.match(MAPLIBRE_HTML, /#232227/);
  assert.match(MAPLIBRE_HTML, /"cr-admin-macro"/);
  assert.match(MAPLIBRE_HTML, /"cr-admin-prefecture"/);
  assert.match(MAPLIBRE_HTML, /"cr-admin-municipality"/);
  assert.match(MAPLIBRE_HTML, /\[3.5,4.5\]/);
  assert.match(MAPLIBRE_HTML, /src\.maxzoom = 14/);
  assert.match(MAPLIBRE_HTML, /getClusterExpansionZoom/);
  assert.match(MAPLIBRE_HTML, /props\.cluster/);
  assert.match(src, /getClusterExpansionZoom/);
  assert.match(MAPLIBRE_HTML, /crJapanMaxBounds/);
  assert.match(MAPLIBRE_HTML, /minZoom: boot\.zoom/);
  assert.doesNotMatch(MAPLIBRE_HTML, /planet\/\{z\}\/\{x\}\/\{y\}\.pbf/);
  assert.match(MAPLIBRE_HTML, /style\.load/);
  assert.doesNotMatch(MAPLIBRE_HTML, /fetch\(String\(url\)\)/);
  assert.match(MAPLIBRE_HTML, /map\.on\("zoom"/);
  assert.match(MAPLIBRE_HTML, /map\.on\("zoomend"/);
  assert.match(src, /Math\.abs\(zoom - lastLiveZoom\) < 1e-3/);
  assert.doesNotMatch(src, /map\.on\("move", function\(\) \{\s*if \(liveRaf\)/);
  assert.match(src, /leavingStreet/);
  assert.match(src, /setFc\(SOURCE_IDS\.dots/);
  assert.doesNotMatch(src, /setFc\(SOURCE_IDS\.heat[,)]/);
  assert.match(MAPLIBRE_HTML, /requestAnimationFrame/);
  assert.match(MAPLIBRE_HTML, /__CR_EVAL_SHEET/);
  assert.match(MAPLIBRE_HTML, /function evaluateSheetFromPayload\(/);
  assert.doesNotMatch(MAPLIBRE_HTML, /\[bytecode\]/);
  assert.doesNotMatch(src, /evaluateSheetFromPayload\.toString\(/);
  assert.match(MAPLIBRE_HTML, /setLivePayload/);
  assert.match(MAPLIBRE_HTML, /setHeatMesh/);
  assert.match(MAPLIBRE_HTML, /setHeatCounts/);
  assert.match(MAPLIBRE_HTML, /setFeatureState/);
  assert.match(MAPLIBRE_HTML, /removeFeatureState/);
  assert.match(MAPLIBRE_HTML, /muniReady/);
  assert.match(MAPLIBRE_HTML, /coalesce/);
  assert.match(MAPLIBRE_HTML, /flushHeatCounts/);
  assert.match(MAPLIBRE_HTML, /heatMacro/);
  assert.match(MAPLIBRE_HTML, /heatPrefecture/);
  assert.match(MAPLIBRE_HTML, /withHeatStrokes/);
  assert.match(MAPLIBRE_HTML, /macro-painted/);
  assert.match(MAPLIBRE_HTML, /user-zooming/);
  assert.doesNotMatch(MAPLIBRE_HTML, /"visibility"\s*:\s*"none"/);
  assert.doesNotMatch(src, /visibility:\s*['"]none['"]/);
});

test("payloadChunks stay under the Android Binder limit", () => {
  const chunks = payloadChunks("abcdefghij", 3);
  assert.deepEqual(chunks, ["abc", "def", "ghi", "j"]);
  const script = appendPayloadScript("__CR_ML_SRC", 'foo"bar');
  assert.match(script, /window\.__CR_ML_SRC=/);
  assert.match(script, /foo\\"bar/);
  assert.ok(MAPLIBRE_INJECT_CHUNK >= 350_000 && MAPLIBRE_INJECT_CHUNK <= 450_000);
  assert.ok(payloadChunks("x".repeat(1_060_000)).length <= 4);
});
