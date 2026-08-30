import type {
  SocialPost,
  SocialPoster,
  SocialPostResult,
} from "../../application/ports.js";
import { logger } from "../logging/logger.js";

/**
 * Thin transport abstraction over the X (Twitter) API. Splitting media upload
 * from post creation keeps each step small and lets us unit-test the poster with
 * a fake client, and swap in a real HTTP/OAuth implementation at the edge.
 */
export interface XClient {
  uploadMedia(data: Buffer, contentType: string): Promise<string>;
  createPost(input: {
    text: string;
    mediaIds: string[];
    replyToPostId?: string;
  }): Promise<{ id: string }>;
  username: string;
}

export class XSocialPoster implements SocialPoster {
  constructor(private readonly client: XClient) {}

  async post(post: SocialPost): Promise<SocialPostResult> {
    const mediaIds: string[] = [];
    if (post.image) {
      const mediaId = await this.client.uploadMedia(
        post.image.data,
        post.image.contentType,
      );
      mediaIds.push(mediaId);
      logger.social("media uploaded", {
        mediaId,
        bytes: post.image.data.length,
        contentType: post.image.contentType,
      });
    }
    const { id } = await this.client.createPost({
      text: post.text,
      mediaIds,
      replyToPostId: post.replyToPostId,
    });
    const url = `https://x.com/${this.client.username}/status/${id}`;
    logger.social("posted", {
      postId: id,
      url,
      hasImage: mediaIds.length > 0,
      textLength: post.text.length,
    });
    return { id, url };
  }
}
