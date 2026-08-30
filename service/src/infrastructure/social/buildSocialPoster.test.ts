import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeSocialPoster } from "../fakes.js";
import { buildSocialPoster } from "./buildSocialPoster.js";
import { PrefixedSocialPoster, TESTING_POST_PREFIX } from "./prefixedSocialPoster.js";

test("testing mode uses prefixed fake poster", async () => {
  const poster = buildSocialPoster({
    X_POST_TESTING: "1",
    X_CLIENT_ID: "id",
    X_CLIENT_SECRET: "secret",
    X_ACCESS_TOKEN: "token",
  });
  assert.ok(poster instanceof PrefixedSocialPoster);

  const result = await poster.post({ text: "【シチズン・レポート】hello" });
  assert.match(result.url, /^https:\/\/x\.com\/citizenreport\/status\/post-/);
  assert.match(result.id, /^post-/);
});

test("production mode uses real poster when X credentials present", () => {
  const poster = buildSocialPoster({
    X_POST_TESTING: "0",
    X_CLIENT_ID: "id",
    X_CLIENT_SECRET: "secret",
    X_ACCESS_TOKEN: "token",
  });
  assert.equal(poster.constructor.name, "XSocialPoster");
});

test("PrefixedSocialPoster does not double-prefix", async () => {
  const inner = new FakeSocialPoster();
  const poster = new PrefixedSocialPoster(inner, TESTING_POST_PREFIX);
  await poster.post({ text: `${TESTING_POST_PREFIX} already` });
  assert.equal(inner.posts[0].text, `${TESTING_POST_PREFIX} already`);
});
