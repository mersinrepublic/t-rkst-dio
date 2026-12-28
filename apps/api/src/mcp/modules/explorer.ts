import { AppError } from '../../errors.js';
import { childHandles, createInstance, deleteInstance, findService, getClassName, getNode, getPropertyName, nodeSummary, reparentInstance, rootHandles, SERVICE_CLASSES, type NodeHandle } from '../../place/model.js';
import { applyOperation } from '../../place/operations.js';
import { MATERIAL_BY_TOKEN, readCFrame, readColorHex, readScalar, readVector3 } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, type McpToolDefinition } from '../context.js';

/** Roblox BasePart subclasses that can be drawn in the 3D viewport. */
export const BASE_PART_CLASSES = [
  'Part', 'MeshPart', 'WedgePart', 'CornerWedgePart', 'TrussPart', 'Seat', 'VehicleSeat',
  'SpawnLocation', 'UnionOperation', 'NegateOperation', 'IntersectOperation', 'PartOperation',
] as const;

const PART_SHAPES: Record<number, string> = { 0: 'Ball', 1: 'Block', 2: 'Cylinder', 3: 'Wedge', 4: 'CornerWedge' };

export interface ViewportPart {
  referent: string;
  name: string;
  className: string;
  path: string;
  position: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
  rotationMatrix: number[];
  color: string;
  transparency: number;
  reflectance: number;
  material: string;
  shape: string;
  anchored: boolean;
}

/**
 * Collect every real BasePart inside Workspace (including parts nested in Models/Folders)
 * with its real transform, size, colour, material and shape — used by the mobile 3D preview.
 */
export function collectViewportParts(doc: import('../../place/model.js').PlaceDocument, limit = 2000): { parts: ViewportPart[]; total: number; truncated: boolean } {
  const workspace = findService(doc, 'Workspace');
  if (!workspace) return { parts: [], total: 0, truncated: false };
  const parts: ViewportPart[] = [];
  let total = 0;
  const walk = (node: NodeHandle) => {
    for (const child of childHandles(doc, node)) {
      const cls = getClassName(child);
      if ((BASE_PART_CLASSES as readonly string[]).includes(cls)) {
        total += 1;
        if (parts.length >= limit) continue;
        const cf = readCFrame(child, 'CFrame');
        const position = cf?.position ?? readVector3(child, 'Position') ?? { x: 0, y: 0, z: 0 };
        const size = readVector3(child, 'size') ?? readVector3(child, 'Size') ?? { x: 4, y: 1, z: 2 };
        const shapeToken = Number(readScalar(child, 'shape') ?? 1);
        const materialToken = Number(readScalar(child, 'Material') ?? 256);
        const color = readColorHex(child, 'Color') ?? readColorHex(child, 'Color3uint8') ?? readColorHex(child, 'Color3') ?? '#a3a2a5';
        parts.push({
          referent: child.referent,
          name: getPropertyName(child),
          className: cls,
          path: `Workspace/${getPropertyName(child)}`,
          position,
          size,
          rotationMatrix: cf?.rotationMatrix ?? [1, 0, 0, 0, 1, 0, 0, 0, 1],
          color,
          transparency: Math.max(0, Math.min(1, Number(readScalar(child, 'Transparency') ?? 0))),
          reflectance: Math.max(0, Math.min(1, Number(readScalar(child, 'Reflectance') ?? 0))),
          material: MATERIAL_BY_TOKEN[materialToken] ?? 'Plastic',
          shape: cls === 'Part' ? PART_SHAPES[shapeToken] ?? 'Block' : cls === 'WedgePart' ? 'Wedge' : cls === 'CornerWedgePart' ? 'CornerWedge' : 'Block',
          anchored: readScalar(child, 'Anchored') === true,
        });
      }
      walk(child);
    }
  };
  walk(workspace);
  return { parts, total, truncated: total > parts.length };
}

