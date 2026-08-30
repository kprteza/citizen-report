import type { SocialPost, SocialPoster, SocialPostResult } from "../../application/ports.js";

/** Prepended to automated X posts while `X_POST_TESTING=1`. */
export const TESTING_POST_PREFIX = "[testing]";

export class PrefixedSocialPoster implements SocialPoster {
  constructor(
    private readonly inner: SocialPoster,
    private readonly prefix: string = TESTING_POST_PREFIX,
  ) {}

  async post(post: SocialPost): Promise<SocialPostResult> {
    const text = post.text.startsWith(this.prefix)
      ? post.text
      : `${this.prefix} ${post.text}`;
    return this.inner.post({ ...post, text });
  }
}
