import { AppError } from '../../errors.js';
import { createInstance, deleteInstance, getNode, getPropertyName, nodeSummary, type PlaceDocument } from '../../place/model.js';
import { applyOperation, listScripts } from '../../place/operations.js';
import { readScriptSource, writeScalar, writeScriptSource } from '../../place/properties.js';
import { analyzeLuau, autocompleteLuau, searchLuau } from '../../place/luau.js';
import { loadDocument, saveDocument, tool, type McpToolDefinition } from '../context.js';

function scriptNode(doc: PlaceDocument, referent: string) {
  const node = getNode(doc, referent);
  if (!['Script', 'LocalScript', 'ModuleScript'].includes(nodeSummary(doc, node).className)) {
    throw new AppError('VALIDATION_ERROR', `Instance ${getPropertyName(node)} is ${nodeSummary(doc, node).className}, not a Luau script`);
  }
  return node;
}

export const luauTools: McpToolDefinition[] = [
  tool('Luau', 'luau.list_scripts', 'List every real Script/LocalScript/ModuleScript in the place with full DataModel paths and byte sizes.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return { scripts: listScripts(doc).map(({ source: _source, ...s }) => s) };
  }),
  tool('Luau', 'luau.get_source', 'Read the exact Luau source of a script from the imported .rbxlx file.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = scriptNode(doc, String(a.referent));
    const source = readScriptSource(node);
    return { referent: node.referent, name: getPropertyName(node), className: nodeSummary(doc, node).className, source, bytes: Buffer.byteLength(source, 'utf8') };
  }),
  tool('Luau', 'luau.set_source', 'Write Luau source into a real script and save a new project revision.', {
    type: 'object', required: ['referent', 'source'], properties: { referent: { type: 'string' }, source: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = scriptNode(doc, String(a.referent));
    writeScriptSource(node, a.source);
    const saved = await saveDocument(ctx, projectId, doc, 'luau.set_source', { referent: node.referent, bytes: Buffer.byteLength(a.source, 'utf8') });
    return { referent: node.referent, bytes: Buffer.byteLength(a.source, 'utf8'), revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Luau', 'luau.create_script', 'Create a real Script, LocalScript or ModuleScript under a parent instance.', {
    type: 'object', required: ['className', 'name', 'parentReferent'], properties: {
      className: { type: 'string', enum: ['Script', 'LocalScript', 'ModuleScript'] },
      name: { type: 'string' }, parentReferent: { type: 'string' }, source: { type: 'string', default: '' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const parent = getNode(doc, String(a.parentReferent));
    const node = createInstance(doc, a.className, a.name, parent);
    if (a.source) writeScriptSource(node, a.source);
    const saved = await saveDocument(ctx, projectId, doc, 'luau.create_script', { className: a.className, name: a.name, parentReferent: parent.referent });
    return { referent: node.referent, className: a.className, name: a.name, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Luau', 'luau.delete_script', 'Delete a real script from the place.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = scriptNode(doc, String(a.referent));
    const name = getPropertyName(node);
    deleteInstance(doc, node.referent);
    const saved = await saveDocument(ctx, projectId, doc, 'luau.delete_script', { referent: node.referent });
    return { deleted: node.referent, name, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Luau', 'luau.analyze', 'Run real static Luau checks (lexer, bracket/block balance, syntax diagnostics) on a script or raw source.', {
    type: 'object', properties: { referent: { type: 'string' }, source: { type: 'string' } },
  }, async (a, ctx) => {
    let source = a.source;
    if (source === undefined) {
      if (!a.referent) throw new AppError('VALIDATION_ERROR', 'Provide referent or source');
      const { doc } = await loadDocument(ctx);
      source = readScriptSource(scriptNode(doc, String(a.referent)));
    }
    return { engine: 'TÜRK STÜDİO Luau static analyzer (subset, not full Luau compiler)', ...analyzeLuau(String(source)) };
  }),
  tool('Luau', 'luau.search', 'Search text or regex across all real scripts in the place.', {
    type: 'object', required: ['query'], properties: { query: { type: 'string' }, regex: { type: 'boolean', default: false } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const results = [];
    for (const s of listScripts(doc)) {
      const hits = searchLuau(s.source, String(a.query), Boolean(a.regex));
      if (hits.length) results.push({ referent: s.referent, path: s.path, className: s.className, hits });
    }
    return { query: a.query, totalHits: results.reduce((n, r) => n + r.hits.length, 0), scripts: results };
  }),
  tool('Luau', 'luau.autocomplete', 'Suggest Luau globals, keywords and identifiers already present in the script.', {
    type: 'object', required: ['prefix'], properties: { prefix: { type: 'string' }, referent: { type: 'string' } },
  }, async (a, ctx) => {
    let source = '';
    if (a.referent) {
      const { doc } = await loadDocument(ctx);
      source = readScriptSource(scriptNode(doc, String(a.referent)));
    }
    return { prefix: a.prefix, suggestions: autocompleteLuau(source, String(a.prefix)) };
  }),
  tool('Luau', 'luau.set_disabled', 'Set the Disabled property of a real Script/LocalScript.', {
    type: 'object', required: ['referent', 'disabled'], properties: { referent: { type: 'string' }, disabled: { type: 'boolean' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = scriptNode(doc, String(a.referent));
    writeScalar(node, 'Disabled', Boolean(a.disabled));
    const saved = await saveDocument(ctx, projectId, doc, 'luau.set_disabled', a);
    return { referent: node.referent, disabled: a.disabled, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Luau', 'luau.set_run_context', 'Set Script.RunContext (Legacy, Server, Client, Plugin) in the real .rbxlx document.', {
    type: 'object', required: ['referent', 'runContext'], properties: {
      referent: { type: 'string' }, runContext: { type: 'string', enum: ['Legacy', 'Server', 'Client', 'Plugin'] },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = scriptNode(doc, String(a.referent));
    applyOperation(doc, { type: 'set_property', referent: node.referent, name: 'RunContext', value: a.runContext });
    const saved = await saveDocument(ctx, projectId, doc, 'luau.set_run_context', a);
    return { referent: node.referent, runContext: a.runContext, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
];