export const explorerTools: McpToolDefinition[] = [
  tool('Explorer', 'explorer.get_tree', 'Read the complete real instance hierarchy of the imported .rbxlx place.', {
    type: 'object', properties: { rootReferent: { type: 'string' }, maxDepth: { type: 'integer', minimum: 0, maximum: 50, default: 12 } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const maxDepth = Number(a.maxDepth ?? 12);
    const build = (node: import('../../place/model.js').NodeHandle, depth: number): any => {
      const summary = nodeSummary(doc, node);
      return {
        ...summary,
        children: depth >= maxDepth ? [] : childHandles(doc, node).map((c) => build(c, depth + 1)),
      };
    };
    const roots = a.rootReferent ? [getNode(doc, String(a.rootReferent))] : rootHandles(doc);
    return { roots: roots.map((r) => build(r, 0)), totalInstances: doc.index.size };
  }),
  tool('Explorer', 'explorer.get_instance', 'Get one instance summary, its parent and direct children.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    return {
      ...nodeSummary(doc, node),
      children: childHandles(doc, node).map((c) => nodeSummary(doc, c)),
    };
  }),
  tool('Explorer', 'explorer.list_services', 'List the 13 core Roblox DataModel services in the real place.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return {
      services: rootHandles(doc).map((n) => nodeSummary(doc, n)),
      expectedServices: [...SERVICE_CLASSES],
    };
  }),
  tool('Explorer', 'explorer.find_instances', 'Search real instances by name substring and/or exact class name.', {
    type: 'object', properties: {
      nameContains: { type: 'string' }, className: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 },
    },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const matches = [...doc.index.values()].filter((n) => {
      const s = nodeSummary(doc, n);
      if (a.className && s.className !== a.className) return false;
      if (a.nameContains && !s.name.toLowerCase().includes(String(a.nameContains).toLowerCase())) return false;
      return true;
    }).slice(0, Number(a.limit ?? 100)).map((n) => nodeSummary(doc, n));
    return { count: matches.length, instances: matches };
  }),
  tool('Explorer', 'explorer.create_instance', 'Create a real instance in the .rbxlx document under a real parent.', {
    type: 'object', required: ['className', 'name', 'parentReferent'], properties: {
      className: { type: 'string' }, name: { type: 'string' }, parentReferent: { type: 'string' },
      properties: { type: 'object' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const res = applyOperation(doc, { type: 'create_instance', className: a.className, name: a.name, parentReferent: a.parentReferent, properties: a.properties });
    const saved = await saveDocument(ctx, projectId, doc, 'explorer.create_instance', a);
    return { ...res, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Explorer', 'explorer.delete_instance', 'Delete a real instance and its subtree from the .rbxlx document.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const name = getPropertyName(getNode(doc, String(a.referent)));
    deleteInstance(doc, String(a.referent));
    const saved = await saveDocument(ctx, projectId, doc, 'explorer.delete_instance', a);
    return { deleted: a.referent, name, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Explorer', 'explorer.reparent_instance', 'Move a real instance to a different parent in the .rbxlx document.', {
    type: 'object', required: ['referent', 'parentReferent'], properties: { referent: { type: 'string' }, parentReferent: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    reparentInstance(doc, String(a.referent), String(a.parentReferent));
    const saved = await saveDocument(ctx, projectId, doc, 'explorer.reparent_instance', a);
    return { moved: a.referent, parent: a.parentReferent, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Explorer', 'explorer.rename_instance', 'Rename a real instance (updates the XML Name property).', {
    type: 'object', required: ['referent', 'name'], properties: { referent: { type: 'string' }, name: { type: 'string', minLength: 1, maxLength: 120 } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    const oldName = getPropertyName(node);
    const res = applyOperation(doc, { type: 'set_property', referent: node.referent, name: 'Name', value: a.name });
    const saved = await saveDocument(ctx, projectId, doc, 'explorer.rename_instance', a);
    return { ...res, oldName, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Explorer', 'explorer.count_by_class', 'Count real instances grouped by ClassName.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const counts: Record<string, number> = {};
    for (const n of doc.index.values()) {
      const c = nodeSummary(doc, n).className;
      counts[c] = (counts[c] ?? 0) + 1;
    }
    return { total: doc.index.size, byClass: Object.entries(counts).sort((a, b) => b[1] - a[1]) };
  }),
  tool('Explorer', 'explorer.get_path', 'Resolve the full DataModel path of an instance by referent.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    const parts: string[] = [];
    let cur: import('../../place/model.js').NodeHandle | null = node;
    while (cur) { parts.unshift(getPropertyName(cur)); cur = cur.parent; }
    return { referent: node.referent, path: parts.join('/'), className: nodeSummary(doc, node).className };
  }),
  tool('Explorer', 'explorer.get_viewport', 'Read real BasePart geometry (position, size, rotation matrix, colour, material, shape) from Workspace for the 3D studio preview.', {
    type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 5000, default: 1500 } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const result = collectViewportParts(doc, Number(a.limit ?? 1500));
    return { ...result, count: result.parts.length, supportedClasses: [...BASE_PART_CLASSES] };
  }),
];
