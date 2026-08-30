import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { renderOsmStaticMap } from "./osmStaticMapRenderer.js";

test("renderOsmStaticMap returns a PNG buffer", async () => {
  const tile = await sharp({
    create: { width: 256, height: 256, channels: 3, background: "#cccccc" },
  })
    .png()
    .toBuffer();

  const data = await renderOsmStaticMap(
    {
      points: [
        { latitude: 35.6812, longitude: 139.7671 },
        { latitude: 35.6896, longitude: 139.7006 },
      ],
      drawPath: true,
    },
    {
      width: 256,
      height: 256,
      fetcher: async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.byteLength),
      }),
    },
  );
  assert.ok(data.length > 100);
  assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
});
