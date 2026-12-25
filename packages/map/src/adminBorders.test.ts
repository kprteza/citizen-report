import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_BORDER_COLOR,
  ADMIN_BORDER_MACRO_WIDTH,
  ADMIN_BORDER_MUNICIPALITY_COLOR,
  ADMIN_BORDER_MUNICIPALITY_DASHARRAY,
  ADMIN_BORDER_MUNICIPALITY_WIDTH,
  ADMIN_BORDER_PREFECTURE_WIDTH,
  adminMunicipalityLineOpacity,
} from "./adminBorders";

test("municipal dashes are hidden at region and street, visible from prefecture through municipality", () => {
  assert.equal(adminMunicipalityLineOpacity("macro"), 0);
  assert.equal(adminMunicipalityLineOpacity("macro", false), 0);
  assert.equal(adminMunicipalityLineOpacity("prefecture"), 1);
  assert.equal(adminMunicipalityLineOpacity("municipality"), 1);
  assert.equal(adminMunicipalityLineOpacity("municipality", true), 0);
  assert.equal(adminMunicipalityLineOpacity("prefecture", true), 0);
  assert.equal(adminMunicipalityLineOpacity("pins"), 0);
  assert.equal(adminMunicipalityLineOpacity("pins", true), 0);
});

test("municipal dashes are dark charcoal, not the light region/prefecture stroke", () => {
  assert.equal(ADMIN_BORDER_MUNICIPALITY_COLOR, "rgba(15, 23, 42, 0.58)");
  assert.notEqual(ADMIN_BORDER_MUNICIPALITY_COLOR, ADMIN_BORDER_COLOR);
  assert.ok(ADMIN_BORDER_MACRO_WIDTH > ADMIN_BORDER_PREFECTURE_WIDTH);
  assert.ok(ADMIN_BORDER_PREFECTURE_WIDTH > ADMIN_BORDER_MUNICIPALITY_WIDTH);
  assert.deepEqual(ADMIN_BORDER_MUNICIPALITY_DASHARRAY, [3.5, 4.5]);
});
