import { AppError } from '../../errors.js';
import { loadDocument, tool, type McpToolDefinition } from '../context.js';

export const versionTools: McpToolDefinition[] = [
  tool('Version', 'version.list_place_versions', 'List real Roblox place asset versions via official Assets API.', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' }, pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 50 }, pageToken: { type: 'string' } },
  }, async (a, ctx) => ctx.projects.listVersions(ctx.session, String(a.placeId))),
  tool('Version', 'version.get_asset_version', 'Fetch official metadata for a specific asset version.', {
    type: 'object', required: ['placeId', 'versionNumber'], properties: { placeId: { type: 'string' }, versionNumber: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getAssetVersion', { assetId: a.placeId, versionNumber: a.versionNumber })).data),
  tool('Version', 'version.get_history', 'Get place version history via /place-version-history-api/v1/{placeId}/history (requires BYOK API key).', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getPlaceVersionHistory', { placeId: a.placeId })).data),
  tool('Version', 'version.set_notes', 'Set release notes for a place version (requires BYOK API key).', {
    type: 'object', required: ['placeId', 'version', 'notes'], properties: { placeId: { type: 'string' }, version: { type: 'string' }, notes: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('updatePlaceVersionNotes', { placeId: a.placeId, version: a.version }, { body: { notes: a.notes } });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'version.set_notes', resourceType: 'place', resourceId: a.placeId, details: { version: a.version } });
    return data ?? { updated: true };
  }, { mutating: true }),
  tool('Version', 'version.get_project_revisions', 'List local editing revisions of the active project.', {
    type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
  }, async (a, ctx) => {
    const { projectId } = await loadDocument(ctx);
    const res = await ctx.db.query(
      'SELECT revision, operation_type, operation_payload, created_at FROM project_revisions WHERE project_id=$1 ORDER BY revision DESC LIMIT $2',
      [projectId, Math.min(200, Number(a.limit ?? 50))],
    );
    return { projectId, revisions: res.rows };
  }),
  tool('Version', 'version.compare_revisions', 'Compare two local project revisions to identify which operation types changed.', {
    type: 'object', required: ['fromRevision', 'toRevision'], properties: { fromRevision: { type: 'integer' }, toRevision: { type: 'integer' } },
  }, async (a, ctx) => {
    const { projectId } = await loadDocument(ctx);
    const res = await ctx.db.query(
      'SELECT revision, operation_type, operation_payload, created_at FROM project_revisions WHERE project_id=$1 AND revision BETWEEN $2 AND $3 ORDER BY revision ASC',
      [projectId, Math.min(a.fromRevision, a.toRevision), Math.max(a.fromRevision, a.toRevision)],
    );
    return { projectId, fromRevision: a.fromRevision, toRevision: a.toRevision, changes: res.rows };
  }),
  tool('Version', 'version.rollback', 'Roll back a Roblox place to a previous version using official :rollback (requires confirm=true).', {
    type: 'object', required: ['placeId', 'versionNumber', 'confirm'], properties: {
      placeId: { type: 'string' }, versionNumber: { type: 'string' }, confirm: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'Rollback requires { "confirm": true }');
    const { data } = await ctx.projects.cloud(ctx.session).call('rollbackAssetVersion', { assetId: a.placeId }, { body: { versionNumber: Number(a.versionNumber) } });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'version.rollback', resourceType: 'place', resourceId: a.placeId, details: { versionNumber: a.versionNumber } });
    return data ?? { rolledBack: true };
  }, { mutating: true }),
];
