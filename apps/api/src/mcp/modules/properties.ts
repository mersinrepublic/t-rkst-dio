import { getNode, getPropertyName } from '../../place/model.js';
import { applyOperation } from '../../place/operations.js';
import { applyEditorProperty, readAttributesProp, writeAttributesProp, readEditorProperties, type Vec3 } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, type McpToolDefinition } from '../context.js';

export const propertiesTools: McpToolDefinition[] = [
  tool('Properties', 'properties.list', 'List all real properties of an instance grouped by category, with XML types and editability flags.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' }, category: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    const all = readEditorProperties(node);
    return {
      referent: node.referent,
      name: getPropertyName(node),
      properties: a.category ? all.filter((p) => p.category === String(a.category)) : all,
    };
  }),
  tool('Properties', 'properties.get', 'Read one specific property value of an instance.', {
    type: 'object', required: ['referent', 'name'], properties: { referent: { type: 'string' }, name: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const prop = readEditorProperties(getNode(doc, String(a.referent))).find((p) => p.name === a.name);
    if (!prop) return { found: false, name: a.name };
    return { found: true, ...prop };
  }),
  tool('Properties', 'properties.set', 'Set any supported property (Position/Size/Color/Material/Anchored/CanCollide/Attributes/ etc.) on a real instance.', {
    type: 'object', required: ['referent', 'name', 'value'], properties: { referent: { type: 'string' }, name: { type: 'string' }, value: {} },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const res = applyOperation(doc, { type: 'set_property', referent: a.referent, name: a.name, value: a.value });
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set', a);
    return { ...res, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.bulk_set', 'Apply multiple property edits atomically to one instance.', {
    type: 'object', required: ['referent', 'properties'], properties: { referent: { type: 'string' }, properties: { type: 'object' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    for (const [name, value] of Object.entries(a.properties as Record<string, unknown>)) applyEditorProperty(node, name, value);
    const saved = await saveDocument(ctx, projectId, doc, 'properties.bulk_set', a);
    return { referent: node.referent, updated: Object.keys(a.properties), revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.set_position', 'Set the CFrame position of a real BasePart.', {
    type: 'object', required: ['referent', 'x', 'y', 'z'], properties: {
      referent: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyOperation(doc, { type: 'set_transform', referent: a.referent, position: { x: a.x, y: a.y, z: a.z } });
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set_position', a);
    return { referent: a.referent, position: { x: a.x, y: a.y, z: a.z }, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.set_size', 'Set the size of a real BasePart.', {
    type: 'object', required: ['referent', 'x', 'y', 'z'], properties: {
      referent: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyOperation(doc, { type: 'set_transform', referent: a.referent, size: { x: a.x, y: a.y, z: a.z } });
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set_size', a);
    return { referent: a.referent, size: { x: a.x, y: a.y, z: a.z }, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.set_rotation', 'Set rotation in Euler degrees (XYZ) of a real BasePart CFrame.', {
    type: 'object', required: ['referent', 'x', 'y', 'z'], properties: {
      referent: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyOperation(doc, { type: 'set_transform', referent: a.referent, rotationEulerDeg: { x: a.x, y: a.y, z: a.z } });
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set_rotation', a);
    return { referent: a.referent, rotationEulerDeg: { x: a.x, y: a.y, z: a.z }, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.set_color', 'Set Color (Color3uint8 or Color3) on a real instance using #RRGGBB.', {
    type: 'object', required: ['referent', 'hex'], properties: { referent: { type: 'string' }, hex: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, propertyName: { type: 'string', default: 'Color' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(getNode(doc, String(a.referent)), a.propertyName ?? 'Color', a.hex);
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set_color', a);
    return { referent: a.referent, property: a.propertyName ?? 'Color', hex: a.hex, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.set_material', 'Set Enum.Material token on a real BasePart or Terrain instance.', {
    type: 'object', required: ['referent', 'material'], properties: { referent: { type: 'string' }, material: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(getNode(doc, String(a.referent)), 'Material', a.material);
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set_material', a);
    return { referent: a.referent, material: a.material, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.set_attributes', 'Decode and update typed AttributesSerialize on a real instance.', {
    type: 'object', required: ['referent', 'attributes'], properties: {
      referent: { type: 'string' }, attributes: { type: 'object' },
      mode: { type: 'string', enum: ['merge', 'replace'], default: 'merge' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    const current = readAttributesProp(node);
    const incoming = a.attributes as Record<string, any>;
    const next: Record<string, any> = a.mode === 'replace' ? {} : { ...current.attributes };
    for (const [key, entry] of Object.entries(incoming)) {
      if (entry && typeof entry === 'object' && 'type' in entry) next[key] = entry;
      else if (typeof entry === 'string') next[key] = { type: 'string', value: entry };
      else if (typeof entry === 'boolean') next[key] = { type: 'bool', value: entry };
      else if (typeof entry === 'number') next[key] = Number.isInteger(entry) ? { type: 'int32', value: entry } : { type: 'float64', value: entry };
    }
    writeAttributesProp(node, next);
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set_attributes', a);
    return { referent: node.referent, mode: a.mode ?? 'merge', attributes: Object.keys(next), revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.set_tags', 'Set CollectionService Tags on a real instance (encodes real Roblox tag buffer).', {
    type: 'object', required: ['referent', 'tags'], properties: { referent: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const res = applyOperation(doc, { type: 'set_tags', referent: a.referent, tags: a.tags });
    const saved = await saveDocument(ctx, projectId, doc, 'properties.set_tags', a);
    return { ...res, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Properties', 'properties.delete_attribute', 'Delete one attribute key from AttributesSerialize.', {
    type: 'object', required: ['referent', 'key'], properties: { referent: { type: 'string' }, key: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const res = applyOperation(doc, { type: 'delete_attribute', referent: a.referent, key: a.key });
    const saved = await saveDocument(ctx, projectId, doc, 'properties.delete_attribute', a);
    return { ...res, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
];
