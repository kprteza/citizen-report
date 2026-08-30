#!/usr/bin/env node
/**
 * OAuth 2.0 PKCE setup for @citizenreportjp posting (first run or token refresh).
 *
 * From repo root (recommended — reads client creds from .env.docker):
 *
 *   set -a && source .env.docker && set +a
 *   node service/scripts/x-oauth-setup.mjs
 *   docker compose up -d --build
 *
 * Or inline: X_CLIENT_ID=... X_CLIENT_SECRET=... node service/scripts/x-oauth-setup.mjs
 *
 * Opens a browser URL, catches the callback on :1455, writes tokens to .env.docker.
 * See service/README.md § "X (Twitter) OAuth 2.0".
 */
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CLIENT_ID = process.env.X_CLIENT_ID;
const CLIENT_SECRET = process.env.X_CLIENT_SECRET;
const REDIRECT_URI = process.env.X_REDIRECT_URI ?? "http://127.0.0.1:1455/callback";
const SCOPES = [
  "tweet.read",
  "tweet.write",
  "users.read",
  "media.write",
  "offline.access",
].join(" ");

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("Set X_CLIENT_ID and X_CLIENT_SECRET in the environment.");
  process.exit(1);
}

function base64Url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const verifier = base64Url(randomBytes(32));
const challenge = base64Url(createHash("sha256").update(verifier).digest());

const authUrl = new URL("https://twitter.com/i/oauth2/authorize");
authUrl.searchParams.set("response_type", "code");
authUrl.searchParams.set("client_id", CLIENT_ID);
authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
authUrl.searchParams.set("scope", SCOPES);
authUrl.searchParams.set("state", "citizen-report");
authUrl.searchParams.set("code_challenge", challenge);
authUrl.searchParams.set("code_challenge_method", "S256");

console.log("\n1. Log in to X as @citizenreportjp in your browser.");
console.log("2. Open this URL and authorize the app:\n");
console.log(authUrl.toString());
console.log("\nWaiting for callback on", REDIRECT_URI, "...\n");

try {
  execSync(`open "${authUrl.toString()}"`, { stdio: "ignore" });
} catch {
  /* non-mac */
}

const server = createServer(async (req, res) => {
  if (!req.url?.startsWith("/callback")) {
    res.writeHead(404);
    res.end();
    return;
  }
  const url = new URL(req.url, "http://127.0.0.1:1455");
  const code = url.searchParams.get("code");
  if (!code) {
    res.writeHead(400);
    res.end("Missing code");
    return;
  }

  const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
  const tokenRes = await fetch("https://api.twitter.com/2/oauth2/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
      client_id: CLIENT_ID,
    }),
  });
  const tokens = await tokenRes.json();
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end("<h1>Success</h1><p>You can close this tab and return to the terminal.</p>");

  if (!tokenRes.ok) {
    console.error("Token exchange failed:", tokens);
    process.exit(1);
  }

  const envPath = join(dirname(fileURLToPath(import.meta.url)), "../../.env.docker");
  let envText = "";
  try {
    envText = readFileSync(envPath, "utf8");
  } catch {
    envText = "";
  }
  const setLine = (key, value) => {
    const line = `${key}=${value}`;
    const re = new RegExp(`^${key}=.*$`, "m");
    envText = re.test(envText) ? envText.replace(re, line) : `${envText.trim()}\n${line}\n`;
  };
  setLine("X_CLIENT_ID", CLIENT_ID);
  setLine("X_CLIENT_SECRET", CLIENT_SECRET);
  setLine("X_ACCESS_TOKEN", tokens.access_token);
  if (tokens.refresh_token) setLine("X_REFRESH_TOKEN", tokens.refresh_token);
  setLine("X_USERNAME", "citizenreportjp");
  writeFileSync(envPath, envText.trim() + "\n");

  console.log(`\nWrote tokens to ${envPath}`);
  console.log("Restart gateway: docker compose up -d --build\n");

  server.close();
  process.exit(0);
});

server.listen(1455, "127.0.0.1");
