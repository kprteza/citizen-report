import { test } from "node:test";
import assert from "node:assert/strict";
import { clusterMarkers } from "./mapClustering";
import type { MapMarker, MapRegionView } from "../components/map/types";

function marker(id: string, latitude: number, longitude: number, color = "#dc2626"): MapMarker {
  return { id, issueType: "biker_gang", latitude, longitude, color, icon: "speedometer" };
}

test("merges nearby markers into a cluster with expansionView", () => {
  const view: MapRegionView = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.08,
    longitudeDelta: 0.08,
  };
  const items = clusterMarkers(
    [
      marker("a", 35.6801, 139.7601, "#16a34a"),
      marker("b", 35.6805, 139.7604, "#16a34a"),
      marker("c", 35.71, 139.79, "#dc2626"),
    ],
    view,
  );
  const clusters = items.filter((i) => i.kind === "cluster");
  const pins = items.filter((i) => i.kind === "pin");
  assert.equal(clusters.length, 1);
  assert.equal(pins.length, 1);
  if (clusters[0]?.kind === "cluster") {
    assert.equal(clusters[0].count, 2);
    assert.equal(clusters[0].color, "#16a34a");
    assert.ok(clusters[0].expansionView.latitudeDelta < view.latitudeDelta);
  }
});

test("separates all markers when zoomed into street block scale", () => {
  const streetView: MapRegionView = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.003,
    longitudeDelta: 0.003,
  };
  const items = clusterMarkers(
    [marker("a", 35.6801, 139.7601), marker("b", 35.6802, 139.7602)],
    streetView,
  );
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => i.kind === "pin"));
});
