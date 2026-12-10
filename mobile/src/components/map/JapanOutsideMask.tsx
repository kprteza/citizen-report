import { memo } from "react";
import { Polygon } from "react-native-maps";
import {
  OUTSIDE_MASK_COLOR,
  OUTSIDE_MASK_FILL_OPACITY,
  outsideJapanMaskRings,
} from "./japanMapLimits";
import { hexColorWithAlpha } from "./mapColors";

const FILL = hexColorWithAlpha(OUTSIDE_MASK_COLOR, OUTSIDE_MASK_FILL_OPACITY);

const MASK_RINGS = outsideJapanMaskRings();

/** Dims map tiles outside the Japan geographic frame. */
function JapanOutsideMaskInner() {
  return (
    <>
      {MASK_RINGS.map((ring, index) => (
        <Polygon
          key={`outside-japan-${index}`}
          coordinates={ring}
          fillColor={FILL}
          strokeColor="transparent"
          strokeWidth={0}
          tappable={false}
          zIndex={30}
        />
      ))}
    </>
  );
}

const JapanOutsideMask = memo(JapanOutsideMaskInner);
export default JapanOutsideMask;
