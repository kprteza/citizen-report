import { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Polygon, Marker } from "react-native-maps";
import { macroLabelCoordinate } from "../../regions/boundaries";
import type { PrefectureDisplayLod } from "../../regions/boundaries/prefectureDisplay";
import { buildHeatPolygonParts } from "./heatMapPolygons";
import { heatCrossfadeWeights, type HeatTierCrossfade } from "./heatCrossfade";
import { geometryLodForHeatLayer, heatPolygonStroke } from "./mapBorderRender";
import type { HeatDisplayLayer } from "./mapBorderRender";
import type { HeatCellView, MapRegionView } from "./types";
import { heatCellFillColor } from "./heatFillStyle";

interface Props {
  view: MapRegionView;
  geometryLod: PrefectureDisplayLod;
  heatLayer: HeatDisplayLayer;
  cells: HeatCellView[];
  heatCrossfade?: HeatTierCrossfade | null;
  showLabels?: boolean;
  onSelectCell?: (cell: HeatCellView) => void;
}

function renderHeatParts(
  parts: ReturnType<typeof buildHeatPolygonParts>,
  view: MapRegionView,
  heatLayer: HeatDisplayLayer,
  fillOpacity: number,
  onSelectCell: Props["onSelectCell"],
  labelKeyPrefix: string,
  showLabels: boolean,
  macroLabeled: Set<string>,
) {
  const polygons = parts.flatMap((entry) => {
    const isLit = entry.cell.count > 0;
    const fillColor = heatCellFillColor(entry.cell, isLit, fillOpacity);
    const stroke = heatPolygonStroke(entry.cell, view, isLit, heatLayer);
    return entry.rings.map((ring, ringIndex) => (
      <Polygon
        key={`${labelKeyPrefix}${entry.cell.id}-${entry.partId}-${ringIndex}`}
        coordinates={ring}
        fillColor={fillColor}
        strokeColor={stroke.color}
        strokeWidth={stroke.width}
        tappable={Boolean(onSelectCell) && fillOpacity > 0.35}
        onPress={onSelectCell ? () => onSelectCell(entry.cell) : undefined}
      />
    ));
  });

  const labels = !showLabels
    ? []
    : parts.flatMap((entry) => {
        if (entry.cell.count <= 0 || fillOpacity < 0.5) return [];
        const coordinate =
          entry.cell.layer === "macro"
            ? macroLabeled.has(entry.cell.id)
              ? undefined
              : (macroLabeled.add(entry.cell.id),
                macroLabelCoordinate(entry.cell.id))
            : entry.label;
        if (!coordinate) return [];
        return [
          <Marker
            key={`${labelKeyPrefix}${entry.cell.id}-label`}
            coordinate={coordinate}
            tracksViewChanges={false}
            anchor={{ x: 0.5, y: 0.5 }}
            onPress={onSelectCell ? () => onSelectCell(entry.cell) : undefined}
          >
            <View style={[styles.labelWrap, { borderColor: entry.cell.color, opacity: fillOpacity }]}>
              <Text style={styles.labelText}>{entry.cell.count}</Text>
            </View>
          </Marker>,
        ];
      });

  return [...polygons, ...labels];
}

function HeatMapOverlayInner({
  view,
  geometryLod,
  heatLayer,
  cells,
  heatCrossfade = null,
  showLabels = true,
  onSelectCell,
}: Props) {
  const incomingParts = useMemo(
    () => buildHeatPolygonParts(cells, geometryLod),
    [cells, geometryLod],
  );

  const outgoingLod = heatCrossfade
    ? geometryLodForHeatLayer(heatCrossfade.fromLayer)
    : geometryLod;
  const outgoingParts = useMemo(
    () =>
      heatCrossfade
        ? buildHeatPolygonParts(heatCrossfade.fromCells, outgoingLod)
        : [],
    [heatCrossfade, outgoingLod],
  );

  const weights = heatCrossfade
    ? heatCrossfadeWeights(heatCrossfade.progress)
    : { incoming: 1, outgoing: 0 };

  return (
    <>
      {weights.outgoing > 0.02
        ? renderHeatParts(
            outgoingParts,
            view,
            heatCrossfade!.fromLayer,
            weights.outgoing,
            onSelectCell,
            "out-",
            false,
            new Set<string>(),
          )
        : null}
      {renderHeatParts(
        incomingParts,
        view,
        heatLayer,
        weights.incoming,
        onSelectCell,
        "in-",
        showLabels,
        new Set<string>(),
      )}
    </>
  );
}

const HeatMapOverlay = memo(HeatMapOverlayInner);
export default HeatMapOverlay;

const styles = StyleSheet.create({
  labelWrap: {
    backgroundColor: "rgba(15, 23, 42, 0.84)",
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 2,
    minWidth: 24,
    alignItems: "center",
  },
  labelText: {
    color: "#f8fafc",
    fontSize: 11,
    fontWeight: "800",
  },
});