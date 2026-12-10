import type { Request, Response } from "express";
import { readApkReleaseManifest } from "./appReleases.js";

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

const PAGE_STYLES = `
  :root {
    color-scheme: dark;
    --bg: #0b1220;
    --surface: #151f32;
    --surface-2: #1c2940;
    --text: #f1f5f9;
    --muted: #94a3b8;
    --primary: #3b82f6;
    --primary-dim: #1d4ed8;
    --border: #2a3a52;
    --radius: 14px;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    background:
      radial-gradient(900px 480px at 85% -20%, rgba(59, 130, 246, 0.18), transparent 60%),
      radial-gradient(700px 400px at 0% 0%, rgba(30, 58, 95, 0.45), transparent 55%),
      var(--bg);
    color: var(--text);
    line-height: 1.6;
    min-height: 100vh;
  }
  .i18n-ja, .i18n-en { display: none !important; }
  html[lang="ja"] .i18n-ja { display: block !important; }
  html[lang="en"] .i18n-en { display: block !important; }
  html[lang="ja"] a.i18n-ja, html[lang="ja"] .btn.i18n-ja { display: inline-flex !important; }
  html[lang="en"] a.i18n-en, html[lang="en"] .btn.i18n-en { display: inline-flex !important; }
  html[lang="ja"] .site-nav .i18n-ja { display: inline !important; }
  html[lang="en"] .site-nav .i18n-en { display: inline !important; }
  .wrap { max-width: 52rem; margin: 0 auto; padding: 1.25rem 1.25rem 3rem; }
  .site-header {
    display: flex; align-items: center; gap: 1rem;
    padding: 0.65rem 0 1.75rem;
    border-bottom: 1px solid var(--border);
    margin-bottom: 2.25rem;
  }
  .site-logo {
    font-weight: 800; font-size: 1.05rem; letter-spacing: -0.03em;
    color: var(--text); text-decoration: none; margin-right: auto;
  }
  .site-nav { display: flex; align-items: center; gap: 0.35rem 1.1rem; flex-wrap: wrap; }
  .site-nav a {
    color: var(--muted); text-decoration: none; font-weight: 600; font-size: 0.92rem;
  }
  .site-nav a:hover { color: var(--text); }
  .lang-switch {
    display: inline-flex; border: 1px solid var(--border); border-radius: 999px;
    overflow: hidden; background: var(--surface);
  }
  .lang-switch button {
    border: 0; background: transparent; color: var(--muted);
    font-weight: 700; font-size: 0.75rem; padding: 0.4rem 0.65rem; cursor: pointer;
  }
  .lang-switch button.active { background: var(--primary); color: #fff; }
  .lang-switch button:not(.active):hover { color: var(--text); }
  .hero { padding: 0.5rem 0 0.25rem; }
  h1 {
    font-size: clamp(1.85rem, 4.5vw, 2.65rem); line-height: 1.12;
    letter-spacing: -0.035em; margin: 0 0 1rem; font-weight: 800;
  }
  .lead { font-size: 1.05rem; color: var(--muted); max-width: 34rem; margin: 0 0 1.75rem; }
  .cta-row { display: flex; flex-wrap: wrap; gap: 0.65rem; margin-bottom: 2.5rem; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center;
    padding: 0.8rem 1.2rem; border-radius: var(--radius); font-weight: 700;
    font-size: 0.95rem; text-decoration: none; border: 1px solid transparent;
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .btn-primary { background: var(--primary); color: #fff; }
  .btn-primary:hover { background: var(--primary-dim); }
  .btn-ghost { background: var(--surface); color: var(--text); border-color: var(--border); }
  .btn-ghost:hover { border-color: var(--muted); }
  .features {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 0.85rem; margin-bottom: 2rem;
  }
  .feature {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: var(--radius); padding: 1.15rem 1.2rem;
  }
  .feature h2 { margin: 0 0 0.45rem; font-size: 0.98rem; font-weight: 800; }
  .feature p { margin: 0; color: var(--muted); font-size: 0.9rem; line-height: 1.55; }
  .download-block {
    background: linear-gradient(160deg, var(--surface-2) 0%, var(--surface) 100%);
    border: 1px solid var(--border); border-radius: calc(var(--radius) + 2px);
    padding: 1.35rem 1.4rem;
  }
  .download-block h2 { margin: 0 0 0.5rem; font-size: 1.1rem; font-weight: 800; }
  .download-block p { margin: 0 0 1rem; color: var(--muted); font-size: 0.92rem; }
  .download-meta { font-size: 0.8rem; color: var(--muted); margin-top: 0.75rem; }
  .site-footer {
    margin-top: 2.5rem; padding-top: 1.25rem; border-top: 1px solid var(--border);
    color: var(--muted); font-size: 0.82rem;
  }
  .site-footer a { color: var(--muted); }
  .site-footer a:hover { color: var(--text); }
  .privacy .card {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: var(--radius); padding: 1.25rem 1.35rem; margin-top: 1rem;
  }
  .privacy h3 { margin: 1rem 0 0.35rem; font-size: 1rem; }
  .privacy h3:first-child { margin-top: 0; }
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
  const release = readApkReleaseManifest();
  const apkNav = release
    ? `<a href="${escapeHtml(release.apkUrl)}"><span class="i18n-ja">アプリ</span><span class="i18n-en">App</span></a>`
    : "";
  const mapActive = active === "map" ? ' style="color:var(--text)"' : "";
  return `<header class="site-header">
    <a class="site-logo" href="/">Citizen Report</a>
    <nav class="site-nav" aria-label="Main">
      <a href="/dashboard/"${mapActive}><span class="i18n-ja">マップ</span><span class="i18n-en">Map</span></a>
      ${apkNav}
      <a href="/privacy"${active === "privacy" ? ' style="color:var(--text)"' : ""}><span class="i18n-ja">プライバシー</span><span class="i18n-en">Privacy</span></a>
    </nav>
    ${langSwitchHtml(siteLang(req))}
  </header>`;
}

function siteFooter(): string {
  return `<footer class="site-footer">
    <span>© Citizen Report</span>
    · <a href="/privacy"><span class="i18n-ja">プライバシーポリシー</span><span class="i18n-en">Privacy policy</span></a>
  </footer>`;
}

function pageShell(
  req: Request,
  title: string,
  body: string,
  opts: { active?: "home" | "privacy" | "map"; extraClass?: string } = {},
): string {
  const lang = siteLang(req);
  const active = opts.active ?? "home";
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="Citizen Report — anonymous civic reporting and live map for Japan." />
  <title>${escapeHtml(title)} · Citizen Report</title>
  <style>${PAGE_STYLES}</style>
</head>
<body class="${opts.extraClass ?? ""}">
<div class="wrap">
  ${siteHeader(req, active)}
${body}
  ${siteFooter()}
</div>
<script>${LANG_SCRIPT}</script>
</body>
</html>`;
}

