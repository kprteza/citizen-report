/**
 * Stay under Android's ~1MB Binder transaction limit. 400 KB is large enough
 * that MapLibre UMD is 3 round-trips instead of 7, and still safe after JSON
 * escaping.
 */
export const MAPLIBRE_INJECT_CHUNK = 400_000;

export function payloadChunks(value: string, size = MAPLIBRE_INJECT_CHUNK): string[] {
  if (!value) return [""];
  const out: string[] = [];
  for (let i = 0; i < value.length; i += size) out.push(value.slice(i, i + size));
  return out;
}

export function appendPayloadScript(globalName: string, chunk: string): string {
  return `window.${globalName}=(window.${globalName}||"")+${JSON.stringify(chunk)}`;
}
