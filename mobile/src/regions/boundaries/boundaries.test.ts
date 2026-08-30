import { test } from "node:test";
import assert from "node:assert/strict";
import { municipalityCodeForPoint, prefectureCodeForPoint } from "./index";

const OME = { latitude: 35.7883, longitude: 139.2944 };

test("prefectureCodeForPoint places Ōme in Tōkyō not Saitama", () => {
  assert.equal(prefectureCodeForPoint(OME), "tokyo");
});

test("municipalityCodeForPoint places Ōme in the Ōme municipality", () => {
  assert.equal(municipalityCodeForPoint(OME), "132055");
});
