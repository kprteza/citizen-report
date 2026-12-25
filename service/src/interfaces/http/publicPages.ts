import type { Request, Response } from "express";
import { readApkReleaseManifest } from "./appReleases.js";
import { HEAT_LEGEND } from "../../domain/heatLegend.js";
import {
  LANDING_MAP_HEIGHT,
  LANDING_MAP_VIEWBOX,
  LANDING_MAP_WIDTH,
  LANDING_REGIONS,
} from "./landingRegionGeometry.js";

type SiteLang = "ja" | "en";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function siteLang(req: Request): SiteLang {
  const cookie = req.headers.cookie?.match(/(?:^|;\s*)cr_lang=(ja|en)(?:;|$)/)?.[1];
  if (cookie === "ja" || cookie === "en") return cookie;
  const accept = req.headers["accept-language"] ?? "";
  return accept.toLowerCase().split(",")[0]?.startsWith("ja") ? "ja" : "en";
}

const BRAND_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M12 2C7.58 2 4 5.58 4 10c0 5.5 8 12 8 12s8-6.5 8-12c0-4.42-3.58-8-8-8z" fill="#f8fafc"/>
  <circle cx="12" cy="10" r="3.4" fill="#ef4444"/>
</svg>`;

const PAGE_STYLES = `
  :root {
    color-scheme: dark;
    --bg: #0b1220;
    --header-bg: rgba(11, 18, 32, 0.94);
    --surface: #111b2e;
    --surface-hover: #16233b;
    --text: #f8fafc;
    --muted: #94a3b8;
    --primary: #3b82f6;
    --primary-hover: #2563eb;
    --accent: #ef4444;
    --border: #1e293b;
    --radius: 14px;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    background:
      radial-gradient(880px 440px at 80% -10%, rgba(59, 130, 246, 0.14), transparent 60%),
      radial-gradient(640px 360px at 10% 0%, rgba(239, 68, 68, 0.08), transparent 55%),
      var(--bg);
    color: var(--text);
    line-height: 1.65;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  .i18n-ja, .i18n-en { display: none !important; }
  html[lang="ja"] .i18n-ja { display: block !important; }
  html[lang="en"] .i18n-en { display: block !important; }
  html[lang="ja"] a.i18n-ja, html[lang="ja"] .btn.i18n-ja { display: inline-flex !important; }
  html[lang="en"] a.i18n-en, html[lang="en"] .btn.i18n-en { display: inline-flex !important; }
  html[lang="ja"] span.i18n-ja { display: inline !important; }
  html[lang="en"] span.i18n-en { display: inline !important; }

  /* Shared 56px top navigation bar (identical across /, /dashboard/, /privacy) */
  .site-header {
    position: sticky;
    top: 0;
    z-index: 100;
    height: 56px;
    background: var(--header-bg);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .header-inner {
    max-width: 72rem;
    height: 100%;
    margin: 0 auto;
    padding: 0 1.25rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  .site-logo {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 800;
    font-size: 0.98rem;
    letter-spacing: -0.025em;
    color: var(--text);
    text-decoration: none;
    margin-right: auto;
    white-space: nowrap;
  }
  .site-nav {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .site-nav a {
    color: var(--muted);
    text-decoration: none;
    font-weight: 600;
    font-size: 0.875rem;
    padding: 0.38rem 0.75rem;
    border-radius: 8px;
    transition: color 0.15s ease, background 0.15s ease;
    white-space: nowrap;
  }
  .site-nav a:hover {
    color: var(--text);
    background: rgba(148, 163, 184, 0.1);
  }
  .site-nav a.active {
    color: var(--text);
    background: rgba(59, 130, 246, 0.16);
  }
  .lang-switch {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
    background: var(--surface);
    margin-left: 0.25rem;
  }
  .lang-switch button {
    border: 0;
    background: transparent;
    color: var(--muted);
    font-weight: 700;
    font-size: 0.72rem;
    padding: 0.36rem 0.58rem;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }
  .lang-switch button.active {
    background: var(--primary);
    color: #fff;
  }
  .lang-switch button:not(.active):hover {
    color: var(--text);
  }

  /* Main content container */
  main.wrap {
    flex: 1;
    width: 100%;
    max-width: 72rem;
    margin: 0 auto;
    padding: 3.5rem 1.25rem 4rem;
  }
  .hero {
    max-width: 40rem;
    margin-bottom: 3rem;
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #93c5fd;
    background: rgba(59, 130, 246, 0.12);
    border: 1px solid rgba(59, 130, 246, 0.25);
    padding: 0.28rem 0.7rem;
    border-radius: 999px;
    margin-bottom: 1.25rem;
  }
  .eyebrow-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
  }
  h1 {
    font-size: clamp(2rem, 5vw, 3rem);
    line-height: 1.1;
    letter-spacing: -0.035em;
    margin: 0 0 1rem;
    font-weight: 800;
  }
  .lead {
    font-size: 1.08rem;
    color: var(--muted);
    margin: 0 0 2rem;
    max-width: 36rem;
  }
  .cta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.82rem 1.35rem;
    border-radius: 11px;
    font-weight: 700;
    font-size: 0.94rem;
    text-decoration: none;
    border: 1px solid transparent;
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
  }
  .btn:active { transform: translateY(1px); }
  .btn-primary {
    background: var(--primary);
    color: #fff;
  }
  .btn-primary:hover { background: var(--primary-hover); }
  .btn-secondary {
    background: var(--surface);
    color: var(--text);
    border-color: var(--border);
  }
  .btn-secondary:hover {
    background: var(--surface-hover);
    border-color: #334155;
  }
  .btn-badge {
    font-size: 0.74rem;
    font-weight: 700;
    padding: 0.12rem 0.45rem;
    border-radius: 6px;
    background: rgba(148, 163, 184, 0.16);
    color: var(--muted);
  }

  .hero-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(240px, 0.85fr);
    gap: 1.75rem;
    align-items: center;
    margin-bottom: 2.75rem;
  }
  .hero-grid .hero { margin-bottom: 0; }
  .map-preview {
    background: #0c121f;
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 0.75rem 0.75rem 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }
  .map-preview a { display: block; }
  .map-preview svg { width: 100%; height: auto; aspect-ratio: ${LANDING_MAP_WIDTH} / ${LANDING_MAP_HEIGHT}; display: block; background: #0c121f; border-radius: 12px; }
  .map-preview path { stroke-linejoin: round; stroke-linecap: round; }
  .map-preview text.region-label {
    fill: #e8eef7;
    stroke: rgba(11, 18, 32, 0.92);
    stroke-width: 2.6px;
    paint-order: stroke;
    font-size: 11px;
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    user-select: none;
  }
  html[lang="ja"] .map-preview text.region-label.i18n-ja,
  html[lang="en"] .map-preview text.region-label.i18n-en { display: block !important; }
  .map-ranges { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .map-ranges button {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    border-radius: 999px;
    padding: 0.28rem 0.7rem;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
  }
  .map-ranges button.active { background: var(--primary); border-color: var(--primary); color: #fff; }
  .map-caption { color: var(--muted); font-size: 0.82rem; font-weight: 700; }
  .heat-legend { display: flex; flex-wrap: nowrap; gap: 0.35rem 0.55rem; overflow: hidden; }
  .heat-legend span {
    display: inline-flex; align-items: center; gap: 0.28rem;
    color: #e2e8f0; font-size: 0.72rem; font-weight: 700;
  }
  .heat-legend i { width: 0.7rem; height: 0.7rem; border-radius: 2px; display: inline-block; }
  @media (max-width: 800px) {
    .hero-grid { grid-template-columns: 1fr; }
  }

  .features {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 1rem;
  }
  .feature {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 1.35rem 1.35rem 1.45rem;
  }
  .feature-icon {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: rgba(59, 130, 246, 0.12);
    color: #60a5fa;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 0.85rem;
  }
  .feature h2 {
    margin: 0 0 0.45rem;
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .feature p {
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
    line-height: 1.55;
  }

  /* Privacy editorial layout */
  .doc-header {
    margin-bottom: 2rem;
    padding-bottom: 1.25rem;
    border-bottom: 1px solid var(--border);
  }
  .doc-meta {
    color: var(--muted);
    font-size: 0.86rem;
    margin: 0;
  }
  .doc-list {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .doc-section {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 1.25rem 1.4rem;
  }
  .doc-section h2 {
    margin: 0 0 0.45rem;
    font-size: 1.02rem;
    font-weight: 700;
  }
  .doc-section p {
    margin: 0;
    color: var(--muted);
    font-size: 0.93rem;
  }
  .doc-section a {
    color: #60a5fa;
    text-decoration: none;
  }
  .doc-section a:hover { text-decoration: underline; }

  .site-footer {
    border-top: 1px solid var(--border);
    padding: 1.25rem;
    color: var(--muted);
    font-size: 0.82rem;
  }
  .footer-inner {
    max-width: 72rem;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .site-footer a {
    color: var(--muted);
    text-decoration: none;
  }
  .site-footer a:hover { color: var(--text); }

  @media (max-width: 600px) {
    .header-inner { padding: 0 0.85rem; gap: 0.4rem; }
    .site-logo span { display: none; }
    .site-nav a { padding: 0.35rem 0.55rem; font-size: 0.82rem; }
    main.wrap { padding: 2.25rem 1rem 3rem; }
  }
`;

const LANG_SCRIPT = `
(function () {
  var root = document.documentElement;
  var stored = null;
  try { stored = localStorage.getItem("cr_lang"); } catch (e) {}
  var cookie = document.cookie.match(/(?:^|;\\s*)cr_lang=(ja|en)/);
  var initial = (stored === "ja" || stored === "en") ? stored
    : (cookie && (cookie[1] === "ja" || cookie[1] === "en") ? cookie[1] : root.lang || "ja");
  function apply(lang) {
    root.lang = lang;
    document.querySelectorAll("[data-lang-set]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-lang-set") === lang);
    });
    try { localStorage.setItem("cr_lang", lang); } catch (e) {}
    document.cookie = "cr_lang=" + lang + ";path=/;max-age=31536000;SameSite=Lax";
  }
  apply(initial);
  document.querySelectorAll("[data-lang-set]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var lang = btn.getAttribute("data-lang-set");
      if (lang === "ja" || lang === "en") apply(lang);
    });
  });
})();
`;

function langSwitchHtml(active: SiteLang): string {
  return `<div class="lang-switch" role="group" aria-label="Language">
    <button type="button" data-lang-set="ja"${active === "ja" ? ' class="active"' : ""}>JA</button>
    <button type="button" data-lang-set="en"${active === "en" ? ' class="active"' : ""}>EN</button>
  </div>`;
}

function siteHeader(req: Request, active: "home" | "privacy" | "map"): string {
  return `<header class="site-header">
  <div class="header-inner">
    <a class="site-logo" href="/">
      ${BRAND_SVG}
      <span>Citizen Report</span>
    </a>
    <nav class="site-nav" aria-label="Main">
      <a href="/"${active === "home" ? ' class="active"' : ""}><span class="i18n-ja">ホーム</span><span class="i18n-en">Home</span></a>
      <a href="/dashboard/"${active === "map" ? ' class="active"' : ""}><span class="i18n-ja">ライブマップ</span><span class="i18n-en">Live Map</span></a>
      <a href="/privacy"${active === "privacy" ? ' class="active"' : ""}><span class="i18n-ja">プライバシー</span><span class="i18n-en">Privacy</span></a>
    </nav>
    ${langSwitchHtml(siteLang(req))}
  </div>
</header>`;
}

function siteFooter(): string {
  return `<footer class="site-footer">
  <div class="footer-inner">
    <span>© Citizen Report Japan</span>
    <a href="https://x.com/citizenreportjp" target="_blank" rel="noreferrer">@citizenreportjp</a>
  </div>
</footer>`;
}

function pageShell(
  req: Request,
  title: string,
  body: string,
  opts: { active?: "home" | "privacy" | "map" } = {},
): string {
  const lang = siteLang(req);
  const active = opts.active ?? "home";
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="Citizen Report — anonymous civic issue reporting and live map for Japan." />
  <title>${escapeHtml(title)} · Citizen Report</title>
  <style>${PAGE_STYLES}</style>
</head>
<body>
${siteHeader(req, active)}
<main class="wrap">
${body}
</main>
${siteFooter()}
<script>${LANG_SCRIPT}</script>
</body>
</html>`;
}

