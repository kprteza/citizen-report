/**
 * Headless Chrome check of the Expo WebView MapLibre shell:
 * real Worker and blocked-blob Worker shim, 412×915 @ 2.625×, Ōme at z15–16.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const mobileRoot = join(here, "..");
const repoRoot = join(mobileRoot, "..");

const { MAPLIBRE_HTML } = await import(
  pathToFileURL(join(mobileRoot, "src/components/map/maplibreWebViewHtml.ts")).href
);
const { MAPLIBRE_JS } = await import(
  pathToFileURL(join(mobileRoot, "src/components/map/maplibreJs.ts")).href
);
const maplibreJs = MAPLIBRE_JS;

function pageHtml(search = "") {
  const extra =
    '<script src="/maplibre-gl.js"></script>' +
    '<script>window.addEventListener("load",function(){try{if(window.__CR_START)window.__CR_START();}catch(e){window.__CR_START_ERR=String(e&&e.message||e);}});</script>';
  return MAPLIBRE_HTML.replace("</body>", extra + "</body>").replace(
    "<html>",
    search ? `<html data-search="${search}">` : "<html>",
  );
}

function startServer() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (url.pathname === "/maplibre-gl.js") {
        res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
        res.end(maplibreJs);
        return;
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(pageHtml(url.search));
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function fetchTileJson() {
  const res = await fetch("https://tiles.openfreemap.org/planet");
  const json = await res.json();
  const tile = json.tiles?.[0];
  if (!tile || !tile.includes("/planet/") || tile.includes("{z}") === false) {
    throw new Error(`unexpected TileJSON tiles: ${tile}`);
  }
  if (tile === "https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf") {
    throw new Error("TileJSON still points at the empty wildcard path");
  }
  const sample = tile.replace("{z}", "14").replace("{x}", "14530").replace("{y}", "6445");
  const [real, wild] = await Promise.all([
    fetch(sample),
    fetch("https://tiles.openfreemap.org/planet/14/14530/6445.pbf"),
  ]);
  const realBuf = Buffer.from(await real.arrayBuffer());
  const wildBuf = Buffer.from(await wild.arrayBuffer());
  return { tile, sample, realBytes: realBuf.length, wildBytes: wildBuf.length };
}

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

async function loadPuppeteer() {
  const paths = [
    join(mobileRoot, "package.json"),
    join(repoRoot, "package.json"),
    "/tmp/cr-puppeteer/package.json",
  ];
  for (const pkg of paths) {
    if (!existsSync(pkg)) continue;
    try {
      return createRequire(pkg)("puppeteer-core");
    } catch {
      try {
        return createRequire(pkg)("puppeteer");
      } catch {
        // try next
      }
    }
  }
  return null;
}

async function runCase(browser, origin, shim) {
  const page = await browser.newPage();
  const logs = [];
  page.on("console", (msg) => logs.push(`${msg.type()}: ${msg.text()}`));
  page.on("pageerror", (err) => logs.push(`pageerror: ${err.message}`));
  if (shim) {
    await page.evaluateOnNewDocument(() => {
      window.__CR_FORCE_WORKER_SHIM = true;
    });
  }
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2.625 });
  const url = `${origin}/${shim ? "?crWorker=shim" : ""}`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(
    () => window.__CR_READY === true || window.__CR_START_ERR || (window.maplibregl && window.__CR_STARTED === false),
    { timeout: 15000 },
  ).catch(() => undefined);
  const boot = await page.evaluate(() => ({
    ready: window.__CR_READY === true,
    started: window.__CR_STARTED === true,
    hasMl: Boolean(window.maplibregl),
    hasStart: typeof window.__CR_START === "function",
    err: window.__CR_START_ERR || null,
  }));
  if (!boot.ready) {
    return { error: `not ready ${JSON.stringify(boot)} logs=${logs.join(" | ")}`, shim, logs, boot };
  }
  const result = await page.evaluate(async () => {
    const api = window.__CR_MAP;
    if (!api) return { error: "no __CR_MAP" };
    api.setStreetTiles(true, true);
    api.flyTo(
      {
        latitude: 35.788,
        longitude: 139.275,
        latitudeDelta: 0.012,
        longitudeDelta: 0.008,
      },
      null,
      false,
    );
    const map = window.maplibregl && document.querySelector(".maplibregl-canvas");
    await new Promise((r) => setTimeout(r, 3500));
    const canvas = document.querySelector(".maplibregl-canvas");
    if (!canvas) return { error: "no canvas", zoom: api.getZoom() };
    const zoom = api.getZoom();
    const view = api.getView();
    const w = canvas.width;
    const h = canvas.height;
    const gl =
      canvas.getContext("webgl2", { preserveDrawingBuffer: true }) ||
      canvas.getContext("webgl", { preserveDrawingBuffer: true });
    let cream = 0;
    let sampled = 0;
    let roadish = 0;
    if (gl) {
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const i = (y * w + x) * 4;
          const r = pixels[i],
            g = pixels[i + 1],
            b = pixels[i + 2],
            a = pixels[i + 3];
          if (a < 8) continue;
          sampled++;
          if (Math.abs(r - 244) < 18 && Math.abs(g - 243) < 18 && Math.abs(b - 239) < 18) cream++;
          if (r > 230 && g > 230 && b > 230) roadish++;
          if (r > 200 && g > 160 && b < 140) roadish++;
          if (g > r + 15 && g > b && g > 140) roadish++;
          if (b > r + 20 && b > g && b > 140) roadish++;
        }
      }
    }
    return {
      zoom,
      view,
      canvas: { w, h },
      sampled,
      cream,
      roadish,
      creamRatio: sampled ? cream / sampled : 1,
      gl: Boolean(gl),
    };
  });
  const shotDir = join(repoRoot, ".tmp");
  mkdirSync(shotDir, { recursive: true });
  const shotPath = join(shotDir, shim ? "street-shim.png" : "street-worker.png");
  await page.screenshot({ path: shotPath, type: "png" });
  await page.close();
  return { ...result, shotPath, shim, logs };
}

const tiles = await fetchTileJson();
console.log("OpenFreeMap TileJSON", tiles);
if (tiles.realBytes < 1000) {
  throw new Error(`dated Ōme tile too small (${tiles.realBytes} bytes)`);
}
if (tiles.wildBytes !== 0) {
  console.warn("wildcard tile is no longer empty:", tiles.wildBytes);
}

const puppeteer = await loadPuppeteer();
const chrome = chromePath();
if (!puppeteer || !chrome) {
  console.log(
    JSON.stringify(
      {
        skippedChrome: true,
        reason: !chrome ? "no Chrome binary" : "no puppeteer-core",
        tiles,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

const { server, port } = await startServer();
const origin = `http://127.0.0.1:${port}`;
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: [
    "--no-sandbox",
    "--ignore-gpu-blocklist",
    "--enable-webgl",
    "--use-gl=angle",
    "--use-angle=swiftshader",
  ],
});

try {
  const native = await runCase(browser, origin, false);
  const shim = await runCase(browser, origin, true);
  console.log(JSON.stringify({ tiles, native, shim }, null, 2));
  const fail = [];
  for (const row of [native, shim]) {
    if (row.error) fail.push(row.error);
    if (!(row.zoom >= 14.5 && row.zoom <= 17)) fail.push(`${row.shim ? "shim" : "worker"} zoom ${row.zoom}`);
    if (row.creamRatio > 0.92) {
      fail.push(`${row.shim ? "shim" : "worker"} cream void ${row.creamRatio}`);
    }
  }
  if (fail.length) {
    console.error("FAIL", fail);
    process.exit(1);
  }
} finally {
  await browser.close();
  server.close();
}
