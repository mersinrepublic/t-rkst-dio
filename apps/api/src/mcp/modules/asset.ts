import { AppError } from '../../errors.js';
import { tool, type McpToolDefinition } from '../context.js';

export const assetTools: McpToolDefinition[] = [
  tool('Asset', 'asset.get', 'Fetch official Assets API metadata for any Roblox asset ID (name, type, revision, createTime).', {
    type: 'object', required: ['assetId'], properties: { assetId: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId });
    return data;
  }),
  tool('Asset', 'asset.list_versions', 'List real version history of an asset via official /assets/v1/assets/{assetId}/versions.', {
    type: 'object', required: ['assetId'], properties: { assetId: { type: 'string' }, pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 50 }, pageToken: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('listAssetVersions', { assetId: a.assetId }, {
      query: { maxPageSize: a.pageSize ?? 50, pageToken: a.pageToken },
    });
    return data;
  }),
  tool('Asset', 'asset.get_version', 'Get one asset version by version number.', {
    type: 'object', required: ['assetId', 'versionNumber'], properties: { assetId: { type: 'string' }, versionNumber: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('getAssetVersion', { assetId: a.assetId, versionNumber: a.versionNumber });
    return data;
  }),
  tool('Asset', 'asset.rollback_version', 'Roll back an asset to a previous version using official :rollback (requires confirmation).', {
    type: 'object', required: ['assetId', 'versionNumber', 'confirm'], properties: {
      assetId: { type: 'string' }, versionNumber: { type: 'string' }, confirm: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'Rollback requires { "confirm": true }');
    const { data } = await ctx.projects.cloud(ctx.session).call('rollbackAssetVersion', { assetId: a.assetId }, { body: { versionNumber: Number(a.versionNumber) } });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'asset.rollback', resourceType: 'asset', resourceId: a.assetId, details: { versionNumber: a.versionNumber } });
    return data ?? { rolledBack: true, assetId: a.assetId, versionNumber: a.versionNumber };
  }, { mutating: true }),
  tool('Asset', 'asset.get_operation', 'Poll an official Open Cloud asynchronous Operation ID.', {
    type: 'object', required: ['operationId'], properties: { operationId: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('getOperation', { operationId: a.operationId });
    return data;
  }),
  tool('Asset', 'asset.get_quotas', 'Read real user asset upload quotas from /cloud/v2/users/{userId}/asset-quotas.', {}, async (_a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('getUserAssetQuotas', { userId: ctx.session.robloxUserId });
    return data;
  }),
  tool('Asset', 'asset.list_packages', 'List real package assets associated with a universe (public packages).', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('getUniversePackages', { universeId: a.universeId });
    return data;
  }),
  tool('Asset', 'asset.create_from_file', 'Upload a real asset file via official POST /assets/v1/assets (multipart, max 20 MB).', {
    type: 'object', required: ['assetType', 'fileName', 'fileBase64'], properties: {
      assetType: { type: 'string' }, fileName: { type: 'string' }, fileBase64: { type: 'string' },
    },
  }, async (a, ctx) => {
    const buf = Buffer.from(a.fileBase64, 'base64');
    if (buf.length === 0 || buf.length > ctx.config.maxPlaceFileBytes) throw new AppError('VALIDATION_ERROR', 'File must be 1 byte to 20 MB');
    const form = new FormData();
    form.append('request', JSON.stringify({ assetType: a.assetType, fileName: a.fileName }));
    form.append('fileContent', new Blob([new Uint8Array(buf)]), a.fileName);
    const { data } = await ctx.projects.cloud(ctx.session).call('createAsset', {}, { formData: form, timeoutMs: 120000 });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'asset.created', details: { assetType: a.assetType, fileName: a.fileName } });
    return data;
  }, { mutating: true }),
];