function heroCtas(): string {
  const release = readApkReleaseManifest();
  const apkBtn = release
    ? `<a class="btn btn-secondary i18n-ja" href="${escapeHtml(release.apkUrl)}" download>Android APK を入手 <span class="btn-badge">v${escapeHtml(release.version)}</span></a>
       <a class="btn btn-secondary i18n-en" href="${escapeHtml(release.apkUrl)}" download>Download Android APK <span class="btn-badge">v${escapeHtml(release.version)}</span></a>`
    : "";
  return `<div class="cta-row">
  <a class="btn btn-primary i18n-ja" href="/dashboard/">ライブマップを開く</a>
  <a class="btn btn-primary i18n-en" href="/dashboard/">Open Live Map</a>
  ${apkBtn}
</div>`;
}

const LANDING_MAP_SCRIPT = `<script>
(function () {
  var legend = ${JSON.stringify(
    HEAT_LEGEND.map((bucket) => ({
      max: Number.isFinite(bucket.max) ? bucket.max : null,
      color: bucket.color,
    })),
  )};
  var shapes = ${JSON.stringify(LANDING_REGIONS).replace(/</g, "\\u003c")};
  var svg = document.getElementById("landing-heat");
  var countEl = document.getElementById("landing-heat-count");
  if (!svg) return;
  var ns = "http://www.w3.org/2000/svg";
  var landGroup = document.createElementNS(ns, "g");
  var heatGroup = document.createElementNS(ns, "g");
  var borderGroup = document.createElementNS(ns, "g");
  var labelGroup = document.createElementNS(ns, "g");
  svg.appendChild(landGroup);
  svg.appendChild(heatGroup);
  svg.appendChild(borderGroup);
  svg.appendChild(labelGroup);
  var paths = [];
  shapes.forEach(function (shape) {
    var land = document.createElementNS(ns, "path");
    land.setAttribute("d", shape.d);
    land.setAttribute("fill", "#232227");
    land.setAttribute("fill-rule", "evenodd");
    land.setAttribute("stroke", "none");
    landGroup.appendChild(land);
    var el = document.createElementNS(ns, "path");
    el.setAttribute("d", shape.d);
    el.setAttribute("data-macro", shape.code);
    el.setAttribute("fill", "transparent");
    el.setAttribute("fill-rule", "evenodd");
    el.setAttribute("stroke", "none");
    el.style.fillOpacity = "0";
    heatGroup.appendChild(el);
    paths.push(el);
    if (shape.strokeD) {
      var border = document.createElementNS(ns, "path");
      border.setAttribute("d", shape.strokeD);
      border.setAttribute("fill", "none");
      border.setAttribute("stroke", "rgba(255, 255, 255, 0.65)");
      border.setAttribute("stroke-width", "1.05");
      borderGroup.appendChild(border);
    }
    [["ja", shape.nameJa], ["en", shape.nameEn]].forEach(function (pair) {
      var label = document.createElementNS(ns, "text");
      label.setAttribute("x", String(shape.labelX));
      label.setAttribute("y", String(shape.labelY));
      label.setAttribute("class", "region-label i18n-" + pair[0]);
      label.textContent = pair[1];
      labelGroup.appendChild(label);
    });
  });
  function colorFor(count) {
    for (var i = 0; i < legend.length; i++) {
      if (legend[i].max == null || count <= legend[i].max) return legend[i].color;
    }
    return legend[legend.length - 1].color;
  }
  function sinceFor(range) {
    if (range === "all") return null;
    var hours = range === "24h" ? 24 : range === "7d" ? 168 : 720;
    return new Date(Date.now() - hours * 3600000).toISOString();
  }
  function load(range) {
    var since = sinceFor(range);
    var url = "/api/v1/reports/heatmap?layer=macro";
    if (since) url += "&since=" + encodeURIComponent(since);
    fetch(url)
      .then(function (res) { return res.ok ? res.json() : { cells: [] }; })
      .then(function (body) {
        var counts = {};
        var total = 0;
        (body.cells || []).forEach(function (cell) {
          var count = Number(cell.count) || 0;
          counts[cell.regionId] = count;
          total += count;
        });
        paths.forEach(function (el) {
          var count = counts[el.getAttribute("data-macro")] || 0;
          el.style.fill = colorFor(count);
          el.style.fillOpacity = count > 0 ? "0.42" : "0.38";
        });
        if (countEl) countEl.textContent = String(total);
      })
      .catch(function () {
        if (countEl) countEl.textContent = "0";
      });
  }
  document.querySelectorAll(".map-ranges button").forEach(function (button) {
    button.addEventListener("click", function () {
      document.querySelectorAll(".map-ranges button").forEach(function (other) {
        other.classList.toggle("active", other === button);
      });
      load(button.getAttribute("data-range") || "all");
    });
  });
  load("all");
})();
</script>`;

