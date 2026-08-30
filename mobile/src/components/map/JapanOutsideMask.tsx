import { Polygon } from "react-native-maps";
import {
  OUTSIDE_MASK_COLOR,
  OUTSIDE_MASK_FILL_OPACITY,
  outsideJapanMaskRings,
} from "./japanMapLimits";

const FILL = `${OUTSIDE_MASK_COLOR}${Math.round(OUTSIDE_MASK_FILL_OPACITY * 255)
  .toString(16)
  .padStart(2, "0")}`;

/** Dims map tiles outside the Japan geographic frame. */
export default function JapanOutsideMask() {
  const rings = outsideJapanMaskRings();
  return (
    <>
      {rings.map((ring, index) => (
        <Polygon
          key={`outside-japan-${index}`}
          coordinates={ring}
          fillColor={FILL}
          strokeColor="transparent"
          strokeWidth={0}
          tappable={false}
        />
      ))}
    </>
  );
}
