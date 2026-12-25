import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadJapanTopology } from "./regions/boundaries/topology";
import {
  getMunicipalityBoundary,
  getPrefectureBoundary,
  municipalityCodeForPoint,
  municipalityPrefectureLoaded,
  prefectureBoundariesLoaded,
  prefectureCodeForMunicipality,
  prefectureCodeForPoint,
} from "./regions/boundaries";
import { getLoadedRegions } from "./regions/boundaries/regionLoad";
import { JAPAN_PREFECTURES } from "./regions/catalog";
import { MACRO_REGIONS } from "./regions/macroRegions";
import { rollupMunicipalityHeat } from "./mapDensity";

const OME = { latitude: 35.7883, longitude: 139.2944 };

before(() => loadJapanTopology());

test("compact TopoJSON hydrates every prefecture and municipality", () => {
  assert.equal(prefectureBoundariesLoaded(), true);
  assert.equal(JAPAN_PREFECTURES.filter((p) => getPrefectureBoundary(p.code)).length, 47);
  assert.equal(Object.keys(getLoadedRegions()).length, 9);
  assert.ok(JAPAN_PREFECTURES.every((p) => municipalityPrefectureLoaded(p.code)));
  assert.ok(getMunicipalityBoundary("132055"));
  assert.ok(getMunicipalityBoundary("011011"));
});

test("TopoJSON rings still place Ōme in Tōkyō / Ōme", () => {
  assert.equal(prefectureCodeForPoint(OME), "tokyo");
  assert.equal(municipalityCodeForPoint(OME), "132055");
});

function ringHasGiantChord(ring: [number, number][]): boolean {
  const n = ring.length;
  if (n < 4) return false;
  const proper = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
  ) => {
    const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
    if (den === 0) return false;
    const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
    const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
    return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9;
  };
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    for (let j = i + 3; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j]!;
      const d = ring[(j + 1) % n]!;
      if (!proper(a[1], a[0], b[1], b[0], c[1], c[0], d[1], d[0])) continue;
      if (Math.hypot(a[1] - c[1], a[0] - c[0]) > 0.05) return true;
    }
  }
  return false;
}

test("merged region and prefecture rings are simple (no triangular evenodd holes)", () => {
  const regions = getLoadedRegions();
  const broken: string[] = [];
  for (const [id, shape] of Object.entries(regions)) {
    for (const ring of shape.rings) {
      if (ringHasGiantChord(ring)) broken.push(`region:${id}`);
    }
  }
  for (const pref of JAPAN_PREFECTURES) {
    const shape = getPrefectureBoundary(pref.code);
    if (!shape) continue;
    const largest = shape.rings.reduce((best, ring) => (ring.length > best.length ? ring : best), shape.rings[0]!);
    if (largest && ringHasGiantChord(largest)) broken.push(`prefecture:${pref.code}`);
  }
  assert.deepEqual(broken, []);
});

test("quantization is fine enough for municipality coasts (~100m or better)", () => {
  const topoPath = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "regions/boundaries/japan.topo.generated.json",
  );
  const topo = JSON.parse(fs.readFileSync(topoPath, "utf8")) as {
    transform?: { scale: [number, number] };
  };
  const scale = topo.transform?.scale;
  assert.ok(scale);
  assert.ok(scale[0]! * 111_320 < 120, `lng step ${scale[0]! * 111_320}m`);
  assert.ok(scale[1]! * 110_540 < 120, `lat step ${scale[1]! * 110_540}m`);
});

