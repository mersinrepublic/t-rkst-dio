import type { AppConfig } from '../config.js';
import { generatePkce, randomOpaque } from '../crypto.js';
import type { Cache } from '../db/redis.js';
import { AppError } from '../errors.js';

export const OAUTH_BASE = 'https://apis.roblox.com/oauth';
export const OAUTH_AUTHORIZE = `${OAUTH_BASE}/v1/authorize`;
export const OAUTH_TOKEN = `${OAUTH_BASE}/v1/token`;
export const OAUTH_INTROSPECT = `${OAUTH_BASE}/v1/token/introspect`;
export const OAUTH_RESOURCES = `${OAUTH_BASE}/v1/token/resources`;
export const OAUTH_REVOKE = `${OAUTH_BASE}/v1/token/revoke`;
export const OAUTH_USERINFO = `${OAUTH_BASE}/v1/userinfo`;

export interface PendingAuth {
  state: string;
  verifier: string;
  nonce: string;
  sessionTokenHash?: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  token_type: string;
  expires_in: number;
  scope: string;
}

export interface ResourceInfo {
  owner: { id: string; type: 'User' | 'Group' };
  resources: {
    universe?: { ids: string[] };
    creator?: { ids: string[] };
  };
}

export interface UserInfo {
  sub: string;
  name?: string;
  nickname?: string;
  preferred_username?: string;
  picture?: string | null;
  profile?: string;
}

export type FetchLike = typeof fetch;

export class RobloxOAuth {
  constructor(
    private readonly config: AppConfig,
    private readonly cache: Cache,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async startAuthorization(sessionTokenHash?: string): Promise<{ url: string; state: string }> {
    const { verifier, challenge } = generatePkce();
    const state = randomOpaque(24);
    const nonce = randomOpaque(16);
    const pending: PendingAuth = { state, verifier, nonce, sessionTokenHash };
    await this.cache.set(`oauth:pending:${state}`, JSON.stringify(pending), 600);

    const params = new URLSearchParams({
      client_id: this.config.roblox.clientId,
      redirect_uri: this.config.roblox.redirectUri,
      response_type: 'code',
      scope: this.config.roblox.scopes.join(' '),
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      nonce,
    });
    return { url: `${OAUTH_AUTHORIZE}?${params.toString()}`, state };
  }

  async consumePending(state: string): Promise<PendingAuth> {
    const raw = await this.cache.get(`oauth:pending:${state}`);
    if (!raw) throw new AppError('UNAUTHENTICATED', 'OAuth state expired or invalid. Restart authorization.', 401);
    await this.cache.del(`oauth:pending:${state}`); // single use
    return JSON.parse(raw) as PendingAuth;
  }

  private clientAuthParams(): Record<string, string> {
    return {
      client_id: this.config.roblox.clientId,
      client_secret: this.config.roblox.clientSecret,
    };
  }

  private async postForm<T>(url: string, params: Record<string, string>): Promise<T> {
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new AppError('ROBLOX_API_ERROR', `Roblox OAuth request failed (${res.status}): ${text.slice(0, 400)}`, 502);
    }
    return res.json() as Promise<T>;
  }

  exchangeCode(code: string, verifier: string): Promise<TokenResponse> {
    return this.postForm<TokenResponse>(OAUTH_TOKEN, {
      ...this.clientAuthParams(),
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
    });
  }

  refresh(refreshToken: string): Promise<TokenResponse> {
    return this.postForm<TokenResponse>(OAUTH_TOKEN, {
      ...this.clientAuthParams(),
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
  }

  introspect(token: string): Promise<{ active: boolean; sub?: string; scope?: string; exp?: number; aud?: string }> {
    return this.postForm(OAUTH_INTROSPECT, { ...this.clientAuthParams(), token });
  }

  resources(accessToken: string): Promise<{ resource_infos: ResourceInfo[] }> {
    return this.postForm(OAUTH_RESOURCES, { ...this.clientAuthParams(), token: accessToken });
  }

  async revoke(refreshToken: string): Promise<void> {
    await this.postForm(OAUTH_REVOKE, { ...this.clientAuthParams(), token: refreshToken });
  }

  async userinfo(accessToken: string): Promise<UserInfo> {
    const res = await this.fetchImpl(OAUTH_USERINFO, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new AppError('ROBLOX_API_ERROR', `Roblox userinfo failed (${res.status}): ${text.slice(0, 400)}`, 502);
    }
    return res.json() as Promise<UserInfo>;
  }
}
