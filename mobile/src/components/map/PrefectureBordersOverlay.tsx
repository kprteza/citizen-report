import { memo, useMemo } from "react";
import { Polygon } from "react-native-maps";
import {
  type PrefectureDisplayLod,
  prefectureFillEntries,
} from "../../regions/boundaries/prefectureDisplay";
import { JAPAN_LAND_BASE_FILL } from "./prefectureBorders";

interface Props {
  lod: PrefectureDisplayLod;
}

/** Prefecture land fill from precomputed LOD rings (strokes drawn via {@link PrefectureBorderLinesOverlay}). */
function PrefectureBordersOverlayInner({ lod }: Props) {
  const entries = useMemo(() => prefectureFillEntries(lod), [lod]);

  return (
    <>
      {entries.flatMap((entry) =>
        entry.rings.map((ring, ringIndex) => (
          <Polygon
            key={`pref-fill-${entry.code}-${ringIndex}`}
            coordinates={ring}
            fillColor={JAPAN_LAND_BASE_FILL}
            strokeColor="transparent"
            strokeWidth={0}
            tappable={false}
            zIndex={50}
          />
        )),
      )}
    </>
  );
}

const PrefectureBordersOverlay = memo(PrefectureBordersOverlayInner);
export default PrefectureBordersOverlay;