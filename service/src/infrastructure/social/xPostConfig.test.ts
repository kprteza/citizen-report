import { test } from "node:test";
import assert from "node:assert/strict";
import { readXPostIncludeMapLinks, readXPostTestingMode } from "./xPostConfig.js";

test("map links default off", () => {
  assert.equal(readXPostIncludeMapLinks({}), false);
  assert.equal(readXPostIncludeMapLinks({ X_POST_INCLUDE_MAP_LINKS: "" }), false);
  assert.equal(readXPostIncludeMapLinks({ X_POST_INCLUDE_MAP_LINKS: "0" }), false);
  assert.equal(readXPostIncludeMapLinks({ X_POST_INCLUDE_MAP_LINKS: "false" }), false);
});

test("map links on when env is truthy", () => {
  assert.equal(readXPostIncludeMapLinks({ X_POST_INCLUDE_MAP_LINKS: "1" }), true);
  assert.equal(readXPostIncludeMapLinks({ X_POST_INCLUDE_MAP_LINKS: "true" }), true);
  assert.equal(readXPostIncludeMapLinks({ X_POST_INCLUDE_MAP_LINKS: "yes" }), true);
});

test("testing mode is detected from env", () => {
  assert.equal(readXPostTestingMode({}), false);
  assert.equal(readXPostTestingMode({ X_POST_TESTING: "1" }), true);
  assert.equal(readXPostTestingMode({ X_POST_TESTING: "true" }), true);
});
