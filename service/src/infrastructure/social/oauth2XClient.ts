import { logger } from "../logging/logger.js";
import type { XClient } from "./xSocialPoster.js";
import type { XOAuthConfig } from "./xOAuthConfig.js";

/**
 * X API v2 client using OAuth 2.0 user access tokens (PKCE setup — see
 * service/scripts/x-oauth-setup.mjs).
 */
export class OAuth2XClient implements XClient {
  private accessToken: string;
  readonly username: string;

  constructor(private readonly config: XOAuthConfig) {
    this.accessToken = config.accessToken;
    this.username = config.username;
  }

  async uploadMedia(data: Buffer, contentType: string): Promise<string> {
    const mediaType = contentType || "image/png";
    const form = new FormData();
    form.append(
      "media",
      new Blob([data], { type: mediaType }),
      contentType.includes("png") ? "map.png" : "map.jpg",
    );
    form.append("media_category", "tweet_image");
    form.append("media_type", mediaType);

    const res = await this.authedFetch("https://api.x.com/2/media/upload", {
      method: "POST",
      body: form,
    });
    const body = (await this.parseBody(res)) as {
      data?: { id: string };
      detail?: string;
      title?: string;
    };
    const mediaId = body.data?.id;
    if (!res.ok || !mediaId) {
      const msg =
        body.detail ?? body.title ?? `X media upload failed (${res.status})`;
      throw new Error(msg);
    }
    return mediaId;
  }

  async createPost(input: {
    text: string;
    mediaIds: string[];
    replyToPostId?: string;
  }): Promise<{ id: string }> {
    const payload: {
      text: string;
      media?: { media_ids: string[] };
      reply?: { in_reply_to_tweet_id: string };
    } = { text: input.text };
    if (input.mediaIds.length > 0) {
      payload.media = { media_ids: input.mediaIds };
    }
    if (input.replyToPostId) {
      payload.reply = { in_reply_to_tweet_id: input.replyToPostId };
    }
    const res = await this.authedFetch("https://api.twitter.com/2/tweets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as {
      data?: { id: string };
      detail?: string;
      title?: string;
    };
    if (!res.ok || !body.data?.id) {
      const msg = body.detail ?? body.title ?? `X tweet failed (${res.status})`;
      throw new Error(msg);
    }
    return { id: body.data.id };
  }

  private async parseBody(res: Response): Promise<unknown> {
    const text = await res.text();
    if (!text) return {};
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { detail: text };
    }
  }

  private async authedFetch(url: string, init: RequestInit): Promise<Response> {
    let res = await fetch(url, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${this.accessToken}` },
    });
    if (res.status === 401 && this.config.refreshToken) {
      await this.refreshAccessToken();
      res = await fetch(url, {
        ...init,
        headers: { ...init.headers, authorization: `Bearer ${this.accessToken}` },
      });
    }
    return res;
  }

  private async refreshAccessToken(): Promise<void> {
    if (!this.config.refreshToken) return;
    const basic = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString(
      "base64",
    );
    const res = await fetch("https://api.twitter.com/2/oauth2/token", {
      method: "POST",
      headers: {
        authorization: `Basic ${basic}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: this.config.refreshToken,
        client_id: this.config.clientId,
      }),
    });
    const body = (await res.json()) as { access_token?: string; refresh_token?: string };
    if (!res.ok || !body.access_token) {
      throw new Error("Failed to refresh X access token");
    }
    this.accessToken = body.access_token;
    if (body.refresh_token) this.config.refreshToken = body.refresh_token;
    logger.social("access token refreshed", {});
  }
}
