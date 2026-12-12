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

/** Shown only until the raster tiles arrive. */
export const WEB_MAP_BACKGROUND = "#d5e3ee";
export const WEB_JAPAN_LAND_FILL = "#f4f1ea";

/**
 * Light street and terrain map. Carto's public raster tiles now require an API
 * key and return a watermark, so this uses Esri's World Topo Map (z/y/x).
 */
export const BASEMAP_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}";
export const BASEMAP_ATTRIBUTION = "Tiles © Esri";
