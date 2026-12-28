import { AppError } from '../../errors.js';
import { getNode, nodeSummary, type PlaceDocument } from '../../place/model.js';
import { applyEditorProperty, readEditorProperties, readScalar } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, unsupported, type McpToolDefinition } from '../context.js';

function terrainNode(doc: PlaceDocument) {
  const node = [...doc.index.values()].find((n) => nodeSummary(doc, n).className === 'Terrain');
  if (!node) throw new AppError('NOT_FOUND', 'This place has no Terrain instance in Workspace');
  return node;
}

export const terrainTools: McpToolDefinition[] = [
  tool('Terrain', 'terrain.get_summary', 'Read the real Terrain instance properties (WaterColor, Decal, MaxExtents, WaterReflectance, etc.) from the imported .rbxlx.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = terrainNode(doc);
    return { referent: node.referent, name: nodeSummary(doc, node).name, properties: readEditorProperties(node) };
  }),
  tool('Terrain', 'terrain.set_water_color', 'Set real Terrain.WaterColor (#RRGGBB).', {
    type: 'object', required: ['hex'], properties: { hex: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(terrainNode(doc), 'WaterColor', a.hex);
    const saved = await saveDocument(ctx, projectId, doc, 'terrain.set_water_color', a);
    return { property: 'WaterColor', hex: a.hex, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Terrain', 'terrain.set_decal', 'Set real Terrain.Decal material token (e.g. Grass, Sand, Snow, Concrete).', {
    type: 'object', required: ['material'], properties: { material: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(terrainNode(doc), 'Decal', a.material);
    const saved = await saveDocument(ctx, projectId, doc, 'terrain.set_decal', a);
    return { property: 'Decal', material: a.material, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Terrain', 'terrain.get_property', 'Read one raw Terrain property by name.', {
    type: 'object', required: ['name'], properties: { name: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return { name: a.name, value: readScalar(terrainNode(doc), String(a.name)) ?? null };
  }),
  tool('Terrain', 'terrain.set_property', 'Set a supported Terrain property.', {
    type: 'object', required: ['name', 'value'], properties: { name: { type: 'string' }, value: {} },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(terrainNode(doc), String(a.name), a.value);
    const saved = await saveDocument(ctx, projectId, doc, 'terrain.set_property', a);
    return { name: a.name, value: a.value, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Terrain', 'terrain.import_heightmap', 'Terrain voxel/heightmap authoring requires Roblox Terrain tools or Studio plugins; TÜRK STÜDİO will not fabricate voxel data.', {}, async () =>
    unsupported('terrain.import_heightmap', 'Roblox does not expose a public third-party API for writing Terrain voxel grids, and TÜRK STÜDİO does not decode the proprietary voxel blob. Export/edit terrain in Roblox Studio, then re-import the .rbxlx file.')),
  tool('Terrain', 'terrain.paint_region', 'Terrain voxel painting is not supported by third-party Open Cloud APIs.', {
    type: 'object', properties: { position: { type: 'object' }, size: { type: 'object' }, material: { type: 'string' } },
  }, async () => unsupported('terrain.paint_region', 'No official Open Cloud endpoint exists to paint terrain voxels; editing the voxel blob would corrupt the place. Use Roblox Studio Terrain Tools.')),
  tool('Terrain', 'terrain.get_voxel_data', 'Raw terrain voxel data cannot be decoded by this public implementation.', {}, async () =>
    unsupported('terrain.get_voxel_data', 'Roblox Terrain voxel storage is a closed binary format. Only Terrain instance properties are readable from .rbxlx.')),
];
