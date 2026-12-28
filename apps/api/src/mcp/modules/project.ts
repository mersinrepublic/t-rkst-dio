import { AppError } from '../../errors.js';
import { applyOperation } from '../../place/operations.js';
import { loadDocument, saveDocument, tool, type McpToolDefinition } from '../context.js';

export const projectTools: McpToolDefinition[] = [
  tool('Project', 'project.import', 'Import a genuine .rbxl/.rbxlx/.rbxm/.rbxmx file (base64) exported from Roblox Studio for a verified Universe ID + Place ID.', {
    type: 'object', required: ['universeId', 'placeId', 'fileBase64'], properties: {
      universeId: { type: 'string' }, placeId: { type: 'string' }, fileBase64: { type: 'string' }, filename: { type: 'string' },
    },
  }, async (a, ctx) => {
    const buf = Buffer.from(a.fileBase64, 'base64');
    if (!buf.length) throw new AppError('VALIDATION_ERROR', 'Empty fileBase64');
    const imported = await ctx.projects.importProject(ctx.session, String(a.universeId), String(a.placeId), buf, a.filename);
    await ctx.cache.set(`active_project:${ctx.session.userId}`, imported.projectId, 86400);
    return imported;
  }, { mutating: true }),
  tool('Project', 'project.set_active', 'Select which imported project subsequent editor tools operate on.', {
    type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } },
  }, async (a, ctx) => {
    const res = await ctx.db.query('SELECT id, universe_id::text AS universe_id, place_id::text AS place_id FROM projects WHERE id=$1 AND user_id=$2', [a.projectId, ctx.session.userId]);
    if (!res.rows.length) throw new AppError('NOT_FOUND', 'Project not found');
    await ctx.cache.set(`active_project:${ctx.session.userId}`, a.projectId, 86400);
    return { activeProjectId: a.projectId, ...res.rows[0] };
  }, { mutating: true }),
  tool('Project', 'project.get', 'Get project metadata, explorer tree and script list.', {
    type: 'object', properties: { projectId: { type: 'string' } },
  }, async (a, ctx) => ctx.projects.getProject(ctx.session, a.projectId ?? loadDocumentId(ctx))),
  tool('Project', 'project.list', 'List all real projects imported by the signed-in user.', {}, async (_a, ctx) => {
    const res = await ctx.db.query(
      `SELECT p.id, p.universe_id::text AS universe_id, p.place_id::text AS place_id, p.source_format,
              p.current_revision, p.dirty, p.base_version::text AS base_version, p.created_at, p.updated_at,
              u.display_name AS universe_name
       FROM projects p LEFT JOIN universes u ON u.id=p.universe_id WHERE p.user_id=$1 ORDER BY p.updated_at DESC`,
      [ctx.session.userId],
    );
    return { projects: res.rows, activeProjectId: ctx.activeProjectId };
  }),
  tool('Project', 'project.export', 'Export the real (edited) .rbxlx or unmodified .rbxl/.rbxm file as base64.', {
    type: 'object', properties: { projectId: { type: 'string' } },
  }, async (a, ctx) => {
    const exported = await ctx.projects.exportProject(ctx.session, a.projectId ?? loadDocumentId(ctx));
    return { filename: exported.filename, mimeType: exported.mimeType, bytes: exported.buffer.length, sha256: exported.sha256, fileBase64: exported.buffer.toString('base64') };
  }),
  tool('Project', 'project.apply_operation', 'Apply a validated edit operation to the real project document (set_property, create_instance, delete_instance, reparent, set_script_source, set_attribute, set_tags, set_transform, batch).', {
    type: 'object', required: ['operation'], properties: { operation: { type: 'object' } },
  }, async (a, ctx) => {
    const id = ctx.activeProjectId ?? await ctx.cache.get(`active_project:${ctx.session.userId}`);
    if (!id) throw new AppError('VALIDATION_ERROR', 'No active project. Import or set_active first.');
    return ctx.projects.applyOperation(ctx.session, id, a.operation);
  }, { mutating: true, requiresProject: true }),
  tool('Project', 'project.get_revisions', 'List stored project revision history for the active or specified project.', {
    type: 'object', properties: { projectId: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
  }, async (a, ctx) => {
    const id = a.projectId ?? loadDocumentId(ctx);
    const res = await ctx.db.query(
      'SELECT revision, operation_type, operation_payload, created_at FROM project_revisions WHERE project_id=$1 ORDER BY revision DESC LIMIT $2',
      [id, Math.min(200, Number(a.limit ?? 50))],
    );
    return { projectId: id, revisions: res.rows };
  }),
  tool('Project', 'project.delete', 'Delete a locally imported project and its revisions (does not affect Roblox).', {
    type: 'object', required: ['projectId'], properties: { projectId: { type: 'string' } },
  }, async (a, ctx) => {
    const res = await ctx.db.query('DELETE FROM projects WHERE id=$1 AND user_id=$2 RETURNING id', [a.projectId, ctx.session.userId]);
    if (!res.rows.length) throw new AppError('NOT_FOUND', 'Project not found');
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'project.deleted', resourceType: 'project', resourceId: a.projectId });
    return { deleted: a.projectId };
  }, { mutating: true }),
];

async function loadDocumentId(ctx: import('../context.js').McpContext): Promise<string> {
  if (ctx.activeProjectId) return ctx.activeProjectId;
  const cached = await ctx.cache.get(`active_project:${ctx.session.userId}`);
  if (cached) return cached;
  const res = await ctx.db.query<{ id: string }>('SELECT id FROM projects WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 1', [ctx.session.userId]);
  if (!res.rows.length) throw new AppError('VALIDATION_ERROR', 'No imported project exists. Import a real .rbxlx place file first.');
  return res.rows[0].id;
}
