import { AppError } from '../../errors.js';
import { getNode, nodeSummary } from '../../place/model.js';
import { applyEditorProperty, readEditorProperties, readScalar, writeScalar } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, type McpToolDefinition } from '../context.js';

function lighting(doc: import('../../place/model.js').PlaceDocument) {
  const node = [...doc.index.values()].find((n) => nodeSummary(doc, n).className === 'Lighting');
  if (!node) throw new AppError('NOT_FOUND', 'This place has no Lighting service');
  return node;
}

export const lightingTools: McpToolDefinition[] = [
  tool('Lighting', 'lighting.get_settings', 'Read every real Lighting service property (ClockTime, Brightness, Technology, Ambient, Fog, Shadows).', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = lighting(doc);
    return { referent: node.referent, properties: readEditorProperties(node) };
  }),
  tool('Lighting', 'lighting.set_clock_time', 'Set Lighting.ClockTime (0-24).', {
    type: 'object', required: ['clockTime'], properties: { clockTime: { type: 'number', minimum: 0, maximum: 24 } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    writeScalar(lighting(doc), 'ClockTime', a.clockTime);
    const saved = await saveDocument(ctx, projectId, doc, 'lighting.set_clock_time', a);
    return { clockTime: a.clockTime, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Lighting', 'lighting.set_brightness', 'Set Lighting.Brightness.', {
    type: 'object', required: ['brightness'], properties: { brightness: { type: 'number', minimum: 0, maximum: 10 } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    writeScalar(lighting(doc), 'Brightness', a.brightness);
    const saved = await saveDocument(ctx, projectId, doc, 'lighting.set_brightness', a);
    return { brightness: a.brightness, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Lighting', 'lighting.set_ambient', 'Set Lighting.Ambient or OutdoorAmbient (#RRGGBB).', {
    type: 'object', required: ['hex'], properties: { hex: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, target: { type: 'string', enum: ['Ambient', 'OutdoorAmbient'], default: 'Ambient' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(lighting(doc), a.target ?? 'Ambient', a.hex);
    const saved = await saveDocument(ctx, projectId, doc, 'lighting.set_ambient', a);
    return { target: a.target ?? 'Ambient', hex: a.hex, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Lighting', 'lighting.set_technology', 'Set Enum.Technology token (Legacy, Voxel, Compatibility, ShadowMap, Future, Unified).', {
    type: 'object', required: ['technology'], properties: { technology: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(lighting(doc), 'Technology', a.technology);
    const saved = await saveDocument(ctx, projectId, doc, 'lighting.set_technology', a);
    return { technology: a.technology, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Lighting', 'lighting.set_fog', 'Set FogEnd, FogStart and/or FogColor on the real Lighting service.', {
    type: 'object', required: [], properties: {
      fogStart: { type: 'number' }, fogEnd: { type: 'number' }, fogColor: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = lighting(doc);
    if (a.fogStart !== undefined) writeScalar(node, 'FogStart', a.fogStart);
    if (a.fogEnd !== undefined) writeScalar(node, 'FogEnd', a.fogEnd);
    if (a.fogColor !== undefined) applyEditorProperty(node, 'FogColor', a.fogColor);
    const saved = await saveDocument(ctx, projectId, doc, 'lighting.set_fog', a);
    return { ...a, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Lighting', 'lighting.set_global_shadows', 'Set Lighting.GlobalShadows.', {
    type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    writeScalar(lighting(doc), 'GlobalShadows', a.enabled);
    const saved = await saveDocument(ctx, projectId, doc, 'lighting.set_global_shadows', a);
    return { enabled: a.enabled, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Lighting', 'lighting.set_exposure_compensation', 'Set Lighting.ExposureCompensation.', {
    type: 'object', required: ['value'], properties: { value: { type: 'number' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    writeScalar(lighting(doc), 'ExposureCompensation', a.value);
    const saved = await saveDocument(ctx, projectId, doc, 'lighting.set_exposure_compensation', a);
    return { value: a.value, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Lighting', 'lighting.get_property', 'Read a raw Lighting property.', {
    type: 'object', required: ['name'], properties: { name: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return { name: a.name, value: readScalar(lighting(doc), String(a.name)) ?? null };
  }),
];
