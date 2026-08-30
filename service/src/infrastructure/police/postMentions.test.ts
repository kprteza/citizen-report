import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPoliceMention, StaticPoliceDirectory } from "./postMentions.js";

test("formatPoliceMention (dead code) formats handle suffix", () => {
  assert.equal(formatPoliceMention("@MPD_koho"), " @MPD_koho");
  assert.equal(formatPoliceMention(null), "");
});

test("StaticPoliceDirectory (dead code) returns fixed handle", async () => {
  const dir = new StaticPoliceDirectory("@KeishichoPR");
  assert.equal(await dir.handleFor({ latitude: 35.6, longitude: 139.7 }), "@KeishichoPR");
});
