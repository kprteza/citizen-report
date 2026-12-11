import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { ProcessReportUseCase } from "../../application/processReport.js";
import { SubmitReportUseCase } from "../../application/submitReport.js";
import { ListReportsUseCase } from "../../application/listReports.js";
import { GetHeatMapUseCase } from "../../application/getHeatMap.js";
import { ApiKeyAuthenticator } from "../../infrastructure/auth/apiKeyAuthenticator.js";
import {
  FakeMapRenderer,
  FakeSocialPoster,
  InMemoryImageStore,
  RandomIdGenerator,
  SystemClock,
} from "../../infrastructure/fakes.js";
import { InMemoryReportRepository } from "../../infrastructure/repositories/inMemoryReportRepository.js";
import { InMemoryHeatCountRepository } from "../../infrastructure/repositories/inMemoryHeatCountRepository.js";
import { createHttpApp } from "./server.js";
import { SubmitContactUseCase } from "../../application/submitContact.js";
import {
  InMemoryContactMessageRepository,
} from "../../infrastructure/repositories/postgresContactRepository.js";

const TOKEN = "test-token";
let server: Server;
let baseUrl: string;
let repo: InMemoryReportRepository;
let heat: InMemoryHeatCountRepository;
let poster: FakeSocialPoster;

function buildApp() {
  repo = new InMemoryReportRepository();
  heat = new InMemoryHeatCountRepository();
  poster = new FakeSocialPoster();
  const processor = new ProcessReportUseCase({
    repository: repo,
    mapRenderer: new FakeMapRenderer(),
    socialPoster: poster,
  });
  const submit = new SubmitReportUseCase({
    repository: repo,
    heatCounts: heat,
    imageStore: new InMemoryImageStore(),
    clock: new SystemClock(),
    idGenerator: new RandomIdGenerator(),
    processor,
    country: "JP",
  });
  const listReports = new ListReportsUseCase(repo);
  const getHeatMap = new GetHeatMapUseCase(heat);
  const submitContact = new SubmitContactUseCase({
    repository: new InMemoryContactMessageRepository(),
    clock: new SystemClock(),
    idGenerator: new RandomIdGenerator(),
  });
  const authenticator = new ApiKeyAuthenticator({ [TOKEN]: "mobile-app" });
  return createHttpApp({ submit, listReports, getHeatMap, submitContact, authenticator });
}

async function jsonBody<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

async function postReport(body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${baseUrl}/api/v1/reports`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${TOKEN}`,
      "x-device-id": "device-A",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function garbageAt(lat: number, lng: number) {
  return {
    issueType: "illegal_garbage_dumping",
    latitude: lat,
    longitude: lng,
  };
}

before(() => {
  const app = buildApp();
  return new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      resolve();
    });
  });
});

after(() => server.close());

test("GET /health returns service status", async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const body = await jsonBody<{
    status: string;
    service: string;
    version: string;
    time: string;
  }>(res);
  assert.equal(body.status, "ok");
  assert.equal(body.service, "citizen-report-api");
  assert.equal(body.version, "v1");
  assert.ok(body.time);
});

test("GET /api/v1/health mirrors /health", async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(res.status, 200);
  const body = await jsonBody<{ status: string }>(res);
  assert.equal(body.status, "ok");
});

test("rejects unauthenticated requests", async () => {
  const res = await fetch(`${baseUrl}/api/v1/reports`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-device-id": "d" },
    body: JSON.stringify(garbageAt(35.6, 139.7)),
  });
  assert.equal(res.status, 401);
});

