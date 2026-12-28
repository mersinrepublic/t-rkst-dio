import { getNode, nodeSummary } from '../../place/model.js';
import { applyEditorProperty, readEditorProperties, writeVector3 } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, type McpToolDefinition } from '../context.js';

const PHYSICS_PROPS = ['Anchored', 'CanCollide', 'CanTouch', 'CanQuery', 'Locked', 'Massless', 'CastShadow', 'CollisionGroup', 'CustomPhysicalProperties', 'Density', 'Friction', 'Elasticity', 'FrictionWeight', 'ElasticityWeight'];

export const physicsTools: McpToolDefinition[] = [
  tool('Physics', 'physics.get_settings', 'Read all physics-related properties of a real BasePart.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    return { referent: node.referent, className: nodeSummary(doc, node).className, properties: readEditorProperties(node).filter((p) => PHYSICS_PROPS.includes(p.name)) };
  }),
  tool('Physics', 'physics.set_anchored', 'Set Anchored on a real BasePart.', {
    type: 'object', required: ['referent', 'anchored'], properties: { referent: { type: 'string' }, anchored: { type: 'boolean' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(getNode(doc, String(a.referent)), 'Anchored', a.anchored);
    const saved = await saveDocument(ctx, projectId, doc, 'physics.set_anchored', a);
    return { referent: a.referent, anchored: a.anchored, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Physics', 'physics.set_collision', 'Set CanCollide, CanTouch and/or CanQuery on a real BasePart.', {
    type: 'object', required: ['referent'], properties: {
      referent: { type: 'string' }, canCollide: { type: 'boolean' }, canTouch: { type: 'boolean' }, canQuery: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    const updated: string[] = [];
    if (a.canCollide !== undefined) { applyEditorProperty(node, 'CanCollide', a.canCollide); updated.push('CanCollide'); }
    if (a.canTouch !== undefined) { applyEditorProperty(node, 'CanTouch', a.canTouch); updated.push('CanTouch'); }
    if (a.canQuery !== undefined) { applyEditorProperty(node, 'CanQuery', a.canQuery); updated.push('CanQuery'); }
    if (!updated.length) throw new Error('Provide canCollide, canTouch or canQuery');
    const saved = await saveDocument(ctx, projectId, doc, 'physics.set_collision', a);
    return { referent: node.referent, updated, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Physics', 'physics.set_collision_group', 'Set CollisionGroup on a real BasePart (string property).', {
    type: 'object', required: ['referent', 'group'], properties: { referent: { type: 'string' }, group: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(getNode(doc, String(a.referent)), 'CollisionGroup', a.group);
    const saved = await saveDocument(ctx, projectId, doc, 'physics.set_collision_group', a);
    return { referent: a.referent, group: a.group, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Physics', 'physics.set_locked', 'Set the Locked property of a real BasePart.', {
    type: 'object', required: ['referent', 'locked'], properties: { referent: { type: 'string' }, locked: { type: 'boolean' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(getNode(doc, String(a.referent)), 'Locked', a.locked);
    const saved = await saveDocument(ctx, projectId, doc, 'physics.set_locked', a);
    return { referent: a.referent, locked: a.locked, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Physics', 'physics.set_massless', 'Set the Massless property of a real BasePart.', {
    type: 'object', required: ['referent', 'massless'], properties: { referent: { type: 'string' }, massless: { type: 'boolean' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    applyEditorProperty(getNode(doc, String(a.referent)), 'Massless', a.massless);
    const saved = await saveDocument(ctx, projectId, doc, 'physics.set_massless', a);
    return { referent: a.referent, massless: a.massless, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Physics', 'physics.set_custom_physical_properties', 'Write CustomPhysicalProperties vector (density, friction, elasticity, weights) if present.', {
    type: 'object', required: ['referent', 'values'], properties: {
      referent: { type: 'string' }, values: { type: 'object', required: ['x', 'y', 'z'] },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    writeVector3(getNode(doc, String(a.referent)), 'CustomPhysicalProperties', a.values);
    const saved = await saveDocument(ctx, projectId, doc, 'physics.set_custom_physical_properties', a);
    return { referent: a.referent, values: a.values, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
];
