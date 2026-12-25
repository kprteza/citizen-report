import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLUSTER_DOT_COLOR,
  clusterDotRadius,
  clusterMarkers,
  overlayDotFillColor,
  overlayDotFillOpacity,
  PIN_DOT_FILL_OPACITY,
  streetViewAround,
} from "./mapClustering";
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
    assert.equal(clusters[0].color, CLUSTER_DOT_COLOR);
    assert.ok(clusters[0].expansionView.latitudeDelta < view.latitudeDelta);
  }
});

test("lone municipality overlay dots match cluster greyish-purple, not issue color", () => {
  assert.equal(overlayDotFillColor(false, "#dc2626"), CLUSTER_DOT_COLOR);
  assert.equal(overlayDotFillColor(false, "#16a34a"), CLUSTER_DOT_COLOR);
  assert.equal(overlayDotFillColor(false, "#7c3aed"), CLUSTER_DOT_COLOR);
  assert.equal(overlayDotFillOpacity(false, false), PIN_DOT_FILL_OPACITY);
  assert.equal(overlayDotFillOpacity(false, true), PIN_DOT_FILL_OPACITY);
  assert.equal(overlayDotFillColor(true, "#dc2626"), "#dc2626");
  assert.equal(overlayDotFillColor(true, "#16a34a"), "#16a34a");
});

test("cluster fill is greyish-purple, not a heatmap bucket", () => {
  const view: MapRegionView = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.08,
    longitudeDelta: 0.08,
  };
  const many = Array.from({ length: 12 }, (_, i) =>
    marker(String(i), 35.68 + i * 0.00005, 139.76 + i * 0.00005, "#16a34a"),
  );
  const items = clusterMarkers(many, view);
  const cluster = items.find((i) => i.kind === "cluster");
  assert.ok(cluster && cluster.kind === "cluster");
  assert.equal(cluster.count, 12);
  assert.equal(cluster.color, CLUSTER_DOT_COLOR);
  assert.equal(CLUSTER_DOT_COLOR, "#7f759c");
  assert.notEqual(cluster.color, "#facc15");
  assert.notEqual(cluster.color, "#16a34a");
  assert.ok(clusterDotRadius(2, 13) >= 6.5);
  assert.ok(clusterDotRadius(12, 18) <= 9.5);
  assert.ok(clusterDotRadius(200, 18) <= 9.5);
});

test("cluster count matches merged members", () => {
  const view: MapRegionView = {
    latitude: 35.68,
    longitude: 139.76,
    latitudeDelta: 0.08,
    longitudeDelta: 0.08,
  };
  const items = clusterMarkers(
    [marker("a", 35.68, 139.76), marker("b", 35.6802, 139.7602), marker("c", 35.6803, 139.7601)],
    view,
  );
  const cluster = items.find((i) => i.kind === "cluster");
  assert.ok(cluster && cluster.kind === "cluster");
  assert.equal(cluster.count, 3);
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

test("streetViewAround is pin-tier tight around the tapped group", () => {
  const view = streetViewAround(35.68, 139.76);
  assert.equal(view.latitude, 35.68);
  assert.equal(view.longitude, 139.76);
  assert.ok(view.longitudeDelta <= 0.01);
  assert.ok(view.latitudeDelta <= 0.008);
});

test("All-time extras at street zoom never cluster away 30-day icons", () => {
  const view = streetViewAround(35.788, 139.276);
  const thirty = [
    marker("warn", 35.7881, 139.2759),
    marker("bear", 35.7879, 139.2761),
    marker("bike", 35.7882, 139.2762),
  ];
  const all = [
    ...thirty,
    marker("old-a", 35.78805, 139.27605),
    marker("old-b", 35.78785, 139.27585),
  ];
  const thirtyIcons = clusterMarkers(thirty, view, { cluster: false });
  const allIcons = clusterMarkers(all, view, { cluster: false });
  const thirtyIds = thirtyIcons.map((item) => (item.kind === "pin" ? item.marker.id : item.id));
  const allIds = new Set(allIcons.map((item) => (item.kind === "pin" ? item.marker.id : item.id)));
  for (const id of thirtyIds) assert.ok(allIds.has(id), `${id} missing from All time`);
  const clustered = clusterMarkers(all, view);
  assert.ok(clustered.every((item) => item.kind === "pin"));
});