test("rejects requests without a device id", async () => {
  const res = await fetch(`${baseUrl}/api/v1/reports`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${TOKEN}`,
    },
    body: JSON.stringify(garbageAt(35.6, 139.7)),
  });
  assert.equal(res.status, 400);
});

test("rejects invalid issue types", async () => {
  const res = await postReport({ issueType: "nope", latitude: 35.6, longitude: 139.7 });
  assert.equal(res.status, 400);
});

test("accepts a valid report", async () => {
  const res = await postReport(garbageAt(35.61, 139.71), { "x-device-id": "dev-accept" });
  assert.equal(res.status, 201);
  const body = await jsonBody<{ status: string; report: { id: string } }>(res);
  assert.equal(body.status, "accepted");
  assert.ok(body.report.id);
});

test("silently discards duplicates with a 202", async () => {
  const loc = garbageAt(35.62, 139.72);
  const first = await postReport(loc, { "x-device-id": "dev-dupe" });
  assert.equal(first.status, 201);
  const second = await postReport(loc, { "x-device-id": "dev-dupe" });
  assert.equal(second.status, 202);
  const body = await jsonBody<{ status: string }>(second);
  assert.equal(body.status, "duplicate_discarded");
});

test("correlates co-located reports from different devices and posts to X", async () => {
  const before = poster.posts.length;
  await postReport(garbageAt(35.63, 139.73), { "x-device-id": "dev-1" });
  const res = await postReport(garbageAt(35.63001, 139.73), { "x-device-id": "dev-2" });
  const body = await jsonBody<{
    correlation: { correlated: boolean; postUrl?: string };
  }>(res);
  assert.equal(res.status, 201);
  assert.equal(body.correlation.correlated, true);
  assert.ok(body.correlation.postUrl);
  assert.equal(poster.posts.length, before + 1);
});

test("GET /api/v1/reports is publicly readable for the live map", async () => {
  const res = await fetch(`${baseUrl}/api/v1/reports`);
  assert.equal(res.status, 200);
});

test("GET /api/v1/reports returns unique issues (collapses correlated)", async () => {
  // Two co-located garbage reports from different devices: the second correlates
  // and must be collapsed, so only one unique issue is returned for that spot.
  await postReport(garbageAt(34.5, 135.0), { "x-device-id": "uniq-1" });
  await postReport(garbageAt(34.50001, 135.0), { "x-device-id": "uniq-2" });

  const res = await fetch(
    `${baseUrl}/api/v1/reports?issueType=illegal_garbage_dumping&bbox=134.9,34.4,135.1,34.6`,
    { headers: { authorization: `Bearer ${TOKEN}` } },
  );
  assert.equal(res.status, 200);
  const list = await jsonBody<{ id: string }[]>(res);
  assert.equal(list.length, 1, "correlated colocated report should be collapsed");
});

test("lists issue types without authentication", async () => {
  const res = await fetch(`${baseUrl}/api/v1/issue-types`);
  assert.equal(res.status, 200);
  const body = await jsonBody<{ types: { value: string }[] }>(res);
  assert.equal(body.types.length, 7);
  assert.ok(body.types.some((t) => t.value === "biker_gang"));
});

test("GET /api/v1/reports/heatmap accepts a time cutoff", async () => {
  const since = new Date().toISOString();
  const res = await fetch(
    `${baseUrl}/api/v1/reports/heatmap?layer=macro&since=${encodeURIComponent(since)}`,
  );
  assert.equal(res.status, 200);
  const body = await jsonBody<{ cells: unknown[] }>(res);
  assert.ok(Array.isArray(body.cells));
});

test("GET /api/v1/reports/heatmap is publicly readable for the live map", async () => {
  const res = await fetch(`${baseUrl}/api/v1/reports/heatmap?layer=prefecture`);
  assert.equal(res.status, 200);
});

test("GET /api/v1/reports/heatmap returns pre-aggregated counts", async () => {
  await postReport(garbageAt(35.7883, 139.2944), { "x-device-id": "heat-1" });
  await postReport(garbageAt(35.6812, 139.7671), { "x-device-id": "heat-2" });

  const res = await fetch(
    `${baseUrl}/api/v1/reports/heatmap?layer=prefecture&issueType=illegal_garbage_dumping`,
    { headers: { authorization: `Bearer ${TOKEN}` } },
  );
  assert.equal(res.status, 200);
  const body = await jsonBody<{
    layer: string;
    cells: { regionId: string; count: number }[];
  }>(res);
  assert.equal(body.layer, "prefecture");
  const tokyo = body.cells.find((c) => c.regionId === "tokyo");
  assert.ok(tokyo && tokyo.count >= 2, "Tokyo should include Ōme and Shinjuku garbage reports");
});
