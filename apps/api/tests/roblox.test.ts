import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { generatePkce } from '../src/crypto.js';
import { ENDPOINTS, RobloxCloudClient, type RobloxAuthContext } from '../src/roblox/client.js';
import { OAUTH_AUTHORIZE, OAUTH_TOKEN, RobloxOAuth } from '../src/roblox/oauth.js';
import type { Cache } from '../src/db/redis.js';

process.env.ROBLOX_CLIENT_ID = 'test-client';
process.env.ROBLOX_CLIENT_SECRET = 'test-secret';
process.env.ROBLOX_REDIRECT_URI = 'turkstudio://oauth';

const memoryCache: Cache = {
  async get() { return null; },
  async set() {},
  async del() {},
  async publish() {},
  async subscribe() { return async () => {}; },
  async quit() {},
};

describe('official Roblox OAuth and Open Cloud client', () => {
  it('generates PKCE S256 challenge and state', async () => {
    const config = loadConfig();
    const oauth = new RobloxOAuth(config, memoryCache);
    const { url, state } = await oauth.startAuthorization();
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(OAUTH_AUTHORIZE);
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('state')).toBe(state);
    expect(parsed.searchParams.get('scope')).toContain('universe:publish');
    const { verifier, challenge } = generatePkce();
    expect(verifier).not.toBe(challenge);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('exchanges code and reads resources using official token endpoint', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = (async (url: any, init?: any) => {
      calls.push({ url: String(url), init });
      if (String(url) === OAUTH_TOKEN) return new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 900, scope: 'universe:read', token_type: 'Bearer' }), { status: 200 });
      throw new Error('unexpected ' + url);
    }) as typeof fetch;
    const oauth = new RobloxOAuth(loadConfig(), memoryCache, fakeFetch);
    const tokens = await oauth.exchangeCode('code123', 'verifier123');
    expect(tokens.access_token).toBe('a');
    expect(calls[0].init?.body).toContain('grant_type=authorization_code');
    expect(calls[0].init?.body).toContain('code_verifier=verifier123');
    expect(calls[0].init?.body).toContain('client_secret=test-secret');
  });

  it('enforces auth method, scopes and universe grants before calling Roblox', async () => {
    const auth: RobloxAuthContext = {
      method: 'oauth',
      getAccessToken: async () => 'access',
      scopes: async () => ['universe:read'],
      allowedUniverseIds: async () => new Set(['123']),
    };
    const fakeFetch = (async () => new Response('{}', { status: 200 })) as typeof fetch;
    const client = new RobloxCloudClient(auth, fakeFetch);
    await expect(client.call('getDataStores', { universeId: '123' })).rejects.toThrow(/does not support this endpoint with third-party OAuth/);
    await expect(client.call('analyticsMetrics', { universeId: '123' })).rejects.toThrow(/Missing required Roblox OAuth scope/);
    await expect(client.call('getUniverse', { universeId: '999' })).rejects.toThrow(/not in the OAuth granted resources/);
    await expect(client.call('unknown' as any)).rejects.toThrow();
    expect(ENDPOINTS.updateAsset.path).toBe('/assets/v1/assets/{assetId}');
    expect(ENDPOINTS.updateAsset.auth).toContain('oauth');
  });

  it('performs real PATCH place publish multipart and polls Operation until done', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = (async (url: any, init?: any) => {
      calls.push({ url: String(url), init });
      if (String(url).includes('/assets/v1/assets/12345') && init.method === 'PATCH') {
        return new Response(JSON.stringify({ path: 'operations/op-1' }), { status: 200 });
      }
      if (String(url).includes('/assets/v1/operations/op-1')) {
        return new Response(JSON.stringify({ done: true, response: { revisionId: '77', isPublished: true } }), { status: 200 });
      }
      throw new Error('unexpected ' + url);
    }) as typeof fetch;
    const auth: RobloxAuthContext = {
      method: 'oauth',
      getAccessToken: async () => 'token',
      scopes: async () => ['universe:publish'],
      allowedUniverseIds: async () => new Set(['1']),
    };
    const client = new RobloxCloudClient(auth, fakeFetch);
    const form = new FormData();
    form.append('request', JSON.stringify({ assetId: '12345', assetType: 'Place', published: true }));
    form.append('fileContent', new Blob([Buffer.from('<roblox version="4"></roblox>')]), 'place.rbxlx');
    const patch = await client.call('updateAsset', { assetId: '12345' }, { formData: form });
    expect(patch.data).toEqual({ path: 'operations/op-1' });
    expect((calls[0].init?.body as FormData).get('request')).toContain('"assetType":"Place"');
    const op = await client.call('getOperation', { operationId: 'op-1' });
    expect((op.data as any).response.revisionId).toBe('77');
  });
});
