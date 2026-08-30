import { test } from "node:test";
import assert from "node:assert/strict";
import { composeColocationPost, composeMovementPost } from "./postContent.js";
import type { Report } from "./report.js";

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: "r1",
    deviceId: "d1",
    issueType: "biker_gang",
    latitude: 35.6812,
    longitude: 139.7671,
    note: null,
    photoKey: null,
    observedAt: "2026-08-29T12:00:00Z",
    createdAt: "2026-08-29T12:00:00Z",
    country: "JP",
    isCorrelated: false,
    macroRegionCode: null,
    prefectureCode: null,
    municipalityLgCode: null,
    ...overrides,
  };
}

test("movement post with map links is Japanese", () => {
  const prior = report({
    id: "p",
    latitude: 35.63,
    longitude: 139.73,
    createdAt: "2026-08-29T11:30:00Z",
  });
  const target = report({ id: "t", createdAt: "2026-08-29T12:00:00Z" });
  const text = composeMovementPost({
    target,
    prior,
    distanceKm: 5.2,
    elapsedHours: 0.5,
    includeMapLinks: true,
  });
  assert.match(text, /【シチズン・レポート】/);
  assert.match(text, /暴走族/);
  assert.match(text, /5\.2km/);
  assert.match(text, /30分/);
  assert.match(text, /google\.com\/maps\/dir\//);
  assert.match(text, /google\.com\/maps\?q=/);
  assert.doesNotMatch(text, /@/);
  assert.doesNotMatch(text, /35\.68120, 139\.76710/);
});

test("movement post without map links uses attached-map copy", () => {
  const text = composeMovementPost({
    target: report(),
    prior: report({ id: "p", latitude: 35.63, longitude: 139.73 }),
    distanceKm: 5.2,
    elapsedHours: 0.5,
    includeMapLinks: false,
  });
  assert.match(text, /添付地図/);
  assert.doesNotMatch(text, /https?:\/\//);
  assert.doesNotMatch(text, /@/);
});

test("colocation post with map link", () => {
  const target = report({ issueType: "illegal_garbage_dumping" });
  const others = [report({ id: "a" }), report({ id: "b" })];
  const text = composeColocationPost({
    target,
    others,
    includeMapLinks: true,
  });
  assert.match(text, /【シチズン・レポート】/);
  assert.match(text, /不法投棄ゴミ/);
  assert.match(text, /3件/);
  assert.match(text, /google\.com\/maps\?q=35\.68120,139\.76710/);
  assert.doesNotMatch(text, /@/);
});

test("colocation post without map links uses attached-map copy", () => {
  const text = composeColocationPost({
    target: report({ issueType: "illegal_garbage_dumping" }),
    others: [report({ id: "a" })],
    includeMapLinks: false,
  });
  assert.match(text, /添付地図/);
  assert.doesNotMatch(text, /https?:\/\//);
  assert.doesNotMatch(text, /@/);
});