function androidDownloadBlock(): string {
  const release = readApkReleaseManifest();
  if (!release) {
    return `<section class="download-block" id="app">
  <h2 class="i18n-ja">Android アプリ</h2>
  <h2 class="i18n-en">Android app</h2>
  <p class="i18n-ja">プレビュー版 APK は近日公開予定です。</p>
  <p class="i18n-en">Preview APK coming soon.</p>
</section>`;
  }
  const href = escapeHtml(release.apkUrl);
  const ver = escapeHtml(release.version);
  const notes = release.releaseNotes?.trim();
  const notesJa = notes ? `<p class="download-meta i18n-ja">${escapeHtml(notes)}</p>` : "";
  const notesEn = notes ? `<p class="download-meta i18n-en">${escapeHtml(notes)}</p>` : "";
  return `<section class="download-block" id="app">
  <h2 class="i18n-ja">Android アプリ</h2>
  <h2 class="i18n-en">Android app</h2>
  <p class="i18n-ja">プレビュー版 <strong>v${ver}</strong>（HTTPS・サイドロード）</p>
  <p class="i18n-en">Preview build <strong>v${ver}</strong> (HTTPS sideload)</p>
  ${notesJa}${notesEn}
  <div class="cta-row" style="margin-bottom:0">
    <a class="btn btn-primary i18n-ja" href="${href}" download>APK をダウンロード</a>
    <a class="btn btn-primary i18n-en" href="${href}" download>Download APK</a>
  </div>
</section>`;
}

