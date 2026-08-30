/**
 * X API v2 media upload (OAuth 2.0 user token with media.write scope).
 * @see service/scripts/x-oauth-setup.mjs
 */

const UPLOAD_URL = "https://api.x.com/2/media/upload";

async function readJson(res) {
  const text = await res.text();
  if (!text) return { _empty: true, status: res.status };
  try {
    return JSON.parse(text);
  } catch {
    return { _raw: text, status: res.status };
  }
}

/**
 * @param {string} accessToken
 * @param {Buffer} data
 * @param {string} contentType
 * @returns {Promise<string>} media id for POST /2/tweets
 */
export async function uploadMediaV2(accessToken, data, contentType = "image/png") {
  const mediaType = contentType || "image/png";
  const form = new FormData();
  form.append("media", new Blob([data], { type: mediaType }), "map.png");
  form.append("media_category", "tweet_image");
  form.append("media_type", mediaType);

  const res = await fetch(UPLOAD_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}` },
    body: form,
  });
  const body = await readJson(res);
  const mediaId = body.data?.id;
  if (!res.ok || !mediaId) {
    throw new Error(`media upload failed (${res.status}): ${JSON.stringify(body)}`);
  }
  return mediaId;
}
