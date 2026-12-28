import { AppError } from '../errors.js';
import type { FetchLike } from './oauth.js';

export const CLOUD_BASE = 'https://apis.roblox.com';

export type AuthMethod = 'oauth' | 'api-key';

export interface RobloxAuthContext {
  method: AuthMethod;
  /** Only supplied by RobloxOAuth after token refresh. */
  getAccessToken: () => Promise<string>;
  scopes: () => Promise<string[]>;
  /** User-provided Open Cloud API key, encrypted at rest in DB. */
  getApiKey?: () => Promise<string | null>;
  /** Universe IDs explicitly granted by OAuth token/resources or BYOK resource config. */
  allowedUniverseIds: () => Promise<Set<string>>;
}

export interface EndpointSpec {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  /** Auth methods officially supported by Roblox for this endpoint. */
  auth: AuthMethod[];
  /** OAuth scopes that satisfy this endpoint (any one). Empty = any valid OAuth token. */
  scopes?: string[];
}

/**
 * Verified from official Roblox OpenAPI document (creator-docs/content/en-us/reference/cloud/openapi.json).
 * Endpoints not listed here are deliberately not implemented (no legacy cookie APIs).
 */
export const ENDPOINTS = {
  getUniverse: { method: 'GET', path: '/cloud/v2/universes/{universeId}', auth: ['oauth', 'api-key'] },
  updateUniverse: { method: 'PATCH', path: '/cloud/v2/universes/{universeId}', auth: ['oauth', 'api-key'], scopes: ['universe:write'] },
  getPlace: { method: 'GET', path: '/cloud/v2/universes/{universeId}/places/{placeId}', auth: ['oauth', 'api-key'] },
  updatePlace: { method: 'PATCH', path: '/cloud/v2/universes/{universeId}/places/{placeId}', auth: ['oauth', 'api-key'], scopes: ['universe.place:write'] },
  createPlace: { method: 'POST', path: '/universes/v1/user/universes/{universeId}/places', auth: ['oauth', 'api-key'], scopes: ['universe.place:write'] },
  createUniverse: { method: 'POST', path: '/universes/v1/universes/create', auth: ['oauth', 'api-key'], scopes: ['universe:write'] },
  getSessionPlaces: { method: 'GET', path: '/universe-session-metadata-service/v1/universes/{universeId}/places', auth: ['oauth', 'api-key'], scopes: ['universe:read'] },
  getAsset: { method: 'GET', path: '/assets/v1/assets/{assetId}', auth: ['oauth', 'api-key'], scopes: ['asset:read'] },
  createAsset: { method: 'POST', path: '/assets/v1/assets', auth: ['oauth', 'api-key'], scopes: ['asset:write'] },
  updateAsset: { method: 'PATCH', path: '/assets/v1/assets/{assetId}', auth: ['oauth', 'api-key'], scopes: ['universe:publish', 'universe-places:write', 'asset:write'] },
  listAssetVersions: { method: 'GET', path: '/assets/v1/assets/{assetId}/versions', auth: ['oauth', 'api-key'], scopes: ['asset:read'] },
  getAssetVersion: { method: 'GET', path: '/assets/v1/assets/{assetId}/versions/{versionNumber}', auth: ['oauth', 'api-key'], scopes: ['asset:read'] },
  rollbackAssetVersion: { method: 'POST', path: '/assets/v1/assets/{assetId}/versions:rollback', auth: ['oauth', 'api-key'], scopes: ['asset:write', 'universe-places:write'] },
  getOperation: { method: 'GET', path: '/assets/v1/operations/{operationId}', auth: ['oauth', 'api-key'], scopes: ['asset:write', 'universe-places:write', 'universe:publish'] },
  getPlaceSafetyStatus: { method: 'GET', path: '/content-safety/v1/places/{assetId}/safety-status', auth: ['oauth', 'api-key'], scopes: ['universe.place:read'] },
  getUniversePackages: { method: 'GET', path: '/packages-api/v1/universes/{universeId}/packages', auth: ['oauth', 'api-key'], scopes: ['universe.place:read'] },
  getPlaceVersionHistory: { method: 'GET', path: '/place-version-history-api/v1/{placeId}/history', auth: ['api-key'], scopes: ['universe.place:read'] },
  updatePlaceVersionNotes: { method: 'POST', path: '/place-version-history-api/v1/{placeId}/version/{version}/notes', auth: ['api-key'], scopes: ['universe.place:write'] },
  restartServers: { method: 'POST', path: '/cloud/v2/universes/{universeId}:restartServers', auth: ['oauth', 'api-key'], scopes: ['universe:write'] },
  publishMessage: { method: 'POST', path: '/cloud/v2/universes/{universeId}:publishMessage', auth: ['oauth', 'api-key'], scopes: ['universe-messaging-service:publish'] },
  getGameServers: { method: 'GET', path: '/server-management/v1/universes/{universeId}/places/{placeId}/versions/{versionNumber}/game-servers', auth: ['oauth', 'api-key'], scopes: ['universe:read'] },
  getGameServerLogs: { method: 'GET', path: '/server-management/v1/universes/{universeId}/places/{placeId}/versions/{versionNumber}/game-servers/{jobId}/logs', auth: ['oauth', 'api-key'], scopes: ['universe:read'] },
  getPlaceContributors: { method: 'GET', path: '/place-version-history-api/v1/{placeId}/contributors', auth: ['api-key'], scopes: ['universe.place:read'] },
  getDataStores: { method: 'GET', path: '/datastores/v1/universes/{universeId}/standard-datastores', auth: ['api-key'], scopes: ['universe-datastores.control:list'] },
  listDataStoreEntries: { method: 'GET', path: '/datastores/v1/universes/{universeId}/standard-datastores/datastore/entries', auth: ['api-key'], scopes: ['universe-datastores.objects:list'] },
  getDataStoreEntry: { method: 'GET', path: '/datastores/v1/universes/{universeId}/standard-datastores/datastore/entries/entry', auth: ['api-key'], scopes: ['universe-datastores.objects:read'] },
  setDataStoreEntry: { method: 'POST', path: '/datastores/v1/universes/{universeId}/standard-datastores/datastore/entries/entry', auth: ['api-key'], scopes: ['universe-datastores.objects:update', 'universe-datastores.objects:create'] },
  deleteDataStoreEntry: { method: 'DELETE', path: '/datastores/v1/universes/{universeId}/standard-datastores/datastore/entries/entry', auth: ['api-key'], scopes: ['universe-datastores.objects:delete'] },
  listDataStoreEntryVersions: { method: 'GET', path: '/datastores/v1/universes/{universeId}/standard-datastores/datastore/entries/entry/versions', auth: ['api-key'], scopes: ['universe-datastores.versions:list'] },
  getOrderedDataStoreEntries: { method: 'GET', path: '/ordered-data-stores/v1/universes/{universeId}/orderedDataStores/{orderedDataStore}/scopes/{scope}/entries', auth: ['oauth', 'api-key'], scopes: ['universe.ordered-data-store.scope.entry:read'] },
  createOrderedDataStoreEntry: { method: 'POST', path: '/ordered-data-stores/v1/universes/{universeId}/orderedDataStores/{orderedDataStore}/scopes/{scope}/entries', auth: ['oauth', 'api-key'], scopes: ['universe.ordered-data-store.scope.entry:write'] },
  analyticsMetrics: { method: 'POST', path: '/analytics-query-api/v1/universes/{universeId}/metrics', auth: ['oauth', 'api-key'], scopes: ['universe.analytics:read'] },
  analyticsDimensionValues: { method: 'POST', path: '/analytics-query-api/v1/universes/{universeId}/dimension-values', auth: ['oauth', 'api-key'], scopes: ['universe.analytics:read'] },
  getConfigRepository: { method: 'GET', path: '/creator-configs-public-api/v1/configs/universes/{universeId}/repositories/{repository}', auth: ['oauth', 'api-key'], scopes: ['universe:read'] },
  getConfigDraft: { method: 'GET', path: '/creator-configs-public-api/v1/configs/universes/{universeId}/repositories/{repository}/draft', auth: ['oauth', 'api-key'], scopes: ['universe:read'] },
  updateConfigDraft: { method: 'PATCH', path: '/creator-configs-public-api/v1/configs/universes/{universeId}/repositories/{repository}/draft', auth: ['oauth', 'api-key'], scopes: ['universe:write'] },
  publishConfigDraft: { method: 'POST', path: '/creator-configs-public-api/v1/configs/universes/{universeId}/repositories/{repository}/publish', auth: ['oauth', 'api-key'], scopes: ['universe:write'] },
  translateText: { method: 'POST', path: '/cloud/v2/universes/{universeId}:translateText', auth: ['oauth', 'api-key'], scopes: ['universe:write'] },
  getUserAssetQuotas: { method: 'GET', path: '/cloud/v2/users/{userId}/asset-quotas', auth: ['oauth', 'api-key'], scopes: ['asset:read'] },
  getExperiments: { method: 'GET', path: '/creator-configs-public-api/v1/experimentation/universes/{universeId}/experiments', auth: ['oauth', 'api-key'], scopes: ['universe:read'] },
  getGameEvents: { method: 'GET', path: '/virtual-events/v3/universes/{universeId}/game-events', auth: ['oauth', 'api-key'], scopes: ['universe.event:read'] },
  getLiveStats: { method: 'GET', path: '/creator-recommended-events-api/v1/live-stats/universes/{universeId}', auth: ['oauth', 'api-key'], scopes: ['universe.analytics:read'] },
  getClientLogs: { method: 'GET', path: '/server-management/v1/universes/{universeId}/places/{placeId}/game-servers/{jobId}/client-sessions/{sessionId}/logs', auth: ['oauth', 'api-key'], scopes: ['universe:read'] },
} as const satisfies Record<string, EndpointSpec>;

