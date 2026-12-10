import { memo } from "react";
import { Polygon } from "react-native-maps";
import { WEB_MAP_BACKGROUND } from "./minimalMapStyle";
import { neighborLandOccluderRings } from "./neighborLandOccluders";

const RINGS = neighborLandOccluderRings();

/** Hides neighboring countries that remain visible inside the Japan viewport hole (Google Maps). */
function NeighborLandOccluderInner() {
  return (
    <>
      {RINGS.map((ring, index) => (
        <Polygon
          key={`neighbor-occluder-${index}`}
          coordinates={ring}
          fillColor={WEB_MAP_BACKGROUND}
          strokeColor="transparent"
          strokeWidth={0}
          tappable={false}
          zIndex={40}
        />
      ))}
    </>
  );
}

const NeighborLandOccluder = memo(NeighborLandOccluderInner);
export default NeighborLandOccluder;