/** Flat slate canvas — neighbor land matches ocean until prefecture overlay paints Japan. */
export const GREY_BASE_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#1e293b" }] },
  { elementType: "geometry.fill", stylers: [{ color: "#1e293b" }] },
  { elementType: "geometry.stroke", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#1e293b" }] },
  { featureType: "landscape", elementType: "geometry", stylers: [{ color: "#1e293b" }] },
  { featureType: "landscape.man_made", stylers: [{ visibility: "off" }] },
  { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#1e293b" }] },
  { featureType: "administrative", stylers: [{ visibility: "off" }] },
  { elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", stylers: [{ visibility: "off" }] },
];

/** @deprecated Use GREY_BASE_MAP_STYLE */
export const MINIMAL_MAP_STYLE = GREY_BASE_MAP_STYLE;

/** Google Maps style — progressive street, station, and neighborhood labels when zoomed in. */
export const DETAIL_MAP_STYLE = [
  { featureType: "poi.business", stylers: [{ visibility: "off" }] },
  { featureType: "poi.attraction", stylers: [{ visibility: "off" }] },
  { featureType: "poi.place_of_worship", stylers: [{ visibility: "off" }] },
  { featureType: "poi.sports_complex", stylers: [{ visibility: "off" }] },
  { featureType: "transit.station", elementType: "labels.text", stylers: [{ visibility: "on" }] },
  { featureType: "road", elementType: "labels.text", stylers: [{ visibility: "on" }] },
];

/** Web map uses a flat background color — no raster basemap / satellite. */
export const WEB_MAP_BACKGROUND = "#1e293b";
export const WEB_JAPAN_LAND_FILL = "#475569";
