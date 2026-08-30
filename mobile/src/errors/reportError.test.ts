import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { errorMessage, normalizeError } from "./normalizeError";
import {
  clearPendingErrorReports,
  getPendingErrorReports,
  reportError,
  sendErrorReportsToServer,
} from "./reportError";

describe("normalizeError", () => {
  it("passes through Error instances", () => {
    const err = new Error("boom");
    assert.equal(normalizeError(err), err);
  });

  it("wraps strings", () => {
    assert.equal(normalizeError("oops").message, "oops");
  });
});

describe("errorMessage", () => {
  it("returns message from unknown values", () => {
    assert.equal(errorMessage(42, "fallback"), "42");
  });
});

describe("reportError", () => {
  it("stores records for later server upload", () => {
    clearPendingErrorReports();
    reportError(new Error("test"), { area: "unit", action: "demo" });
    assert.equal(getPendingErrorReports().length, 1);
    assert.equal(getPendingErrorReports()[0]?.message, "test");
    assert.equal(getPendingErrorReports()[0]?.context.area, "unit");
  });

  it("sendErrorReportsToServer is a stub", async () => {
    assert.deepEqual(await sendErrorReportsToServer(), { sent: 0 });
  });
});
