import { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Polygon, Marker } from "react-native-maps";
import {
  boundaryLabel,
  boundaryRings,
  getMacroBoundary,
  getMunicipalityBoundary,
  getPrefectureBoundary,
  macroLabelCoordinate,
} from "../../regions/boundaries";
import type { HeatCellView } from "./types";

const FILL_OPACITY = "85";

interface Props {
  cells: HeatCellView[];
  showLabels?: boolean;
}

function fillColor(hex: string): string {
  return hex.length === 7 ? `${hex}${FILL_OPACITY}` : hex;
}

function HeatMapOverlayInner({ cells, showLabels = true }: Props) {
  const rendered = useMemo(
    () =>
      cells.flatMap((cell) => {
        if (cell.layer === "macro") {
          return getMacroBoundary(cell.id).map((shape) => ({
            cell,
            partId: shape.partId,
            rings: boundaryRings(shape),
            label: boundaryLabel(shape),
          }));
        }
        const shape =
          cell.layer === "prefecture"
            ? getPrefectureBoundary(cell.id)
            : getMunicipalityBoundary(cell.id);
        if (!shape) return [];
        return [
          {
            cell,
            partId: cell.id,
            rings: boundaryRings(shape),
            label: boundaryLabel(shape),
          },
        ];
      }),
    [cells],
  );

  return (
    <>
      {rendered.flatMap((entry) =>
        entry.rings.map((ring, ringIndex) => (
          <Polygon
            key={`${entry.cell.id}-${entry.partId}-${ringIndex}`}
            coordinates={ring}
            fillColor={fillColor(entry.cell.color)}
            strokeColor={entry.cell.color}
            strokeWidth={1.5}
            tappable={false}
          />
        )),
      )}
      {showLabels
        ? cells.flatMap((cell) => {
            if (cell.count <= 0) return [];
            const coordinate =
              cell.layer === "macro"
                ? macroLabelCoordinate(cell.id)
                : cell.layer === "prefecture"
                  ? (() => {
                      const shape = getPrefectureBoundary(cell.id);
                      return shape ? boundaryLabel(shape) : undefined;
                    })()
                  : (() => {
                      const shape = getMunicipalityBoundary(cell.id);
                      return shape ? boundaryLabel(shape) : undefined;
                    })();
            if (!coordinate) return [];
            return [
              <Marker
                key={`${cell.id}-label`}
                coordinate={coordinate}
                tracksViewChanges={false}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                <View style={styles.labelWrap}>
                  <Text style={styles.labelText}>{cell.count}</Text>
                </View>
              </Marker>,
            ];
          })
        : null}
    </>
  );
}

const HeatMapOverlay = memo(HeatMapOverlayInner);
export default HeatMapOverlay;

const styles = StyleSheet.create({
  labelWrap: {
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    minWidth: 22,
    alignItems: "center",
  },
  labelText: {
    color: "#f8fafc",
    fontSize: 11,
    fontWeight: "800",
  },
});
