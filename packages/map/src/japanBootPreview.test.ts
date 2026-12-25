import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JAPAN_BOOT_LAND_COLOR,
  JAPAN_BOOT_STORAGE_KEY,
  bootMacroFillById,
  japanBootPreviewCss,
  japanBootPreviewHtml,
  japanBootSvgMarkup,
} from "./japanBootPreview";
import { MACRO_REGIONS } from "./regions/macroRegions";

test("boot SVG has a path per macro region and no disc chrome", () => {
  const svg = japanBootSvgMarkup();
  assert.match(svg, /^<svg /);
  assert.match(svg, new RegExp(`fill="${JAPAN_BOOT_LAND_COLOR}"`));
  assert.equal(JAPAN_BOOT_LAND_COLOR, "#232227");
  for (const region of MACRO_REGIONS) {
    assert.match(svg, new RegExp(`data-region="${region.code}"`));
  }
  assert.ok(svg.length < 18_000, `boot svg ${svg.length}`);
  assert.doesNotMatch(svg, /stroke=/);
});

test("boot preview HTML paints from cache and exposes a tint hook", () => {
  const html = japanBootPreviewHtml();
  assert.match(html, /id="cr-boot"/);
  assert.match(html, /__CR_SET_BOOT_HEAT/);
  assert.match(html, new RegExp(JAPAN_BOOT_STORAGE_KEY.replace(/\./g, "\\.")));
  assert.match(japanBootPreviewCss(), /#cr-boot/);
  assert.match(japanBootPreviewCss(), /108px 16px 56px 16px/);
});

test("bootMacroFillById keeps loaded macro colors and skips pending", () => {
  const byId = bootMacroFillById([
    { id: "kanto", layer: "macro", color: "#16a34a", count: 12 },
    { id: "hokkaido", layer: "macro", color: "#1e293b", count: -1 },
    { id: "132055", layer: "municipality", color: "#f97316", count: 4 },
  ]);
  assert.equal(byId.kanto, "#16a34a");
  assert.equal(byId.hokkaido, undefined);
  assert.equal(byId["132055"], undefined);
});
