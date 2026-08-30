import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map<string, string>();

function installLocalStorageMock() {
  (globalThis as { window?: { localStorage: Storage } }).window = {
    localStorage: {
      getItem: (key: string) => mem.get(key) ?? null,
      setItem: (key: string, value: string) => {
        mem.set(key, value);
      },
      removeItem: (key: string) => {
        mem.delete(key);
      },
      clear: () => mem.clear(),
      key: () => null,
      length: 0,
    } as Storage,
  };
}

beforeEach(() => {
  mem.clear();
  installLocalStorageMock();
});

test("purchaseOneTime returns one_time tier", async () => {
  const { purchaseOneTime, readSupportTier } = await import("./purchases");
  const result = await purchaseOneTime();
  assert.equal(result.ok, true);
  assert.equal(result.tier, "one_time");
  assert.equal(await readSupportTier(), "one_time");
});

test("purchaseMonthly returns monthly tier", async () => {
  const { purchaseMonthly, readSupportTier } = await import("./purchases");
  const result = await purchaseMonthly();
  assert.equal(result.ok, true);
  assert.equal(result.tier, "monthly");
  assert.equal(await readSupportTier(), "monthly");
});
