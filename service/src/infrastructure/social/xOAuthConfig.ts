export interface XOAuthConfig {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken?: string;
  username: string;
}

export function readXOAuthConfig(env: Record<string, string | undefined>): XOAuthConfig | null {
  const clientId = env.X_CLIENT_ID?.trim();
  const clientSecret = env.X_CLIENT_SECRET?.trim();
  const accessToken = env.X_ACCESS_TOKEN?.trim();
  if (!clientId || !clientSecret || !accessToken) return null;
  return {
    clientId,
    clientSecret,
    accessToken,
    refreshToken: env.X_REFRESH_TOKEN?.trim() || undefined,
    username: env.X_USERNAME?.trim() || "citizenreportjp",
  };
}
