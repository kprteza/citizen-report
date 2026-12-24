/**
 * Precomputes prefecture fill LOD rings and deduplicated border polylines (each shared edge once).
 * Border lines use tighter simplification than fills so zoomed-out coastlines stay recognizable.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import polygonClipping from "polygon-clipping";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "../packages/map/src/regions/boundaries");
const PREF_PATH = join(OUT_DIR, "prefectures.generated.json");

/** Flat land tint rings — can be coarser than linework. */
const FILL_LOD_SPECS = {
  national: { epsilon: 0.032, maxPoints: 0 },
  regional: { epsilon: 0.012, maxPoints: 0 },
  detail: { epsilon: 0, maxPoints: 0 },
};

/** Line LOD used when that zoom tier is on screen. National is the coarsest. */
const LINE_LOD_SPECS = {
  national: { epsilon: 0.004, maxPoints: 0 },
  regional: { epsilon: 0.0012, maxPoints: 0 },
  detail: { epsilon: 0, maxPoints: 0 },
};

function perpDistance(p, a, b) {
  const x = p[1];
  const y = p[0];
  const x1 = a[1];
  const y1 = a[0];
  const x2 = b[1];
  const y2 = b[0];
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(x - x1, y - y1);
  const t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
  const c = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + c * dx), y - (y1 + c * dy));
}

