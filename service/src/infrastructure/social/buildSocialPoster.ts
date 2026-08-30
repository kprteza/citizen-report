import type { SocialPoster } from "../../application/ports.js";
import { FakeSocialPoster } from "../fakes.js";
import { OAuth2XClient } from "./oauth2XClient.js";
import { readXOAuthConfig } from "./xOAuthConfig.js";
import { PrefixedSocialPoster } from "./prefixedSocialPoster.js";
import { readXPostTestingMode } from "./xPostConfig.js";
import { XSocialPoster } from "./xSocialPoster.js";

type Env = Record<string, string | undefined>;

/** Real X when configured and not in testing mode; otherwise in-memory fake. */
export function buildSocialPoster(env: Env = process.env): SocialPoster {
  const testing = readXPostTestingMode(env);
  const base = testing
    ? new FakeSocialPoster()
    : (() => {
        const xConfig = readXOAuthConfig(env);
        return xConfig ? new XSocialPoster(new OAuth2XClient(xConfig)) : new FakeSocialPoster();
      })();
  return testing ? new PrefixedSocialPoster(base) : base;
}
