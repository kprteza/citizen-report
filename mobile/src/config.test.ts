import { test } from "node:test";
import assert from "node:assert/strict";
import { externalDonationsEnabledFromEnv, resolveApiBaseUrl } from "./config";

test("resolveApiBaseUrl uses same-origin for public site dashboard export", () => {
  assert.equal(
    resolveApiBaseUrl({ EXPO_PUBLIC_SITE_DASHBOARD: "1" }),
    "",
  );
  assert.equal(
    resolveApiBaseUrl({
      EXPO_PUBLIC_SITE_DASHBOARD: "1",
      EXPO_PUBLIC_API_BASE_URL: "https://api.example.com/",
    }),
    "https://api.example.com",
  );
  assert.equal(resolveApiBaseUrl({}), "https://citizen-report-japan.com");
  assert.equal(resolveApiBaseUrl({}, "citizen-report-japan.com"), "");
  assert.equal(resolveApiBaseUrl({}, "localhost"), "http://localhost:4000");
  assert.equal(resolveApiBaseUrl({ EXPO_PUBLIC_API_BASE_URL: "same-origin" }), "");
});

test("externalDonationsEnabledFromEnv is true unless explicitly false", () => {
  assert.equal(externalDonationsEnabledFromEnv(undefined), true);
  assert.equal(externalDonationsEnabledFromEnv("true"), true);
  assert.equal(externalDonationsEnabledFromEnv("false"), false);
});