import { test } from "node:test";
import assert from "node:assert/strict";
import { reportsAreSuperset } from "./timeFilterSuperset";

test("All time report ids are a strict superset of 30 days for the same viewport", () => {
  const thirty = [{ id: "warn" }, { id: "bear" }, { id: "bike" }];
  const all = [{ id: "older" }, ...thirty, { id: "oldest" }];
  assert.equal(reportsAreSuperset(all, thirty), true);
  assert.equal(reportsAreSuperset(thirty, all), false);
  assert.equal(
    reportsAreSuperset(
      [
        { id: "older" },
        { id: "warn" },
        { id: "bike" },
      ],
      thirty,
    ),
    false,
  );
});
