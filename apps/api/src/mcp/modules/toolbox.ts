import { AppError } from '../../errors.js';
import { createInstance } from '../../place/model.js';
import { applyEditorProperty } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, unsupported, type McpToolDefinition } from '../context.js';

export const toolboxTools: McpToolDefinition[] = [
  tool('Toolbox', 'toolbox.get_asset', 'Verify a Toolbox/creator asset by real Roblox Asset ID via official Assets API.', {
    type: 'object', required: ['assetId'], properties: { assetId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId })).data),
  tool('Toolbox', 'toolbox.get_asset_versions', 'Read real versions of a Toolbox asset.', {
    type: 'object', required: ['assetId'], properties: { assetId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('listAssetVersions', { assetId: a.assetId }, { query: { maxPageSize: 50 } })).data),
  tool('Toolbox', 'toolbox.list_universe_packages', 'List real published packages of a universe.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getUniversePackages', { universeId: a.universeId })).data;
  }),
  tool('Toolbox', 'toolbox.get_asset_quotas', 'Read real asset upload quotas.', {}, async (_a, ctx) =>
    (await ctx.projects.cloud(ctx.session).call('getUserAssetQuotas', { userId: ctx.session.robloxUserId })).data),
  tool('Toolbox', 'toolbox.insert_verified_asset', 'Insert a verified Roblox asset ID as a real instance property (e.g. MeshId, Texture, SoundId, AnimationId) into the active place.', {
    type: 'object', required: ['referent', 'propertyName', 'assetId'], properties: {
      referent: { type: 'string' }, propertyName: { type: 'string', enum: ['MeshId', 'Texture', 'SoundId', 'AnimationId', 'Decal', 'TextureId'] },
      assetId: { type: 'string' },
    },
  }, async (a, ctx) => {
    const verified = (await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId })).data;
    const { projectId, doc } = await loadDocument(ctx);
    const node = doc.index.get(String(a.referent));
    if (!node) throw new AppError('NOT_FOUND', `Referent ${a.referent} not found`);
    applyEditorProperty(node, a.propertyName, `rbxassetid://${a.assetId}`);
    const saved = await saveDocument(ctx, projectId, doc, 'toolbox.insert_verified_asset', a);
    return { referent: node.referent, property: a.propertyName, value: `rbxassetid://${a.assetId}`, verifiedAsset: verified, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Toolbox', 'toolbox.create_instance_with_asset', 'Create a real MeshPart/Decal/Sound instance referencing a verified Roblox asset ID.', {
    type: 'object', required: ['className', 'name', 'parentReferent', 'assetId'], properties: {
      className: { type: 'string', enum: ['MeshPart', 'Decal', 'Texture', 'Sound', 'SpecialMesh'] },
      name: { type: 'string' }, parentReferent: { type: 'string' }, assetId: { type: 'string' },
      propertyName: { type: 'string' },
    },
  }, async (a, ctx) => {
    const verified = (await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId })).data;
    const { projectId, doc } = await loadDocument(ctx);
    const parent = doc.index.get(String(a.parentReferent));
    if (!parent) throw new AppError('NOT_FOUND', 'Parent not found');
    const node = createInstance(doc, a.className, a.name, parent);
    const prop = a.propertyName ?? (a.className === 'Sound' ? 'SoundId'
      : a.className === 'MeshPart' || a.className === 'SpecialMesh' ? 'MeshId'
      : 'Texture');
    applyEditorProperty(node, prop, `rbxassetid://${a.assetId}`);
    const saved = await saveDocument(ctx, projectId, doc, 'toolbox.create_instance_with_asset', a);
    return { referent: node.referent, className: a.className, property: prop, verifiedAsset: verified, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Toolbox', 'toolbox.search_marketplace', 'Marketplace/Toolbox search is not available via third-party OAuth.', {}, async () =>
    unsupported('toolbox.search_marketplace', 'Roblox Marketplace/Creator Store search endpoints do not support third-party OAuth. Use Creator Dashboard or Roblox Studio Toolbox, then pass the verified Asset ID to toolbox.get_asset.')),
];
