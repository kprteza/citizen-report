import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ProcessReportUseCase } from "./processReport.js";
import { SubmitReportUseCase, type SubmitReportInput } from "./submitReport.js";
import type { GeoPoint } from "../domain/geo.js";
import { InMemoryReportRepository } from "../infrastructure/repositories/inMemoryReportRepository.js";
import {
  FakeMapRenderer,
  FakeSocialPoster,
  FixedClock,
  InMemoryImageStore,
  SequentialIdGenerator,
} from "../infrastructure/fakes.js";
import {
  PrefixedSocialPoster,
  TESTING_POST_PREFIX,
} from "../infrastructure/social/prefixedSocialPoster.js";

const TOKYO: GeoPoint = { latitude: 35.6812, longitude: 139.7671 };

let repo: InMemoryReportRepository;
let innerPoster: FakeSocialPoster;
let poster: PrefixedSocialPoster;
let clock: FixedClock;

function buildSubmit() {
  const processor = new ProcessReportUseCase({
    repository: repo,
    mapRenderer: new FakeMapRenderer(),
    socialPoster: poster,
  });
  return new SubmitReportUseCase({
    repository: repo,
    imageStore: new InMemoryImageStore(),
    clock,
    idGenerator: new SequentialIdGenerator("rep"),
    processor,
    country: "JP",
  });
}

function input(overrides: Partial<SubmitReportInput> = {}): SubmitReportInput {
  return {
    deviceId: "device-A",
    issueType: "illegal_garbage_dumping",
    location: TOKYO,
    ...overrides,
  };
}

function assertTestingPost(text: string) {
  assert.match(text, new RegExp(`^${TESTING_POST_PREFIX.replace(/[[\]]/g, "\\$&")} `));
  assert.doesNotMatch(text, /@\w/);
}

beforeEach(() => {
  repo = new InMemoryReportRepository();
  innerPoster = new FakeSocialPoster();
  poster = new PrefixedSocialPoster(innerPoster);
  clock = new FixedClock(new Date("2026-08-29T12:00:00Z"));
});

test("single garbage report does not post", async () => {
  const submit = buildSubmit();
  const result = await submit.execute(input({ deviceId: "dev-1" }));
  assert.equal(result.status, "accepted");
  if (result.status !== "accepted") return;
  assert.equal(result.processing.kind, "no_match");
  assert.equal(innerPoster.posts.length, 0);
});

test("duplicate from same device is discarded", async () => {
  const submit = buildSubmit();
  await submit.execute(input({ deviceId: "dev-dup" }));
  clock.set(new Date("2026-08-29T12:05:00Z"));
  const second = await submit.execute(input({ deviceId: "dev-dup" }));
  assert.equal(second.status, "discarded_duplicate");
  assert.equal(innerPoster.posts.length, 0);
});

test("colocated garbage posts with [testing] prefix and no @-mentions", async () => {
  const submit = buildSubmit();
  await submit.execute(input({ deviceId: "dev-a" }));
  const second = await submit.execute(
    input({
      deviceId: "dev-b",
      location: { latitude: 35.68125, longitude: 139.7671 },
    }),
  );
  assert.equal(second.status, "accepted");
  if (second.status !== "accepted") return;
  assert.equal(second.processing.kind, "posted");
  assert.equal(innerPoster.posts.length, 1);
  assertTestingPost(innerPoster.posts[0].text);
  assert.match(innerPoster.posts[0].text, /不法投棄ゴミ/);
});

test("biker gang correlates with observedAt gap and testing prefix", async () => {
  const submit = buildSubmit();
  clock.set(new Date("2026-08-29T11:30:00Z"));
  await submit.execute(
    input({
      deviceId: "bg-1",
      issueType: "biker_gang",
      observedAt: "2026-08-29T11:30:00Z",
    }),
  );
  clock.set(new Date("2026-08-29T12:00:00Z"));
  const second = await submit.execute(
    input({
      deviceId: "bg-2",
      issueType: "biker_gang",
      location: { latitude: 35.7262, longitude: 139.7671 },
      observedAt: "2026-08-29T12:00:00Z",
    }),
  );
  assert.equal(second.status, "accepted");
  if (second.status !== "accepted") return;
  assert.equal(second.processing.kind, "posted");
  assert.equal(innerPoster.posts.length, 1);
  assertTestingPost(innerPoster.posts[0].text);
  assert.match(innerPoster.posts[0].text, /暴走族/);
});

test("bear suspected then thread reply both prefixed", async () => {
  const submit = buildSubmit();
  const first = await submit.execute(
    input({ deviceId: "bear-1", issueType: "bear_sighting" }),
  );
  assert.equal(first.status, "accepted");
  if (first.status !== "accepted") return;
  assert.equal(first.processing.kind, "posted");
  assert.equal(first.processing.phase, "suspected");

  const second = await submit.execute(
    input({
      deviceId: "bear-2",
      issueType: "bear_sighting",
      location: { latitude: 35.68125, longitude: 139.7671 },
    }),
  );
  assert.equal(second.status, "accepted");
  if (second.status !== "accepted") return;
  assert.equal(second.processing.kind, "posted");
  assert.equal(second.processing.phase, "reply");
  assert.equal(innerPoster.posts.length, 2);
  for (const post of innerPoster.posts) assertTestingPost(post.text);
});

test("noise nuisance pair posts confirmed map with testing prefix", async () => {
  const submit = buildSubmit();
  const loc = { latitude: 35.7, longitude: 139.75 };
  await submit.execute(input({ deviceId: "noise-1", issueType: "noise_nuisance", location: loc }));
  const second = await submit.execute(
    input({
      deviceId: "noise-2",
      issueType: "noise_nuisance",
      location: { latitude: 35.70002, longitude: 139.75001 },
    }),
  );
  assert.equal(second.status, "accepted");
  if (second.status !== "accepted") return;
  assert.equal(second.processing.kind, "posted");
  assert.equal(innerPoster.posts.length, 1);
  assertTestingPost(innerPoster.posts[0].text);
  assert.match(innerPoster.posts[0].text, /騒音/);
});
