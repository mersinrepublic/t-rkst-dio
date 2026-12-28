import { allHandles, nodeSummary } from '../../place/model.js';
import { analyzeLuau } from '../../place/luau.js';
import { listScripts, publishWarnings } from '../../place/operations.js';
import { loadDocument, tool, type McpToolDefinition } from '../context.js';

export const buildTools: McpToolDefinition[] = [
  tool('Build', 'build.validate_place', 'Validate the real edited place document: XML structure, size limit, Luau static diagnostics and publish warnings.', {}, async (_a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const exported = await ctx.projects.exportProject(ctx.session, projectId);
    const scripts = listScripts(doc).map((s) => ({ path: s.path, diagnostics: analyzeLuau(s.source).diagnostics }));
    const errors = scripts.flatMap((s) => s.diagnostics.filter((d) => d.severity === 'error').map((d) => ({ ...d, script: s.path })));
    return {
      valid: errors.length === 0 && exported.buffer.length <= 20 * 1024 * 1024,
      bytes: exported.buffer.length,
      withinRobloxUploadLimit: exported.buffer.length <= 20 * 1024 * 1024,
      instanceCount: doc.index.size,
      scriptCount: scripts.length,
      luauErrors: errors,
      publishWarnings: publishWarnings(doc),
    };
  }),
  tool('Build', 'build.get_manifest', 'Generate a real manifest of the active place: services, class counts, scripts and asset ID references.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const byClass: Record<string, number> = {};
    for (const n of allHandles(doc)) {
      const c = nodeSummary(doc, n).className;
      byClass[c] = (byClass[c] ?? 0) + 1;
    }
    return {
      instanceCount: doc.index.size,
      services: [...doc.index.values()].filter((n) => !n.parent).map((n) => nodeSummary(doc, n)),
      classCounts: byClass,
      scripts: listScripts(doc).map(({ source: _s, ...s }) => s),
    };
  }),
  tool('Build', 'build.export_rbxlx', 'Serialize the active project to a real .rbxlx XML buffer (base64).', {}, async (_a, ctx) => {
    const { projectId } = await loadDocument(ctx);
    const exported = await ctx.projects.exportProject(ctx.session, projectId);
    return { filename: exported.filename, bytes: exported.buffer.length, sha256: exported.sha256, fileBase64: exported.buffer.toString('base64') };
  }),
  tool('Build', 'build.import_rbxlx', 'Replace the active project document with a user-supplied .rbxl/.rbxlx/.rbxm/.rbxmx file (base64) for the same Universe/Place.', {
    type: 'object', required: ['fileBase64'], properties: { fileBase64: { type: 'string' }, filename: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, row } = await loadDocument(ctx);
    return ctx.projects.importProject(ctx.session, row.universe_id, row.place_id, Buffer.from(a.fileBase64, 'base64'), a.filename);
  }, { mutating: true, requiresProject: true }),
  tool('Build', 'build.batch_operations', 'Apply up to 100 validated real edit operations to the active place in one revision.', {
    type: 'object', required: ['operations'], properties: { operations: { type: 'array', minItems: 1, maxItems: 100 } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const { applyOperation } = await import('../../place/operations.js');
    const { saveDocument } = await import('../context.js');
    const result = applyOperation(doc, { type: 'batch', operations: a.operations });
    const saved = await saveDocument(ctx, projectId, doc, 'build.batch_operations', { count: a.operations.length });
    return { ...result, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Build', 'build.check_asset_limit', 'Check the real serialized place size against the official 20 MB Roblox Assets API upload limit.', {}, async (_a, ctx) => {
    const { projectId } = await loadDocument(ctx);
    const exported = await ctx.projects.exportProject(ctx.session, projectId);
    const limit = 20 * 1024 * 1024;
    return { bytes: exported.buffer.length, limitBytes: limit, remainingBytes: limit - exported.buffer.length, ok: exported.buffer.length <= limit };
  }),
  tool('Build', 'build.check_place_safety', 'Check official Content Safety status for the active project place.', {}, async (_a, ctx) => {
    const { row } = await loadDocument(ctx);
    return (await ctx.projects.cloud(ctx.session).call('getPlaceSafetyStatus', { assetId: row.place_id })).data;
  }),
];