function homeHeroCtas(): string {
  const release = readApkReleaseManifest();
  const apkBtn = release
  ? `<a class="btn btn-ghost i18n-ja" href="${escapeHtml(release.apkUrl)}" download>Android を入手</a>
     <a class="btn btn-ghost i18n-en" href="${escapeHtml(release.apkUrl)}" download>Get Android app</a>`
    : `<a class="btn btn-ghost i18n-ja" href="#app">アプリについて</a>
       <a class="btn btn-ghost i18n-en" href="#app">About the app</a>`;
  return `<div class="cta-row">
  <a class="btn btn-primary i18n-ja" href="/dashboard/">ライブマップ</a>
  <a class="btn btn-primary i18n-en" href="/dashboard/">Live map</a>
  ${apkBtn}
</div>`;
}

export function homePage(req: Request, res: Response): void {
  res.type("html").send(
    pageShell(
      req,
      siteLang(req) === "ja" ? "ホーム" : "Home",
      `<section class="hero">
  <h1 class="i18n-ja">地域の通報を、ひと目で。</h1>
  <h1 class="i18n-en">See what Japan is reporting.</h1>
  <p class="lead i18n-ja">違法投棄・騒音・暴走族・クマ目撃など、匿名で通報。ヒートマップで地域の様子を確認できます。</p>
  <p class="lead i18n-en">Illegal dumping, noise, gangs, bear sightings, and more — reported anonymously. Explore trends on the live heat map.</p>
  ${homeHeroCtas()}
</section>
<section class="features" aria-label="Features">
  <article class="feature">
    <h2 class="i18n-ja">匿名</h2>
    <h2 class="i18n-en">Anonymous</h2>
    <p class="i18n-ja">アカウント不要。重複防止のため端末識別子のみを使います。</p>
    <p class="i18n-en">No account. A per-device id is used only to reduce spam.</p>
  </article>
  <article class="feature">
    <h2 class="i18n-ja">同じマップ</h2>
    <h2 class="i18n-en">One dashboard</h2>
    <p class="i18n-ja">公開マップはアプリのダッシュボードと同じコードです。</p>
    <p class="i18n-en">The public map uses the same dashboard code as the app.</p>
  </article>
  <article class="feature">
    <h2 class="i18n-ja">X 連携</h2>
    <h2 class="i18n-en">X posts</h2>
    <p class="i18n-ja">通報が集まると公式アカウントが地図付きで投稿することがあります。</p>
    <p class="i18n-en">Correlated reports may be posted with a map on X.</p>
  </article>
</section>
${androidDownloadBlock()}`,
      { active: "home" },
    ),
  );
}

export function privacyPage(req: Request, res: Response): void {
  res.type("html").send(
    pageShell(
      req,
      siteLang(req) === "ja" ? "プライバシー" : "Privacy",
      `<h1 class="i18n-ja">プライバシーポリシー</h1>
<h1 class="i18n-en">Privacy policy</h1>
<p style="color:var(--muted);margin-top:-0.5rem"><span class="i18n-ja">最終更新: 2026年8月30日</span><span class="i18n-en">Last updated: 30 Aug 2026</span></p>
<section class="card i18n-ja privacy">
  <h3>匿名性</h3>
  <p>氏名・アカウントは不要です。重複防止のため端末識別子のみを使用します。</p>
  <h3>通報データ</h3>
  <p>位置・種別・任意のメモ・写真をサーバーに送信します。関連する通報は X に地図付きで投稿される場合があります。</p>
  <h3>写真</h3>
  <p>添付写真は公共の安全目的で公開情報として扱います。</p>
  <h3>お問い合わせ</h3>
  <p>X <a href="https://x.com/citizenreportjp">@citizenreportjp</a> またはアプリ内お問い合わせ</p>
</section>
<section class="card i18n-en privacy">
  <h3>Anonymity</h3>
  <p>No account required. Only a per-device identifier prevents duplicate submissions.</p>
  <h3>Report data</h3>
  <p>We receive location, issue type, an optional note, and photo. Correlated reports may be posted on X with a map.</p>
  <h3>Photos</h3>
  <p>Photos you attach are treated as public information for civic safety.</p>
  <h3>Contact</h3>
  <p>In-app contact or X <a href="https://x.com/citizenreportjp">@citizenreportjp</a></p>
</section>`,
      { active: "privacy", extraClass: "privacy" },
    ),
  );
}