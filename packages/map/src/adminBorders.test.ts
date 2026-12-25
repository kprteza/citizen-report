import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_BORDER_COLOR,
  ADMIN_BORDER_MACRO_COLOR,
  ADMIN_BORDER_MACRO_WIDTH,
  ADMIN_BORDER_MACRO_WIDTH_NATIONAL,
  ADMIN_BORDER_MACRO_WIDTH_STOPS,
  ADMIN_BORDER_MUNICIPALITY_COLOR,
  ADMIN_BORDER_MUNICIPALITY_DASHARRAY,
  ADMIN_BORDER_MUNICIPALITY_WIDTH,
  ADMIN_BORDER_PREFECTURE_WIDTH,
  adminLineWidthExpression,
  adminMacroLineOpacity,
  adminMunicipalityLineOpacity,
  adminPrefectureLineOpacity,
  type AdminBorderKind,
} from "./adminBorders";

const SHEETS: Array<{
  heat: AdminBorderKind | "pins";
  street: boolean;
  name: string;
  macro: number;
  prefecture: number;
  municipality: number;
}> = [
  { heat: "macro", street: false, name: "region", macro: 1, prefecture: 0, municipality: 0 },
  { heat: "prefecture", street: false, name: "prefecture", macro: 1, prefecture: 1, municipality: 0 },
  { heat: "municipality", street: false, name: "municipality", macro: 1, prefecture: 1, municipality: 1 },
  { heat: "municipality", street: true, name: "street", macro: 0, prefecture: 0, municipality: 0 },
];

test("admin borders follow the heat sheet: region always, prefecture from one region, dashes from one prefecture, none on street", () => {
  for (const row of SHEETS) {
    assert.equal(adminMacroLineOpacity(row.heat, row.street), row.macro, `${row.name} region`);
    assert.equal(adminPrefectureLineOpacity(row.heat, row.street), row.prefecture, `${row.name} prefecture`);
    assert.equal(adminMunicipalityLineOpacity(row.heat, row.street), row.municipality, `${row.name} municipality`);
  }
  assert.equal(adminPrefectureLineOpacity("macro"), 0);
  assert.equal(adminMunicipalityLineOpacity("prefecture"), 0);
  assert.equal(adminMacroLineOpacity("pins"), 0);
  assert.equal(adminPrefectureLineOpacity("pins", true), 0);
});

test("municipal dashes are dark charcoal, not the light region/prefecture stroke", () => {
  assert.equal(ADMIN_BORDER_MUNICIPALITY_COLOR, "rgba(15, 23, 42, 0.58)");
  assert.notEqual(ADMIN_BORDER_MUNICIPALITY_COLOR, ADMIN_BORDER_COLOR);
  assert.equal(ADMIN_BORDER_MACRO_COLOR, "rgba(255, 255, 255, 0.65)");
  assert.ok(ADMIN_BORDER_MACRO_WIDTH > ADMIN_BORDER_PREFECTURE_WIDTH);
  assert.ok(ADMIN_BORDER_PREFECTURE_WIDTH > ADMIN_BORDER_MUNICIPALITY_WIDTH);
  assert.deepEqual(ADMIN_BORDER_MUNICIPALITY_DASHARRAY, [3.5, 4.5]);
  assert.equal(ADMIN_BORDER_MACRO_WIDTH_NATIONAL, 0.9);
  assert.deepEqual(ADMIN_BORDER_MACRO_WIDTH_STOPS[0], [3.5, 0.9]);
  assert.deepEqual(ADMIN_BORDER_MACRO_WIDTH_STOPS.at(-1), [11, 1.8]);
  const expr = adminLineWidthExpression(ADMIN_BORDER_MACRO_WIDTH_STOPS);
  assert.equal(expr[0], "interpolate");
  assert.deepEqual(expr[2], ["zoom"]);
});