test("Chubu / Tohoku / Kanto / Miyagi contain interior cities, not empty wedges", () => {
  const samples: { lat: number; lng: number; pref: string; region: string }[] = [
    { lat: 36.6959, lng: 137.2137, pref: "toyama", region: "chubu" },
    { lat: 38.2682, lng: 140.8694, pref: "miyagi", region: "tohoku" },
    { lat: 36.3418, lng: 140.4468, pref: "ibaraki", region: "kanto" },
    { lat: 36.5551, lng: 139.8828, pref: "tochigi", region: "kanto" },
    { lat: 37.7506, lng: 140.4678, pref: "fukushima", region: "tohoku" },
    { lat: 36.7136, lng: 140.7097, pref: "ibaraki", region: "kanto" },
  ];
  const regions = getLoadedRegions();
  for (const sample of samples) {
    assert.equal(prefectureCodeForPoint({ latitude: sample.lat, longitude: sample.lng }), sample.pref);
    const region = regions[sample.region];
    assert.ok(region);
    const inside = region.rings.some((ring) => {
      let odd = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [yi, xi] = ring[i]!;
        const [yj, xj] = ring[j]!;
        const intersect =
          yi > sample.lat !== yj > sample.lat &&
          sample.lng < ((xj - xi) * (sample.lat - yi)) / (yj - yi) + xi;
        if (intersect) odd = !odd;
      }
      return odd;
    });
    assert.equal(inside, true, `${sample.pref} should sit inside ${sample.region}`);
  }
});

test("Takahagi / Kitaibaraki / Hitachi stay distinct neighboring municipalities", () => {
  assert.equal(municipalityCodeForPoint({ latitude: 36.7136, longitude: 140.7097 }), "082147");
  assert.equal(municipalityCodeForPoint({ latitude: 36.8019, longitude: 140.7511 }), "082155");
  assert.equal(municipalityCodeForPoint({ latitude: 36.5992, longitude: 140.6517 }), "082023");
});

function ringArea(rings: [number, number][][]): number {
  let area = 0;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [lat0, lng0] = ring[j]!;
      const [lat1, lng1] = ring[i]!;
      area += lng0 * lat1 - lng1 * lat0;
    }
  }
  return Math.abs(area) / 2;
}

test("Kanto land that sits in a prefecture also sits in a municipality", () => {
  const holes: string[] = [];
  for (let lat = 35.25; lat <= 36.35; lat += 0.08) {
    for (let lng = 138.75; lng <= 140.25; lng += 0.08) {
      const point = { latitude: lat, longitude: lng };
      const pref = prefectureCodeForPoint(point);
      if (!pref) continue;
      if (!municipalityCodeForPoint(point)) holes.push(`${lat.toFixed(2)},${lng.toFixed(2)} ${pref}`);
    }
  }
  assert.deepEqual(holes, []);
});

test("coastal and inland cities keep real land rings, not 2-point slivers", () => {
  const samples: { id: string; lat: number; lng: number }[] = [
    { id: "122033", lat: 35.72, lng: 139.93 }, // Ichikawa
    { id: "122041", lat: 35.694, lng: 139.983 }, // Funabashi
    { id: "142018", lat: 35.281, lng: 139.672 }, // Yokosuka
    { id: "143014", lat: 35.276, lng: 139.586 }, // Hayama
    { id: "192023", lat: 35.4875, lng: 138.808 }, // Fujiyoshida
    { id: "112071", lat: 35.9917, lng: 139.0856 }, // Chichibu
    { id: "152242", lat: 38.018, lng: 138.368 }, // Sado
  ];
  for (const sample of samples) {
    const shape = getMunicipalityBoundary(sample.id);
    assert.ok(shape, `${sample.id} missing from mesh`);
    const pts = shape.rings.reduce((n, ring) => n + ring.length, 0);
    assert.ok(pts >= 8, `${sample.id} collapsed to ${pts} points`);
    assert.ok(ringArea(shape.rings) > 1e-5, `${sample.id} has near-zero area`);
    assert.equal(
      municipalityCodeForPoint({ latitude: sample.lat, longitude: sample.lng }),
      sample.id,
      `${sample.id} should contain its city center`,
    );
  }
});

test("municipality counts roll up to prefecture and region locally", () => {
  assert.equal(prefectureCodeForMunicipality("132055"), "tokyo");
  const rolled = rollupMunicipalityHeat([
    { regionId: "132055", count: 2 },
    { regionId: "131041", count: 3 },
  ]);
  assert.equal(rolled.municipality.length, 2);
  const tokyo = rolled.prefecture.find((c) => c.regionId === "tokyo");
  assert.ok(tokyo && tokyo.count === 5);
  const kanto = rolled.macro.find((c) => c.regionId === "kanto");
  assert.ok(kanto && kanto.count === 5);
  assert.equal(MACRO_REGIONS.length, 9);
});
