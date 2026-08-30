import type { Request, Response } from "express";

const SITE = "https://www.citizen-report-japan.com";

function page(titleJa: string, titleEn: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${titleJa} / ${titleEn} | シチズン・レポート / Citizen Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 44rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.75; color: #0f172a; }
    h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
    .subtitle { color: #64748b; font-size: 1rem; margin-top: 0; margin-bottom: 1.5rem; }
    h2 { font-size: 1.125rem; margin-top: 2rem; margin-bottom: 0.5rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.25rem; }
    h3 { font-size: 1rem; margin-top: 1.25rem; margin-bottom: 0.35rem; }
    .lang-label { font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #2563eb; margin-bottom: 0.25rem; }
    section { margin-bottom: 2rem; }
    a { color: #2563eb; }
    footer { margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid #e2e8f0; font-size: 0.875rem; color: #64748b; }
    footer a { margin-right: 0.75rem; }
  </style>
</head>
<body>
${body}
<footer>
  <a href="${SITE}/">ホーム / Home</a>
  <a href="${SITE}/privacy">プライバシー / Privacy</a>
  <a href="https://api.citizen-report-japan.com/health">API</a>
</footer>
</body>
</html>`;
}

export function homePage(_req: Request, res: Response): void {
  res.type("html").send(
    page(
      "ホーム",
      "Home",
      `<h1>シチズン・レポート</h1>
<p class="subtitle">Citizen Report</p>

<section>
  <p class="lang-label">日本語</p>
  <p>日本の地域社会のための市民通報アプリです。不法投棄、騒音、暴走族、クマ目撃など、位置情報付きで<strong>匿名</strong>通報できます。複数の通報が関連付けられた場合、公式ボット（X）が地図付きで投稿し、該当地域の警察広報アカウントをメンションすることがあります。</p>
  <p>モバイルアプリは App Store / Google Play から入手できます（準備中）。</p>
</section>

<section>
  <p class="lang-label">English</p>
  <p>Citizen Report is a civic reporting app for communities in Japan. Report illegal dumping, noise nuisance, biker gangs, bear sightings, and more — <strong>anonymously</strong>, with your location. When multiple reports are correlated, our official bot may post a map on X and mention the relevant prefectural police account.</p>
  <p>The mobile app will be available on the App Store and Google Play (coming soon).</p>
</section>

<p>API: <a href="https://api.citizen-report-japan.com/health">api.citizen-report-japan.com</a></p>`,
    ),
  );
}

export function privacyPage(_req: Request, res: Response): void {
  res.type("html").send(
    page(
      "プライバシーポリシー",
      "Privacy Policy",
      `<h1>プライバシーポリシー</h1>
<p class="subtitle">Privacy Policy</p>
<p><strong>最終更新 / Last updated:</strong> 2026年8月30日 / August 30, 2026</p>

<section>
  <p class="lang-label">日本語</p>
  <h3>匿名性</h3>
  <p>シチズン・レポートは匿名での利用を前提としています。通報に氏名・メールアドレス・アカウント登録は不要です。重複防止のため、端末ごとの識別子のみを使用します。</p>
  <h3>通報データの利用</h3>
  <p>通報は位置情報・種別・任意のメモ・任意の写真とともにサーバーに送信されます。複数の通報が関連付けられた場合、公式ボットアカウント（X）が地図画像付きで投稿し、該当地域の警察広報アカウントをメンションすることがあります。</p>
  <h3>写真</h3>
  <p>ユーザーが添付した写真は、公共の安全・防犯目的で公開情報として扱われます。写真を送信することで、そのような投稿への利用を許諾したものとみなします。送信した写真の再掲載について開発者に責任を問わないことに同意します。</p>
  <h3>お問い合わせ</h3>
  <p>アプリ内「お問い合わせ」から送信された内容はサポート対応のため保存されます。任意のお名前は通報者身份と紐づけられません。</p>
  <h3>お問い合わせ先</h3>
  <p>アプリ内のお問い合わせフォーム、または X <a href="https://x.com/citizenreportjp">@citizenreportjp</a></p>
</section>

<section>
  <p class="lang-label">English</p>
  <h3>Anonymity</h3>
  <p>Citizen Report is designed for anonymous use. You do not need a name, email address, or account to submit a report. We use only a per-device identifier to prevent duplicate submissions.</p>
  <h3>Use of report data</h3>
  <p>Reports are sent to our servers with location, issue type, an optional note, and an optional photo. When multiple reports are correlated, an official bot account may post to X (Twitter) with a map image and mention the local prefectural police public-relations account.</p>
  <h3>Photos</h3>
  <p>Photos you attach are treated as public information for civic safety purposes. By submitting a photo, you grant permission for it to be used in such posts. You agree not to hold the developers liable for republication of photos you chose to submit.</p>
  <h3>Contact messages</h3>
  <p>Messages sent via the in-app Contact form are stored to respond to support requests. An optional name is not linked to report identity.</p>
  <h3>Contact</h3>
  <p>In-app contact form, or X <a href="https://x.com/citizenreportjp">@citizenreportjp</a></p>
</section>`,
    ),
  );
}
