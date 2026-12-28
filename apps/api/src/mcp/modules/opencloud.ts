import { AppError } from '../../errors.js';
import { ENDPOINTS, type EndpointName } from '../../roblox/client.js';
import { tool, type McpToolDefinition } from '../context.js';

export const openCloudTools: McpToolDefinition[] = [
  tool('Open Cloud', 'opencloud.list_endpoints', 'List every official Roblox Open Cloud endpoint supported by TÜRK STÜDİO with its allowed auth method and scopes.', {}, async () => ({
    endpoints: Object.entries(ENDPOINTS).map(([name, spec]) => ({ name, ...spec })),
    policy: 'Only official Roblox OpenAPI endpoints are callable. Legacy cookie-based develop.roblox.com APIs are never used.',
  })),
  tool('Open Cloud', 'opencloud.get_scopes', 'Return the OAuth scopes granted to this session and the verified first-party-only limitations.', {}, async (_a, ctx) => ({
    grantedScopes: ctx.session.scopes,
    grantedUniverseIds: [...new Set(ctx.session.resourceInfos.flatMap((r) => r.resources?.universe?.ids ?? []))],
    creatorWideGrant: ctx.session.resourceInfos.some((r) => r.resources?.creator?.ids?.includes('U')),
    firstPartyOnlyEndpoints: ['Cloud_GetInstance', 'Cloud_ListInstanceChildren', 'Cloud_UpdateInstance', 'POST /universes/v1/{universeId}/places/{placeId}/versions'],
  })),
  tool('Open Cloud', 'opencloud.call', 'Call a whitelisted official Roblox Open Cloud endpoint with verified auth method, scope and universe permission checks.', {
    type: 'object', required: ['endpoint'], properties: {
      endpoint: { type: 'string' }, params: { type: 'object' }, query: { type: 'object' }, body: {},
    },
  }, async (a, ctx) => {
    if (!(a.endpoint in ENDPOINTS)) throw new AppError('VALIDATION_ERROR', `Unknown official endpoint: ${a.endpoint}. Use opencloud.list_endpoints.`);
    if (a.params?.universeId) await ctx.projects.ensureUniverseAllowed(ctx.session, String(a.params.universeId));
    const result = await ctx.projects.cloud(ctx.session).call(a.endpoint as EndpointName, a.params ?? {}, { query: a.query, body: a.body });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: `opencloud.${a.endpoint}`, details: { params: a.params ?? {} } });
    return result.data;
  }, { mutating: true }),
  tool('Open Cloud', 'opencloud.get_universe', 'Official GET /cloud/v2/universes/{universeId}.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getUniverse', { universeId: a.universeId })).data;
  }),
  tool('Open Cloud', 'opencloud.get_place', 'Official GET /cloud/v2/universes/{universeId}/places/{placeId}.', {
    type: 'object', required: ['universeId', 'placeId'], properties: { universeId: { type: 'string' }, placeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getPlace', { universeId: a.universeId, placeId: a.placeId })).data;
  }),
  tool('Open Cloud', 'opencloud.get_asset', 'Official GET /assets/v1/assets/{assetId}.', {
    type: 'object', required: ['assetId'], properties: { assetId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId })).data),
  tool('Open Cloud', 'opencloud.get_operation', 'Official GET /assets/v1/operations/{operationId} for async upload operations.', {
    type: 'object', required: ['operationId'], properties: { operationId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getOperation', { operationId: a.operationId })).data),
  tool('Open Cloud', 'opencloud.restart_servers', 'Official POST /cloud/v2/universes/{universeId}:restartServers.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('restartServers', { universeId: a.universeId });
    return data ?? { restarted: true };
  }, { mutating: true }),
  tool('Open Cloud', 'opencloud.publish_message', 'Publish a MessagingService message to a real universe.', {
    type: 'object', required: ['universeId', 'topic', 'message'], properties: { universeId: { type: 'string' }, topic: { type: 'string' }, message: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('publishMessage', { universeId: a.universeId }, { body: { topic: a.topic, message: a.message } });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'opencloud.publish_message', resourceType: 'universe', resourceId: a.universeId, details: { topic: a.topic } });
    return data ?? { published: true };
  }, { mutating: true }),
  tool('Open Cloud', 'opencloud.get_game_servers', 'List real active game servers via official server-management API.', {
    type: 'object', required: ['universeId', 'placeId', 'versionNumber'], properties: {
      universeId: { type: 'string' }, placeId: { type: 'string' }, versionNumber: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getGameServers', { universeId: a.universeId, placeId: a.placeId, versionNumber: a.versionNumber })).data;
  }),
  tool('Open Cloud', 'opencloud.get_game_server_logs', 'Read real server logs via official server-management API.', {
    type: 'object', required: ['universeId', 'placeId', 'versionNumber', 'jobId'], properties: {
      universeId: { type: 'string' }, placeId: { type: 'string' }, versionNumber: { type: 'string' }, jobId: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getGameServerLogs', { universeId: a.universeId, placeId: a.placeId, versionNumber: a.versionNumber, jobId: a.jobId })).data;
  }),
  tool('Open Cloud', 'opencloud.translate_text', 'Translate text using official Cloud/v2 :translateText.', {
    type: 'object', required: ['universeId', 'text', 'sourceLanguageCode', 'targetLanguageCodes'], properties: {
      universeId: { type: 'string' }, text: { type: 'string' }, sourceLanguageCode: { type: 'string' }, targetLanguageCodes: { type: 'array', items: { type: 'string' } },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('translateText', { universeId: a.universeId }, { body: {
      text: a.text, sourceLanguageCode: a.sourceLanguageCode, targetLanguageCodes: a.targetLanguageCodes,
    } })).data;
  }, { mutating: true }),
];