export function homePage(req: Request, res: Response): void {
  res.type("html").send(
    pageShell(
      req,
      siteLang(req) === "ja" ? "ホーム" : "Home",
      `<div class="hero-grid">
<section class="hero">
  <div class="eyebrow"><span class="eyebrow-dot"></span><span class="i18n-ja">全国対応・匿名通報マップ</span><span class="i18n-en">Japan Civic Map · Anonymous</span></div>
  <h1 class="i18n-ja">地域の異常を、ひと目で。</h1>
  <h1 class="i18n-en">See what Japan is reporting.</h1>
  <p class="lead i18n-ja">不法投棄・騒音・暴走族・クマ目撃などを匿名で共有。リアルタイムのヒートマップで地域の状況を把握できます。</p>
  <p class="lead i18n-en">Report illegal dumping, noise, biker gangs, and wildlife sightings anonymously — and track local hotspots on the live map.</p>
  ${heroCtas()}
</section>
<aside class="map-preview">
  <a href="/dashboard/">
    <svg id="landing-heat" viewBox="${LANDING_MAP_VIEWBOX}" width="${LANDING_MAP_WIDTH}" height="${LANDING_MAP_HEIGHT}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Japan heat map"></svg>
  </a>
  <div class="map-ranges" role="group" aria-label="Time range">
    <button type="button" data-range="24h"><span class="i18n-en">24 hours</span><span class="i18n-ja">24時間</span></button>
    <button type="button" data-range="7d"><span class="i18n-en">7 days</span><span class="i18n-ja">7日間</span></button>
    <button type="button" data-range="30d"><span class="i18n-en">30 days</span><span class="i18n-ja">30日間</span></button>
    <button type="button" data-range="all" class="active"><span class="i18n-en">All time</span><span class="i18n-ja">全期間</span></button>
  </div>
  <div class="heat-legend" aria-label="Count ranges">${HEAT_LEGEND.map((bucket, index) => {
    const label = ["0", "1–10", "11–100", "101–1k", "1k–10k", "10k+"][index] ?? "";
    const max = Number.isFinite(bucket.max) ? bucket.max : "";
    return `<span data-max="${max}"><i style="background:${bucket.color}"></i>${label}</span>`;
  }).join("")}</div>
  <div class="map-caption"><span id="landing-heat-count">–</span> <span class="i18n-en">reports</span><span class="i18n-ja">件</span></div>
</aside>
</div>
<section class="features" aria-label="Features">
  <article class="feature">
    <div class="feature-icon" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
    </div>
    <h2 class="i18n-ja">完全匿名</h2>
    <h2 class="i18n-en">Anonymous by default</h2>
    <p class="i18n-ja">アカウント登録や個人情報は不要。重複通報の抑制にのみ端末IDを使用します。</p>
    <p class="i18n-en">No sign-up or personal profile required. A device ID is used only to prevent duplicate spam.</p>
  </article>
  <article class="feature">
    <div class="feature-icon" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
    </div>
    <h2 class="i18n-ja">リアルタイム可視化</h2>
    <h2 class="i18n-en">Live regional map</h2>
    <p class="i18n-ja">全国・都道府県・市区町村からピン表示までシームレスに拡大して確認できます。</p>
    <p class="i18n-en">Drill seamlessly from national and prefecture heat layers down to individual street reports.</p>
  </article>
  <article class="feature">
    <div class="feature-icon" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
    </div>
    <h2 class="i18n-ja">自動アラート</h2>
    <h2 class="i18n-en">Verified alerts</h2>
    <p class="i18n-ja">近隣で複数の通報が一致すると、公式 X アカウントが地図付きで注意喚起します。</p>
    <p class="i18n-en">When multiple nearby reports correlate, our X account publishes a map alert for the community.</p>
  </article>
</section>
${LANDING_MAP_SCRIPT}`,
      { active: "home" },
    ),
  );
}