function simplifyRing(ring, epsilon) {
  if (epsilon <= 0 || ring.length <= 3) return ring.slice();
  let dmax = 0;
  let index = 0;
  const end = ring.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpDistance(ring[i], ring[0], ring[end]);
    if (d > dmax) {
      index = i;
      dmax = d;
    }
  }
  if (dmax > epsilon) {
    const left = simplifyRing(ring.slice(0, index + 1), epsilon);
    const right = simplifyRing(ring.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [ring[0], ring[end]];
}

function decimateRing(ring, maxPoints) {
  if (!maxPoints || ring.length <= maxPoints) return ring;
  const out = [];
  const step = (ring.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(ring[Math.round(i * step)]);
  }
  return out;
}

function lodRings(rings, spec) {
  return rings.map((ring) => {
    let r = ring;
    if (spec.epsilon > 0) r = simplifyRing(r, spec.epsilon);
    if (spec.maxPoints > 0) r = decimateRing(r, spec.maxPoints);
    return closeRing(r);
  });
}

function closeRing(r) {
  if (r.length < 3) return r;
  const first = r[0];
  const last = r[r.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return r;
  return [...r, first];
}

function quantize(p) {
  return [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5];
}

function pointKey(p) {
  const q = quantize(p);
  return `${q[0]},${q[1]}`;
}

function edgeKey(a, b) {
  const ka = pointKey(a);
  const kb = pointKey(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

function extractBorderSegments(allRings) {
  const edges = new Map();
  for (const ring of allRings) {
    if (ring.length < 2) continue;
    const closed =
      ring.length > 2 &&
      ring[0][0] === ring[ring.length - 1][0] &&
      ring[0][1] === ring[ring.length - 1][1];
    const limit = closed ? ring.length - 1 : ring.length;
    for (let i = 0; i < limit; i++) {
      const a = quantize(ring[i]);
      const b = quantize(ring[(i + 1) % ring.length]);
      const key = edgeKey(a, b);
      if (!edges.has(key)) edges.set(key, [a, b]);
    }
  }
  return [...edges.values()];
}

function mergeSegmentsToPolylines(segments) {
  const neighbors = new Map();
  const pushNeighbor = (fromKey, toKey, point) => {
    if (!neighbors.has(fromKey)) neighbors.set(fromKey, []);
    neighbors.get(fromKey).push({ key: toKey, point });
  };
  for (const [a, b] of segments) {
    pushNeighbor(pointKey(a), pointKey(b), b);
    pushNeighbor(pointKey(b), pointKey(a), a);
  }

  const used = new Set();
  const lines = [];

  for (const [a, b] of segments) {
    const ek = edgeKey(a, b);
    if (used.has(ek)) continue;
    used.add(ek);

    const forward = [a, b];
    let tail = b;
    let tailKey = pointKey(b);
    while (true) {
      const opts = neighbors.get(tailKey) ?? [];
      const next = opts.find((o) => !used.has(edgeKey(tail, o.point)));
      if (!next) break;
      used.add(edgeKey(tail, next.point));
      forward.push(next.point);
      tail = next.point;
      tailKey = next.key;
    }

    const prepend = [];
    let head = a;
    let headKey = pointKey(a);
    while (true) {
      const opts = neighbors.get(headKey) ?? [];
      const next = opts.find((o) => !used.has(edgeKey(head, o.point)));
      if (!next) break;
      used.add(edgeKey(head, next.point));
      prepend.unshift(next.point);
      head = next.point;
      headKey = next.key;
    }
    const merged = [...prepend, ...forward];
    if (merged.length >= 2) lines.push(merged);
  }

  return lines;
}

function buildLod(prefectureOut, level) {
  const fillSpec = FILL_LOD_SPECS[level];
  const lineSpec = LINE_LOD_SPECS[level];
  const fills = {};
  const lineRings = [];

  for (const [code, shape] of Object.entries(prefectureOut)) {
    fills[code] = lodRings(shape.rings, fillSpec);
    lineRings.push(...lodRings(shape.rings, lineSpec));
  }

  const lines = mergeSegmentsToPolylines(extractBorderSegments(lineRings));
  return { fills, lines };
}

function countLineVertices(lines) {
  return lines.reduce((n, line) => n + line.length, 0);
}

const MACRO_PREFECTURES = {
  hokkaido: ["hokkaido"],
  tohoku: ["aomori", "iwate", "miyagi", "akita", "yamagata", "fukushima"],
  kanto: ["ibaraki", "tochigi", "gunma", "saitama", "chiba", "tokyo", "kanagawa"],
  chubu: ["niigata", "toyama", "ishikawa", "fukui", "yamanashi", "nagano", "gifu", "shizuoka", "aichi"],
  kansai: ["mie", "shiga", "kyoto", "osaka", "hyogo", "nara", "wakayama"],
  chugoku: ["tottori", "shimane", "okayama", "hiroshima", "yamaguchi"],
  shikoku: ["tokushima", "kagawa", "ehime", "kochi"],
  kyushu: ["fukuoka", "saga", "nagasaki", "kumamoto", "oita", "miyazaki", "kagoshima"],
  okinawa: ["okinawa"],
};

/**
 * Do not simplify each prefecture before the union. Independent simplification
 * pulls a shared border apart and leaves zigzag seams. The union drops interior
 * edges and keeps the coastline vertices exactly as stored.
 */
const MACRO_SIMPLIFY = 0;

function cleanRing(ring) {
  const out = [];
  for (const point of ring) {
    const q = quantize(point);
    const prev = out[out.length - 1];
    if (prev && prev[0] === q[0] && prev[1] === q[1]) continue;
    out.push(q);
  }
  return closeRing(out);
}

/**
 * One polygon per region. Prefecture rings are simplified the same way first so
 * a shared border stays one line, then unioned so interior edges disappear.
 */
function buildMacroGeometry(prefectureOut) {
  const fills = {};
  const lines = [];
  for (const [macro, codes] of Object.entries(MACRO_PREFECTURES)) {
    const polygons = [];
    for (const code of codes) {
      const shape = prefectureOut[code];
      if (!shape) continue;
      for (const ring of shape.rings) {
        const simplified = cleanRing(simplifyRing(ring, MACRO_SIMPLIFY));
        if (simplified.length < 4) continue;
        polygons.push([simplified.map(([lat, lng]) => [lng, lat])]);
      }
    }
    let merged = polygons;
    try {
      if (polygons.length > 1) merged = polygonClipping.union(...polygons);
    } catch (err) {
      console.warn(`  macro ${macro}: union failed (${err.message}), keeping pieces`);
      merged = polygons;
    }
    const rings = [];
    for (const polygon of merged) {
      for (const ring of polygon) {
        const latlng = cleanRing(ring.map(([lng, lat]) => [lat, lng]));
        if (latlng.length >= 4) rings.push(latlng);
      }
    }
    fills[macro] = rings;
    lines.push(...rings);
    console.log(`  macro ${macro}: ${rings.length} rings`);
  }
  return { fills, lines };
}

/** Region outlines: drop prefecture borders that sit inside one macro region. */
function buildMacroLines(prefectureOut) {
  const prefMacro = new Map();
  for (const [macro, codes] of Object.entries(MACRO_PREFECTURES)) {
    for (const code of codes) prefMacro.set(code, macro);
  }
  const edges = new Map();
  for (const [code, shape] of Object.entries(prefectureOut)) {
    const macro = prefMacro.get(code);
    if (!macro) continue;
    for (const ring of shape.rings) {
      if (ring.length < 2) continue;
      const closed =
        ring.length > 2 &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1];
      const limit = closed ? ring.length - 1 : ring.length;
      for (let i = 0; i < limit; i++) {
        const a = quantize(ring[i]);
        const b = quantize(ring[(i + 1) % ring.length]);
        if (a[0] === b[0] && a[1] === b[1]) continue;
        const key = edgeKey(a, b);
        const existing = edges.get(key);
        if (existing) {
          existing.counts.set(macro, (existing.counts.get(macro) ?? 0) + 1);
        } else {
          edges.set(key, { a, b, counts: new Map([[macro, 1]]) });
        }
      }
    }
  }
  const segments = [];
  let dropped = 0;
  for (const edge of edges.values()) {
    const macros = [...edge.counts.keys()];
    const only = macros.length === 1 ? edge.counts.get(macros[0]) : 0;
    if (macros.length === 1 && only >= 2) {
      dropped += 1;
      continue;
    }
    segments.push([edge.a, edge.b]);
  }
  const lines = mergeSegmentsToPolylines(segments)
    .map((line) => simplifyRing(line, 0.02))
    .filter((line) => line.length >= 2);
  console.log(`  macro: dropped ${dropped} interior edges, kept ${lines.length} lines`);
  return lines;
}

const prefectureOut = JSON.parse(readFileSync(PREF_PATH, "utf8"));

const macro = buildMacroGeometry(prefectureOut);
const bundle = {
  version: 3,
  note: "Macro fills are the union of the prefecture rings. Border lines are derived from those rings so they cannot drift.",
  lod: {
    national: { fills: {}, lines: [] },
    regional: { fills: {}, lines: [] },
    detail: { lines: [] },
    macro: { fills: macro.fills, lines: [] },
  },
  regenerate: "npm run build:prefecture-display",
};

const outPath = join(OUT_DIR, "prefectureDisplay.generated.json");
writeFileSync(outPath, JSON.stringify(bundle));

for (const level of ["national", "regional", "detail"]) {
  const lines = bundle.lod[level].lines ?? bundle.lod.detail.lines;
  console.log(
    `  ${level}: ${lines.length} polylines, ${countLineVertices(lines)} vertices`,
  );
}
console.log(`wrote ${outPath} (${(readFileSync(outPath).length / 1024).toFixed(0)} KiB)`);