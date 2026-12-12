import { useCallback, useDeferredValue, useEffect, useRef, useState } from "react";
import type { HeatCellView } from "../components/map/types";
import {
  HEAT_TIER_CROSSFADE_MS,
  type HeatTierCrossfade,
} from "../components/map/heatCrossfade";
import type { HeatCellLayer } from "../domain/mapDensity";

interface PinchSnapshot {
  layer: HeatCellLayer;
  cells: HeatCellView[];
}

function hasLitHeat(cells: HeatCellView[]): boolean {
  return cells.some((c) => c.count > 0);
}

/** Prefer immediate cells when deferred lag leaves the map grey on first paint. */
function overlayCellsWhenIdle(
  immediate: HeatCellView[],
  deferred: HeatCellView[],
): HeatCellView[] {
  if (hasLitHeat(immediate) && !hasLitHeat(deferred)) return immediate;
  if (immediate.length > 0 && deferred.length === 0) return immediate;
  return deferred;
}

/**
 * Smooth heat overlay across zoom:
 * - While pinching: keep painting the tier the camera is on now.
 * - On a tier change after the gesture: dual-layer fill crossfade.
 * - While panning at one tier: deferred cells reduce churn.
 */
export function useHeatOverlayTransition(
  displayLayer: HeatCellLayer,
  cellsImmediate: HeatCellView[],
) {
  const [pinching, setPinching] = useState(false);
  const [crossfade, setCrossfade] = useState<HeatTierCrossfade | null>(null);
  const pinchSnapshot = useRef<PinchSnapshot>({
    layer: displayLayer,
    cells: cellsImmediate,
  });
  const commitCellsRef = useRef<HeatCellView[] | null>(null);
  const displayLayerRef = useRef(displayLayer);
  const cellsImmediateRef = useRef(cellsImmediate);
  const crossfadeCancelRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);
  const tierSnapshotRef = useRef<PinchSnapshot>({
    layer: displayLayer,
    cells: cellsImmediate,
  });
  const crossfadeActiveRef = useRef(false);
  displayLayerRef.current = displayLayer;
  cellsImmediateRef.current = cellsImmediate;

  const deferredCells = useDeferredValue(cellsImmediate);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      crossfadeCancelRef.current?.();
      crossfadeCancelRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (commitCellsRef.current && deferredCells === cellsImmediate) {
      commitCellsRef.current = null;
    }
  }, [deferredCells, cellsImmediate]);

  const cancelCrossfade = useCallback(() => {
    crossfadeCancelRef.current?.();
    crossfadeCancelRef.current = null;
    crossfadeActiveRef.current = false;
    setCrossfade(null);
  }, []);

  const startCrossfade = useCallback(
    (from: PinchSnapshot) => {
      if (from.cells.length === 0) return;
      cancelCrossfade();
      crossfadeActiveRef.current = true;
      setCrossfade({
        progress: 0,
        fromLayer: from.layer,
        fromCells: from.cells,
      });

      const start = performance.now();
      let frame = 0;
      const tick = (now: number) => {
        if (!mountedRef.current) return;
        const progress = Math.min(1, (now - start) / HEAT_TIER_CROSSFADE_MS);
        setCrossfade({
          progress,
          fromLayer: from.layer,
          fromCells: from.cells,
        });
        if (progress < 1) {
          frame = requestAnimationFrame(tick);
        } else {
          crossfadeActiveRef.current = false;
          crossfadeCancelRef.current = null;
          setCrossfade(null);
        }
      };
      frame = requestAnimationFrame(tick);
      crossfadeCancelRef.current = () => cancelAnimationFrame(frame);
    },
    [cancelCrossfade],
  );

  const onMapGestureChange = useCallback(
    (active: boolean) => {
      if (active) {
        cancelCrossfade();
        pinchSnapshot.current = {
          layer: displayLayerRef.current,
          cells: cellsImmediateRef.current,
        };
        commitCellsRef.current = null;
        setPinching(true);
        return;
      }
      setPinching(false);
      const nextLayer = displayLayerRef.current;
      const nextCells = cellsImmediateRef.current;
      const tierChanged = pinchSnapshot.current.layer !== nextLayer;
      const fromSnapshot = { ...pinchSnapshot.current };
      pinchSnapshot.current = { layer: nextLayer, cells: nextCells };
      commitCellsRef.current = nextCells;
      tierSnapshotRef.current = { layer: nextLayer, cells: nextCells };
      if (tierChanged) {
        startCrossfade(fromSnapshot);
      }
    },
    [cancelCrossfade, startCrossfade],
  );

  useEffect(() => {
    if (pinching) {
      tierSnapshotRef.current = { layer: displayLayer, cells: cellsImmediate };
      return;
    }
    if (crossfadeActiveRef.current) return;
    const prev = tierSnapshotRef.current;
    if (prev.layer === displayLayer) {
      tierSnapshotRef.current = { layer: displayLayer, cells: cellsImmediate };
      return;
    }
    tierSnapshotRef.current = { layer: displayLayer, cells: cellsImmediate };
    if (prev.cells.length > 0) {
      startCrossfade(prev);
    }
  }, [displayLayer, cellsImmediate, pinching, startCrossfade]);

  // The tier follows the camera while the fingers are still down. Freezing
  // the snapshot until pinch-end kept the previous region's colors on screen.
  const overlayLayer = displayLayer;
  const overlayCells =
    commitCellsRef.current ?? overlayCellsWhenIdle(cellsImmediate, deferredCells);

  return {
    overlayLayer,
    overlayCells,
    crossfade,
    onMapGestureChange,
    pinching,
  };
}