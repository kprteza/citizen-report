import { test } from "node:test";
import assert from "node:assert/strict";
import { getCity } from "./regions/cities";
import { reportDotsFromMarkers } from "./municipalityDots";

test("overlay dots sit on report coordinates, not municipality centroids", () => {
  const hinode = getCity("133051");
  const ome = getCity("132055");
  assert.ok(hinode && ome);
  const hinodeReport = {
    id: "r-hinode",
    latitude: hinode.latitude + 0.012,
    longitude: hinode.longitude - 0.008,
  };
  const omeReport = {
    id: "r-ome",
    latitude: ome.latitude - 0.018,
    longitude: ome.longitude + 0.011,
  };
  const fc = reportDotsFromMarkers([hinodeReport, omeReport]);
  assert.equal(fc.features.length, 2);
  const hinodeDot = fc.features.find((f) => f.properties.id === "r-hinode");
  const omeDot = fc.features.find((f) => f.properties.id === "r-ome");
  assert.ok(hinodeDot && omeDot);
  const hinodeAt = hinodeDot.geometry.coordinates as [number, number];
  const omeAt = omeDot.geometry.coordinates as [number, number];
  assert.equal(hinodeAt[0], hinodeReport.longitude);
  assert.equal(hinodeAt[1], hinodeReport.latitude);
  assert.equal(omeAt[0], omeReport.longitude);
  assert.equal(omeAt[1], omeReport.latitude);
  assert.ok(Math.abs(hinodeAt[1] - hinode.latitude) > 0.01);
  assert.ok(Math.abs(omeAt[1] - ome.latitude) > 0.01);
});
