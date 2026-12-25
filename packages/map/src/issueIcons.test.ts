import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ISSUE_ICON_COLORS,
  ISSUE_ICON_GLYPHS,
  ISSUE_ICON_TYPES,
  issueIconColor,
  issueIconGlyph,
  issueIconHtml,
  issueIconSvg,
} from "./issueIcons";

test("every catalog report type has a distinct SVG glyph", () => {
  assert.equal(ISSUE_ICON_TYPES.length, 7);
  const glyphs = ISSUE_ICON_TYPES.map((type) => ISSUE_ICON_GLYPHS[type]);
  assert.equal(new Set(glyphs).size, ISSUE_ICON_TYPES.length);
  for (const type of ISSUE_ICON_TYPES) {
    const svg = issueIconSvg(type, "#92400e", 22, false);
    assert.match(svg, /^<svg /);
    assert.match(svg, /fill-opacity="0.8"/);
    assert.doesNotMatch(svg, /stroke="#fff"|border/);
    assert.ok(issueIconGlyph(type).length > 20);
  }
});

test("street icons use the seven catalog colors with no disc ring", () => {
  const colors = ISSUE_ICON_TYPES.map((type) => ISSUE_ICON_COLORS[type]);
  assert.equal(new Set(colors).size, 7);
  assert.equal(ISSUE_ICON_COLORS.illegal_garbage_dumping, "#16a34a");
  assert.equal(ISSUE_ICON_COLORS.noise_nuisance, "#7c3aed");
  assert.equal(ISSUE_ICON_COLORS.biker_gang, "#dc2626");
  assert.equal(ISSUE_ICON_COLORS.accident, "#ea580c");
  assert.equal(ISSUE_ICON_COLORS.barbecue_without_following_rules, "#d97706");
  assert.equal(ISSUE_ICON_COLORS.bear_sighting, "#92400e");
  assert.equal(ISSUE_ICON_COLORS.arson, "#b91c1c");
  for (const type of ISSUE_ICON_TYPES) {
    const svg = issueIconSvg(type);
    assert.match(svg, new RegExp(`fill="${ISSUE_ICON_COLORS[type]}"`));
    assert.doesNotMatch(svg, /stroke=/);
    assert.equal(issueIconColor(type), ISSUE_ICON_COLORS[type]);
  }
});

test("bear sighting svg contains the bear glyph and selected state grows", () => {
  const bear = issueIconHtml("bear_sighting", "#92400e", false);
  const selected = issueIconHtml("bear_sighting", "#92400e", true);
  assert.match(bear, /width="22"/);
  assert.match(selected, /width="24"/);
  assert.ok(bear.includes(ISSUE_ICON_GLYPHS.bear_sighting));
});

test("unknown types fall back to a simple disc glyph", () => {
  const svg = issueIconSvg("not_a_type", "#64748b");
  assert.match(svg, /<circle cx="12" cy="12" r="3.2"/);
});
