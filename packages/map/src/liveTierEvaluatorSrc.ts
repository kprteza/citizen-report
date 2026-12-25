/**
 * Real JavaScript source for the MapLibre WebView live-tier evaluator.
 *
 * Do **not** embed `evaluateSheetFromPayload.toString()` — Hermes compiles the
 * TS function to bytecode and `Function#toString()` becomes `{ [bytecode] }`,
 * which throws `bytecode is not defined` inside the WebView.
 */
export const EVALUATE_SHEET_SRC = `function evaluateSheetFromPayload(view, payload) {
  var enter = 0.5;
  var south = view.latitude - view.latitudeDelta / 2;
  var north = view.latitude + view.latitudeDelta / 2;
  var west = view.longitude - view.longitudeDelta / 2;
  var east = view.longitude + view.longitudeDelta / 2;
  var viewArea =
    Math.abs(view.latitudeDelta * 111.32) *
    Math.abs(view.longitudeDelta * 111.32 * Math.cos((view.latitude * Math.PI) / 180));

  function project(lat, lng) {
    return {
      x: lng * 111.32 * Math.cos((view.latitude * Math.PI) / 180),
      y: lat * 111.32,
    };
  }
  var n = project(north, view.longitude).y;
  var s = project(south, view.longitude).y;
  var e = project(view.latitude, east).x;
  var w = project(view.latitude, west).x;

  function shoelace(points) {
    var area = 0;
    for (var i = 0; i < points.length; i++) {
      var next = points[(i + 1) % points.length];
      var cur = points[i];
      area += cur.x * next.y - next.x * cur.y;
    }
    return Math.abs(area) / 2;
  }
  function clip(poly, inside, cross) {
    var out = [];
    for (var i = 0; i < poly.length; i++) {
      var current = poly[i];
      var previous = poly[(i + poly.length - 1) % poly.length];
      var currentIn = inside(current);
      var previousIn = inside(previous);
      if (currentIn) {
        if (!previousIn) out.push(cross(previous, current));
        out.push(current);
      } else if (previousIn) {
        out.push(cross(previous, current));
      }
    }
    return out;
  }
  function clipToRect(poly) {
    var lerp = function (a, b, t) {
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    };
    var next = clip(poly, function (p) { return p.x >= w; }, function (a, b) { return lerp(a, b, (w - a.x) / (b.x - a.x || 1e-9)); });
    next = clip(next, function (p) { return p.x <= e; }, function (a, b) { return lerp(a, b, (e - a.x) / (b.x - a.x || 1e-9)); });
    next = clip(next, function (p) { return p.y >= s; }, function (a, b) { return lerp(a, b, (s - a.y) / (b.y - a.y || 1e-9)); });
    return clip(next, function (p) { return p.y <= n; }, function (a, b) { return lerp(a, b, (n - a.y) / (b.y - a.y || 1e-9)); });
  }
  function bboxFraction(bbox) {
    if (viewArea <= 0) return 0;
    var latSpan = Math.max(0, Math.min(north, bbox[2]) - Math.max(south, bbox[0]));
    var lngSpan = Math.max(0, Math.min(east, bbox[3]) - Math.max(west, bbox[1]));
    var mid = (Math.max(south, bbox[0]) + Math.min(north, bbox[2])) / 2;
    var overlap = latSpan * 111.32 * lngSpan * 111.32 * Math.cos((mid * Math.PI) / 180);
    return overlap / viewArea;
  }
  function bboxFullyInside(bbox) {
    var eps = 1e-7;
    return (
      bbox[0] >= south - eps &&
      bbox[2] <= north + eps &&
      bbox[1] >= west - eps &&
      bbox[3] <= east + eps
    );
  }
  function landAndBox(rings) {
    var land = 0;
    var bboxArea = 0;
    var rectW = e - w;
    var rectH = n - s;
    if (rectW <= 0 || rectH <= 0 || viewArea <= 0) return { land: 0, box: 0 };
    for (var r = 0; r < rings.length; r++) {
      var ring = rings[r];
      var projected = [];
      for (var p = 0; p < ring.length; p++) projected.push(project(ring[p][0], ring[p][1]));
      var clipped = clipToRect(projected);
      if (clipped.length < 2) continue;
      if (clipped.length >= 3) land += shoelace(clipped) / viewArea;
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (var c = 0; c < clipped.length; c++) {
        var point = clipped[c];
        if (point.x < minX) minX = point.x;
        if (point.x > maxX) maxX = point.x;
        if (point.y < minY) minY = point.y;
        if (point.y > maxY) maxY = point.y;
      }
      var ringBox = Math.min(1, (maxY - minY) / rectH) * Math.min(1, (maxX - minX) / rectW);
      if (ringBox > bboxArea) bboxArea = ringBox;
    }
    return { land: land, box: bboxArea };
  }

  var region = 0;
  for (var m = 0; m < payload.macros.length; m++) {
    var macro = payload.macros[m];
    if (bboxFraction(macro.bbox) <= 0) continue;
    var fp = landAndBox(macro.rings);
    var covered = Math.max(fp.land, fp.box);
    if (covered > region) region = covered;
  }

  var prefLand = 0;
  if (payload.prefsReady) {
    for (var pr = 0; pr < payload.prefs.length; pr++) {
      var pref = payload.prefs[pr];
      if (bboxFraction(pref.bbox) <= 0) continue;
      var land = landAndBox(pref.rings).land;
      if (land > prefLand) prefLand = land;
    }
  }

  var solo = 0;
  if (payload.prefsReady) {
    var full = [];
    for (var pf = 0; pf < payload.prefs.length; pf++) {
      if (bboxFullyInside(payload.prefs[pf].mainBox)) full.push(payload.prefs[pf]);
    }
    if (full.length >= 2) solo = 0;
    else {
      var focus = null;
      for (var pc = 0; pc < payload.prefs.length; pc++) {
        var boxPref = payload.prefs[pc];
        var mbox = boxPref.mainBox;
        if (
          view.latitude >= mbox[0] &&
          view.latitude <= mbox[2] &&
          view.longitude >= mbox[1] &&
          view.longitude <= mbox[3]
        ) {
          focus = boxPref;
          break;
        }
      }
      if (focus) {
        var fbox = focus.mainBox;
        var inside =
          view.latitudeDelta + 1e-7 < (fbox[2] - fbox[0]) * 1.2 &&
          view.longitudeDelta + 1e-7 < (fbox[3] - fbox[1]) * 1.2;
        if (inside || bboxFraction(fbox) >= 0.35) solo = 1;
      }
    }
  }

  var heat;
  if (prefLand >= enter || solo >= enter) heat = "municipality";
  else if (region >= enter) heat = "prefecture";
  else heat = "macro";

  var muni = 0;
  if (heat === "municipality") {
    for (var ci = 0; ci < payload.munis.length; ci++) {
      var frac = bboxFraction(payload.munis[ci].bbox);
      if (frac > muni) muni = frac;
    }
  }
  var street = heat === "municipality" && muni >= enter;
  return { heat: heat, street: street };
}`;
