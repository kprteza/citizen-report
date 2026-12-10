import { memo, useMemo } from "react";
import { Platform } from "react-native";
import { Geojson, type GeojsonProps } from "react-native-maps";
import {
  type PrefectureDisplayLod,
  prefectureBorderLineRings,
} from "../../regions/boundaries/prefectureDisplay";
import { PREFECTURE_BORDER_COLOR } from "./prefectureBorders";

interface Props {
  lod: PrefectureDisplayLod;
  strokeWidth: number;
  strokeColor?: string;
}

function borderLinesGeoJson(lines: ReturnType<typeof prefectureBorderLineRings>): GeojsonProps["geojson"] {
  return {
    type: "FeatureCollection",
    features: lines.map((line, index) => ({
      type: "Feature",
      id: String(index),
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: line.map((c) => [c.longitude, c.latitude]),
      },
    })),
  };
}

function PrefectureBorderLinesOverlayInner({
  lod,
  strokeWidth,
  strokeColor = PREFECTURE_BORDER_COLOR,
}: Props) {
  const geojson = useMemo(() => {
    const lines = prefectureBorderLineRings(lod);
    return borderLinesGeoJson(lines);
  }, [lod]);

  if (Platform.OS === "web") return null;

  return (
    <Geojson
      geojson={geojson}
      strokeColor={strokeColor}
      strokeWidth={strokeWidth}
      lineCap="round"
      lineJoin="round"
      zIndex={55}
    />
  );
}

const PrefectureBorderLinesOverlay = memo(PrefectureBorderLinesOverlayInner);
export default PrefectureBorderLinesOverlay;