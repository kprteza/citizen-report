import { test } from "node:test";
import assert from "node:assert/strict";
import { installLeafletPinchLock, LEAFLET_PINCH_CSS, PINCH_LOCK_BODY } from "./pinchLock.js";

test("desktop chrome keeps leaflet's 3d svg transform", () => {
  const el = { tagName: "svg", style: { transform: "" } };
  let calls = 0;
  const L = {
    DomUtil: {
      setTransform() {
        calls += 1;
      },
    },
  };
  installLeafletPinchLock(L);
  L.DomUtil.setTransform(el, { x: 1, y: 2 }, 1.2);
  assert.equal(calls, 1);
  assert.equal(el.style.transform, "");
});

test("ios webkit uses a 2d svg translate so the heat stays on the tiles", () => {
  const previous = globalThis.navigator;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" },
  });
  try {
    const el = { tagName: "svg", style: { transform: "" } };
    const tile = { tagName: "DIV", style: { transform: "3d" } };
    const L = {
      DomUtil: {
        setTransform(element: { style: { transform: string } }) {
          element.style.transform = "3d";
        },
      },
    };
    installLeafletPinchLock(L);
    L.DomUtil.setTransform(el, { x: 12, y: 4 }, 1.5);
    L.DomUtil.setTransform(tile, { x: 1, y: 2 }, 2);
    assert.equal(el.style.transform, "translate(12px,4px) scale(1.5)");
    assert.equal(tile.style.transform, "3d");
  } finally {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: previous });
  }
});

test("installing the pinch lock twice does not wrap the transform twice", () => {
  const previous = globalThis.navigator;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" },
  });
  try {
    const el = { tagName: "svg", style: { transform: "" } };
    let calls = 0;
    const L = {
      DomUtil: {
        setTransform() {
          calls += 1;
        },
      },
    };
    installLeafletPinchLock(L);
    installLeafletPinchLock(L);
    L.DomUtil.setTransform(el, { x: 1, y: 2 }, 1);
    assert.equal(calls, 0);
    assert.equal(el.style.transform, "translate(1px,2px) scale(1)");
  } finally {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: previous });
  }
});

