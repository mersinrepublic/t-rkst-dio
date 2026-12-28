import { AppError } from '../../errors.js';
import { allHandles, nodeSummary } from '../../place/model.js';
import { publishWarnings } from '../../place/operations.js';
import { loadDocument, requireProject, tool, type McpToolDefinition } from '../context.js';

async function projectRow(ctx: import('../context.js').McpContext) {
  const id = requireProject(ctx);
  const res = await ctx.db.query('SELECT * FROM projects WHERE id=$1 AND user_id=$2', [id, ctx.session.userId]);
  if (!res.rows.length) throw new AppError('NOT_FOUND', 'Project not found');
  return res.rows[0];
}

export const publishingTools: McpToolDefinition[] = [
  tool('Publishing', 'publishing.get_status', 'Read the current project dirty state, base Roblox version, scopes and publish warnings before saving.', {}, async (_a, ctx) => {
    const row = await projectRow(ctx);
    const scopes = await ctx.session.auth.scopes();
    let doc = null;
    if (row.document) {
      const { doc: loaded } = await loadDocument(ctx);
      doc = loaded;
    }
    return {
      projectId: row.id,
      placeId: row.place_id,
      universeId: row.universe_id,
      format: row.source_format,
      currentRevision: row.current_revision,
      dirty: row.dirty,
      baseVersion: row.base_version,
      grantedScopes: scopes,
      canPublish: scopes.includes('universe:publish') || scopes.includes('asset:write'),
      canSaveDraft: scopes.includes('universe-places:write') || scopes.includes('asset:write'),
      warnings: doc ? publishWarnings(doc) : ['Binary .rbxl supports unmodified passthrough publishing only'],
    };
  }),
  tool('Publishing', 'publishing.preview_package', 'Serialize the real edited .rbxlx and return exact byte size, SHA-256 and unsupported-instance warnings without uploading.', {}, async (_a, ctx) => {
    const row = await projectRow(ctx);
    const exported = await ctx.projects.exportProject(ctx.session, row.id);
    const { doc } = await loadDocument(ctx);
    return {
      filename: exported.filename,
      mimeType: exported.mimeType,
      bytes: exported.buffer.length,
      sha256: exported.sha256,
      withinRobloxLimit: exported.buffer.length <= 20 * 1024 * 1024,
      instanceCount: doc.index.size,
      warnings: publishWarnings(doc),
      unsupportedClassesPresent: [...new Set(allHandles(doc).map((n) => nodeSummary(doc, n).className))]
        .filter((c) => ['EditableImage', 'EditableMesh', 'PartOperation', 'SurfaceAppearance', 'BaseWrap'].includes(c)),
    };
  }),
  tool('Publishing', 'publishing.save_draft', 'Save a private (unpublished) place version to Roblox via official PATCH /assets/v1/assets/{placeId}. Requires confirm=true.', {
    type: 'object', required: ['confirm'], properties: { confirm: { type: 'boolean' }, expectedVersion: { type: 'string' } },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'Saving a place version requires explicit { "confirm": true }.');
    const row = await projectRow(ctx);
    return ctx.projects.publishProject(ctx.session, row.id, { confirm: true, published: false, expectedVersion: a.expectedVersion });
  }, { mutating: true, requiresProject: true }),
  tool('Publishing', 'publishing.publish', 'Publish a real place version to Roblox via official Open Cloud Assets API and return the new revision ID. Requires confirm=true.', {
    type: 'object', required: ['confirm'], properties: { confirm: { type: 'boolean' }, expectedVersion: { type: 'string' } },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'Publishing requires explicit { "confirm": true }.');
    const row = await projectRow(ctx);
    return ctx.projects.publishProject(ctx.session, row.id, { confirm: true, published: true, expectedVersion: a.expectedVersion });
  }, { mutating: true, requiresProject: true }),
  tool('Publishing', 'publishing.list_operations', 'List real publish/save operations and their Roblox Operation IDs and resulting revisions.', {}, async (_a, ctx) => {
    const res = await ctx.db.query(
      `SELECT p.id, p.place_id::text AS place_id, p.operation_id, p.published, p.status, p.revision_id::text AS revision_id,
              p.error_message, p.created_at, p.completed_at
       FROM publish_operations p WHERE p.user_id=$1 ORDER BY p.created_at DESC LIMIT 50`,
      [ctx.session.userId],
    );
    return { operations: res.rows };
  }),
  tool('Publishing', 'publishing.check_version_conflict', 'Compare the imported base version against the live Roblox place version before publishing.', {}, async (_a, ctx) => {
    const row = await projectRow(ctx);
    const { data } = await ctx.projects.cloud(ctx.session).call<{ revisionId?: string }>('getAsset', { assetId: row.place_id });
    const live = data?.revisionId ? String(data.revisionId) : null;
    return {
      placeId: row.place_id,
      baseVersion: row.base_version,
      liveVersion: live,
      conflict: Boolean(live && row.base_version && live !== row.base_version),
    };
  }),
  tool('Publishing', 'publishing.rollback', 'Roll back a place to a previous real version using official :rollback. Requires confirm=true.', {
    type: 'object', required: ['placeId', 'versionNumber', 'confirm'], properties: {
      placeId: { type: 'string' }, versionNumber: { type: 'string' }, confirm: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'Rollback requires { "confirm": true }');
    const { data } = await ctx.projects.cloud(ctx.session).call('rollbackAssetVersion', { assetId: a.placeId }, { body: { versionNumber: Number(a.versionNumber) } });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'publishing.rollback', resourceType: 'place', resourceId: a.placeId, details: { versionNumber: a.versionNumber } });
    return data ?? { rolledBack: true, placeId: a.placeId, versionNumber: a.versionNumber };
  }, { mutating: true }),
];