export function privacyPage(req: Request, res: Response): void {
  res.type("html").send(
    pageShell(
      req,
      siteLang(req) === "ja" ? "プライバシー" : "Privacy",
      `<div class="doc-header">
  <h1 class="i18n-ja">プライバシーポリシー</h1>
  <h1 class="i18n-en">Privacy Policy</h1>
  <p class="doc-meta"><span class="i18n-ja">最終更新: 2026年12月</span><span class="i18n-en">Last updated: December 2026</span></p>
</div>
<div class="doc-list i18n-ja">
  <section class="doc-section">
    <h2>1. 匿名性</h2>
    <p>氏名・メールアドレス・アカウント登録は不要です。重複通報の防止のみを目的としてランダムな端末識別子を使用します。</p>
  </section>
  <section class="doc-section">
    <h2>2. 収集する通報データ</h2>
    <p>位置情報（緯度・経度）、通報種別、任意のメモおよび写真をサーバーへ送信します。複数件が一致した通報は公式 X アカウントに地図付きで投稿される場合があります。</p>
  </section>
  <section class="doc-section">
    <h2>3. 添付写真の扱い</h2>
    <p>添付された写真は地域の安全・状況共有のための公開情報として取り扱われます。個人情報やナンバープレートが写り込まないようご配慮ください。</p>
  </section>
  <section class="doc-section">
    <h2>4. お問い合わせ</h2>
    <p>アプリ内のお問い合わせフォーム、または X <a href="https://x.com/citizenreportjp" target="_blank" rel="noreferrer">@citizenreportjp</a> までご連絡ください。</p>
  </section>
</div>
<div class="doc-list i18n-en">
  <section class="doc-section">
    <h2>1. Anonymity</h2>
    <p>No name, email, or account is required. A random per-device identifier is used solely to prevent duplicate submissions.</p>
  </section>
  <section class="doc-section">
    <h2>2. Report Data</h2>
    <p>Submissions include location coordinates, issue category, an optional note, and an optional photo. Correlated reports may be posted publicly on X with a map.</p>
  </section>
  <section class="doc-section">
    <h2>3. Photos</h2>
    <p>Attached photos are treated as public civic safety information. Please avoid capturing personal faces or license plates.</p>
  </section>
  <section class="doc-section">
    <h2>4. Contact</h2>
    <p>Reach us via the in-app contact form or on X at <a href="https://x.com/citizenreportjp" target="_blank" rel="noreferrer">@citizenreportjp</a>.</p>
  </section>
</div>`,
      { active: "privacy" },
    ),
  );
}