test("the tile filter is not on the pane leaflet transforms", () => {
  assert.match(LEAFLET_PINCH_CSS, /leaflet-container\{background:#0b1220/);
  assert.doesNotMatch(LEAFLET_PINCH_CSS, /cr-streets\{background:#f4f4f2/);
  assert.match(LEAFLET_PINCH_CSS, /leaflet-tile-pane\{filter:none/);
  assert.match(LEAFLET_PINCH_CSS, /img\.leaflet-tile\{filter:none;transition:none/);
  assert.match(LEAFLET_PINCH_CSS, /mix-blend-mode:normal/);
  assert.doesNotMatch(LEAFLET_PINCH_CSS, /plus-lighter/);
  assert.doesNotMatch(LEAFLET_PINCH_CSS, /img\.leaflet-tile\{[^}]*opacity/);
  assert.match(LEAFLET_PINCH_CSS, /leaflet-cr-dark-pane\{opacity:1/);
  assert.doesNotMatch(LEAFLET_PINCH_CSS, /cr-streets \.leaflet-cr-dark-pane\{opacity:0/);
  assert.match(LEAFLET_PINCH_CSS, /leaflet-cr-street-pane\{opacity:0;transition:/);
  assert.match(LEAFLET_PINCH_CSS, /cr-streets \.leaflet-cr-street-pane\{opacity:1/);
  assert.match(LEAFLET_PINCH_CSS, /cr-streets \[data-cr-lock-wrap\]\{opacity:0/);
  assert.match(LEAFLET_PINCH_CSS, /\[data-cr-lock-wrap\]\{transition:/);
  assert.match(LEAFLET_PINCH_CSS, /cr-streets-snap \.leaflet-cr-street-pane/);
  assert.match(LEAFLET_PINCH_CSS, /transition:none/);
  assert.match(LEAFLET_PINCH_CSS, /cr-ready/);
});

test("grid tiles bleed 1px so fractional zoom / high DPR seams close", () => {
  const tile256 = { style: { width: "", height: "" } };
  const tile128 = { style: { width: "", height: "" } };
  const proto: {
    __crTileBleed?: boolean;
    _initTile: (
      this: { getTileSize: () => { x: number; y: number } },
      tile: { style: { width: string; height: string } },
    ) => void;
  } = {
    _initTile(tile) {
      const size = this.getTileSize();
      tile.style.width = size.x + "px";
      tile.style.height = size.y + "px";
    },
  };
  const L = {
    DomUtil: {},
    GridLayer: { prototype: proto },
    Map: { addInitHook() {} },
  };
  installLeafletPinchLock(L);
  assert.equal(proto.__crTileBleed, true);
  const layer256 = { getTileSize: () => ({ x: 256, y: 256 }), _initTile: proto._initTile };
  layer256._initTile(tile256);
  assert.equal(tile256.style.width, "257px");
  assert.equal(tile256.style.height, "257px");
  const layer128 = { getTileSize: () => ({ x: 128, y: 128 }), _initTile: proto._initTile };
  layer128._initTile(tile128);
  assert.equal(tile128.style.width, "129px");
  assert.equal(tile128.style.height, "129px");
});

test("the lock paints onto the tile container and does not steal the pinch", () => {
  assert.match(PINCH_LOCK_BODY, /__crTileBleed/);
  assert.match(PINCH_LOCK_BODY, /size\.x \+ 1/);
  assert.match(PINCH_LOCK_BODY, /size\.y \+ 1/);
  assert.match(PINCH_LOCK_BODY, /level\.el\.appendChild\(wrap\)/);
  assert.match(PINCH_LOCK_BODY, /data-cr-lock-wrap/);
  assert.match(PINCH_LOCK_BODY, /className === "cr-lock-grid"/);
  assert.match(PINCH_LOCK_BODY, /padX \*= 0\.7/);
  assert.match(PINCH_LOCK_BODY, /padY \*= 0\.7/);
  assert.match(PINCH_LOCK_BODY, /pointerEvents = "none"/);
  assert.match(PINCH_LOCK_BODY, /destination-out/);
  assert.match(PINCH_LOCK_BODY, /coversViewport/);
  assert.match(PINCH_LOCK_BODY, /cr-lock-grid/);
  assert.match(PINCH_LOCK_BODY, /createPane\("cr-dark"\)/);
  assert.match(PINCH_LOCK_BODY, /createPane\("cr-street"\)/);
  assert.match(PINCH_LOCK_BODY, /opacity: 1/);
  assert.doesNotMatch(PINCH_LOCK_BODY, /naturalWidth > 0/);
  assert.match(PINCH_LOCK_BODY, /fill\("nonzero"\)/);
  assert.match(PINCH_LOCK_BODY, /devicePixelRatio \|\| 1, 2/);
  assert.match(PINCH_LOCK_BODY, /padFrac = 0\.85/);
  assert.match(PINCH_LOCK_BODY, /pinHits/);
  assert.match(PINCH_LOCK_BODY, /imageSmoothingEnabled = false/);
  assert.match(PINCH_LOCK_BODY, /setTransform\(1, 0, 0, 1, 0, 0\)/);
  assert.doesNotMatch(PINCH_LOCK_BODY, /fillText\(String\(n\)/);
  assert.match(PINCH_LOCK_BODY, /dopt\.stroke !== false/);
  assert.match(PINCH_LOCK_BODY, /_crPinHit/);
});

test("the lock does not reproject Japan on every pinch or pan frame", () => {
  assert.match(PINCH_LOCK_BODY, /map\.on\("zoomend"/);
  assert.match(PINCH_LOCK_BODY, /map\.on\("moveend"/);
  assert.match(PINCH_LOCK_BODY, /cr-heat-style/);
  assert.match(PINCH_LOCK_BODY, /__crHeatStyle/);
  assert.match(PINCH_LOCK_BODY, /map\.on\("zoom move"/);
  assert.match(PINCH_LOCK_BODY, /!coversViewport\(level\)/);
  assert.match(PINCH_LOCK_BODY, /devicePixelRatio \|\| 1, 2/);
  assert.match(PINCH_LOCK_BODY, /maxPx = 4096/);
  assert.doesNotMatch(PINCH_LOCK_BODY, /android \? 1/);
});