export type EndpointName = keyof typeof ENDPOINTS;

export interface RobloxResponse<T = unknown> {
  status: number;
  data: T;
}

export class RobloxCloudClient {
  constructor(
    private readonly auth: RobloxAuthContext,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private async authorization(spec: EndpointSpec): Promise<Record<string, string>> {
    const method = this.auth.method;
    if (!spec.auth.includes(method)) {
      throw new AppError(
        'UNSUPPORTED_BY_ROBLOX_API',
        `Roblox does not support this endpoint with ${method === 'oauth' ? 'third-party OAuth 2.0' : 'API key'} authentication. ` +
          (method === 'oauth'
            ? 'Create your own Open Cloud API key in Creator Dashboard and add it in TÜRK STÜDİO Settings (BYOK), or use an officially supported OAuth endpoint.'
            : 'Use OAuth 2.0 for this endpoint instead.'),
        422,
        { endpoint: `${spec.method} ${spec.path}` },
      );
    }
    if (method === 'api-key') {
      const key = await this.auth.getApiKey?.();
      if (!key) {
        throw new AppError('FORBIDDEN', 'An Open Cloud API key (BYOK) is required for this operation. Add it in Settings.', 403);
      }
      return { 'x-api-key': key };
    }
    const scopes = await this.auth.scopes();
    if (spec.scopes && spec.scopes.length > 0 && !spec.scopes.some((s) => scopes.includes(s))) {
      throw new AppError('INSUFFICIENT_SCOPE', `Missing required Roblox OAuth scope: ${spec.scopes.join(' or ')}`, 403, { required: spec.scopes, granted: scopes });
    }
    return { Authorization: `Bearer ${await this.auth.getAccessToken()}` };
  }

  async call<T = unknown>(
    endpoint: EndpointName,
    params: Record<string, string | number> = {},
    options: {
      query?: Record<string, string | number | undefined>;
      body?: unknown;
      formData?: FormData;
      timeoutMs?: number;
    } = {},
  ): Promise<RobloxResponse<T>> {
    const spec = ENDPOINTS[endpoint] as EndpointSpec;
    if (this.auth.method === 'oauth' && params.universeId !== undefined) {
      await this.assertUniverseAccess(params.universeId);
    }
    let urlPath: string = spec.path;
    for (const [key, value] of Object.entries(params)) {
      const token = `{${key}}`;
      if (!urlPath.includes(token)) throw new AppError('VALIDATION_ERROR', `Unexpected path parameter: ${key}`);
      urlPath = urlPath.replaceAll(token, encodeURIComponent(String(value)));
    }
    if (urlPath.includes('{')) throw new AppError('VALIDATION_ERROR', `Missing path parameters for ${endpoint}: ${urlPath}`);

    const url = new URL(CLOUD_BASE + urlPath);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers = await this.authorization(spec);
    let body: BodyInit | undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
    try {
      const res = await this.fetchImpl(url.toString(), {
        method: spec.method,
        headers,
        body,
        signal: controller.signal,
      });
      const text = await res.text();
      let data: unknown = null;
      if (text) {
        try { data = JSON.parse(text); } catch { data = text; }
      }
      if (!res.ok) {
        const msg = typeof data === 'object' && data && 'message' in data
          ? String((data as { message: unknown }).message)
          : typeof data === 'string' ? data.slice(0, 400) : res.statusText;
        throw new AppError('ROBLOX_API_ERROR', `Roblox ${spec.method} ${urlPath} failed (${res.status}): ${msg}`, 502, {
          status: res.status,
          body: data,
        });
      }
      return { status: res.status, data: data as T };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new AppError('ROBLOX_API_ERROR', `Roblox request timed out: ${urlPath}`, 504);
      }
      throw new AppError('ROBLOX_API_ERROR', `Roblox network error: ${err instanceof Error ? err.message : String(err)}`, 502);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Checks that the authenticated principal may access the given universe. */
  async assertUniverseAccess(universeId: string | number): Promise<void> {
    const allowed = await this.auth.allowedUniverseIds();
    if (allowed.size === 0) {
      throw new AppError('FORBIDDEN', 'No Roblox universes are authorized for this session.', 403);
    }
    if (!allowed.has(String(universeId))) {
      throw new AppError('FORBIDDEN', `Universe ${universeId} is not in the OAuth granted resources for this session.`, 403);
    }
  }
}
