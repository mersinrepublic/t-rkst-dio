import { createHash } from 'node:crypto';
import { AppError } from '../../errors.js';
import { parseBinaryPlace, RBXL_MAGIC } from '../../place/binaryParser.js';
import { parsePlaceDocument } from '../../place/model.js';
import { serializeXml } from '../../place/xml.js';
import { loadDocument, tool, type McpToolDefinition } from '../context.js';

export const backupTools: McpToolDefinition[] = [
  tool('Backup', 'backup.create_snapshot', 'Store a full real snapshot of the current edited place file with a label.', {
    type: 'object', required: ['label'], properties: { label: { type: 'string', minLength: 1, maxLength: 100 } },
  }, async (a, ctx) => {
    const { projectId } = await loadDocument(ctx);
    const exported = await ctx.projects.exportProject(ctx.session, projectId);
    const rev = await ctx.db.query<{ current_revision: number }>('SELECT current_revision FROM projects WHERE id=$1', [projectId]);
    const res = await ctx.db.query<{ id: string; created_at: Date }>(
      `INSERT INTO project_snapshots (project_id, user_id, label, revision, file_sha256, content)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at`,
      [projectId, ctx.session.userId, a.label, rev.rows[0].current_revision, exported.sha256, exported.buffer],
    );
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'backup.create_snapshot', resourceType: 'project', resourceId: projectId, details: { label: a.label } });
    return { snapshotId: res.rows[0].id, label: a.label, bytes: exported.buffer.length, sha256: exported.sha256, createdAt: res.rows[0].created_at };
  }, { mutating: true, requiresProject: true }),
  tool('Backup', 'backup.list_snapshots', 'List real snapshots of the active (or specified) project.', {
    type: 'object', properties: { projectId: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 } },
  }, async (a, ctx) => {
    const id = a.projectId ?? (await loadDocument(ctx)).projectId;
    const res = await ctx.db.query(
      'SELECT id, label, revision, file_sha256, octet_length(content) AS bytes, created_at FROM project_snapshots WHERE project_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT $3',
      [id, ctx.session.userId, Math.min(100, Number(a.limit ?? 50))],
    );
    return { projectId: id, snapshots: res.rows };
  }),
  tool('Backup', 'backup.export_snapshot', 'Download a stored real snapshot as base64.', {
    type: 'object', required: ['snapshotId'], properties: { snapshotId: { type: 'string' } },
  }, async (a, ctx) => {
    const res = await ctx.db.query<{ label: string; content: Buffer; file_sha256: string }>(
      'SELECT label, content, file_sha256 FROM project_snapshots WHERE id=$1 AND user_id=$2', [a.snapshotId, ctx.session.userId],
    );
    if (!res.rows.length) throw new AppError('NOT_FOUND', 'Snapshot not found');
    const row = res.rows[0];
    return { label: row.label, sha256: row.file_sha256, bytes: row.content.length, fileBase64: row.content.toString('base64') };
  }),
  tool('Backup', 'backup.restore_snapshot', 'Restore a real snapshot into the active project (requires confirm=true).', {
    type: 'object', required: ['snapshotId', 'confirm'], properties: { snapshotId: { type: 'string' }, confirm: { type: 'boolean' } },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'Restoring a snapshot requires { "confirm": true }');
    const { projectId } = await loadDocument(ctx);
    const snap = await ctx.db.query<{ content: Buffer; label: string }>(
      'SELECT content, label FROM project_snapshots WHERE id=$1 AND user_id=$2 AND project_id=$3',
      [a.snapshotId, ctx.session.userId, projectId],
    );
    if (!snap.rows.length) throw new AppError('NOT_FOUND', 'Snapshot not found for this project');
    const buf = snap.rows[0].content;
    const xmlBuffer = buf.subarray(0, RBXL_MAGIC.length).equals(RBXL_MAGIC)
      ? Buffer.from(serializeXml(parseBinaryPlace(buf).xml), 'utf8')
      : buf;
    const doc = parsePlaceDocument(xmlBuffer);
    const stored = { format: 'rbxlx' as const, xml: doc.xml, nextReferent: doc.nextReferent, warnings: doc.warnings };
    await ctx.db.query(
      'UPDATE projects SET document=$1, current_revision=current_revision+1, dirty=true, updated_at=now() WHERE id=$2',
      [JSON.stringify(stored), projectId],
    );
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'backup.restore_snapshot', resourceType: 'project', resourceId: projectId, details: { snapshotId: a.snapshotId, label: snap.rows[0].label } });
    return { restored: true, snapshotId: a.snapshotId, sha256: createHash('sha256').update(buf).digest('hex') };
  }, { mutating: true, requiresProject: true }),
  tool('Backup', 'backup.delete_snapshot', 'Delete one stored snapshot.', {
    type: 'object', required: ['snapshotId'], properties: { snapshotId: { type: 'string' } },
  }, async (a, ctx) => {
    const res = await ctx.db.query('DELETE FROM project_snapshots WHERE id=$1 AND user_id=$2 RETURNING id', [a.snapshotId, ctx.session.userId]);
    if (!res.rows.length) throw new AppError('NOT_FOUND', 'Snapshot not found');
    return { deleted: a.snapshotId };
  }, { mutating: true }),
  tool('Backup', 'backup.list_roblox_versions', 'List real Roblox place versions for disaster recovery.', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' } },
  }, async (a, ctx) => {
    const res = await ctx.projects.cloud(ctx.session).call<{ assetVersions?: unknown[]; nextPageToken?: string }>('listAssetVersions', { assetId: a.placeId }, { query: { maxPageSize: 100 } });
    return { placeId: a.placeId, versions: res.data.assetVersions ?? [], nextPageToken: res.data.nextPageToken ?? null };
  }),
  tool('Backup', 'backup.rollback_roblox_version', 'Roll back a real Roblox place version using official :rollback (requires confirm=true).', {
    type: 'object', required: ['placeId', 'versionNumber', 'confirm'], properties: {
      placeId: { type: 'string' }, versionNumber: { type: 'string' }, confirm: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'Rollback requires { "confirm": true }');
    const { data } = await ctx.projects.cloud(ctx.session).call('rollbackAssetVersion', { assetId: a.placeId }, { body: { versionNumber: Number(a.versionNumber) } });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'backup.rollback_roblox_version', resourceType: 'place', resourceId: a.placeId, details: { versionNumber: a.versionNumber } });
    return data ?? { rolledBack: true, placeId: a.placeId, versionNumber: a.versionNumber };
  }, { mutating: true }),
];
