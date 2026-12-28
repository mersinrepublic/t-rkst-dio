import { AppError } from '../../errors.js';
import { createInstance, deleteInstance, getNode, getPropertyName, nodeSummary } from '../../place/model.js';
import { applyEditorProperty, readEditorProperties, readScalar } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, unsupported, type McpToolDefinition } from '../context.js';

const ANIM_CLASSES = ['Animation', 'AnimationController', 'Animator', 'KeyframeSequence', 'Keyframe', 'Pose', 'Bone'];

export const animationTools: McpToolDefinition[] = [
  tool('Animation', 'animation.list_instances', 'List real Animation/Animator/KeyframeSequence instances in the imported place.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return {
      instances: [...doc.index.values()]
        .filter((n) => ANIM_CLASSES.includes(nodeSummary(doc, n).className))
        .map((n) => ({ ...nodeSummary(doc, n), properties: readEditorProperties(n) })),
    };
  }),
  tool('Animation', 'animation.get_animation_id', 'Read AnimationId from a real Animation instance or AnimationId string property.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    const value = readScalar(node, 'AnimationId') ?? null;
    return { referent: node.referent, name: getPropertyName(node), className: nodeSummary(doc, node).className, animationId: value };
  }),
  tool('Animation', 'animation.set_animation_id', 'Set AnimationId on a real Animation instance to a verified Roblox asset ID.', {
    type: 'object', required: ['referent', 'assetId'], properties: { referent: { type: 'string' }, assetId: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const { data } = await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId });
    const node = getNode(doc, String(a.referent));
    applyEditorProperty(node, 'AnimationId', `rbxassetid://${a.assetId}`);
    const saved = await saveDocument(ctx, projectId, doc, 'animation.set_animation_id', a);
    return { referent: node.referent, animationId: `rbxassetid://${a.assetId}`, verifiedAsset: data, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Animation', 'animation.get_asset_metadata', 'Verify an animation asset and read its official metadata (asset:read).', {
    type: 'object', required: ['assetId'], properties: { assetId: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId });
    return { assetId: a.assetId, metadata: data };
  }),
  tool('Animation', 'animation.create_keyframe_sequence', 'Create a real KeyframeSequence instance in Workspace or another parent.', {
    type: 'object', required: ['name', 'parentReferent'], properties: { name: { type: 'string' }, parentReferent: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const parent = getNode(doc, String(a.parentReferent));
    const node = createInstance(doc, 'KeyframeSequence', a.name, parent);
    const saved = await saveDocument(ctx, projectId, doc, 'animation.create_keyframe_sequence', a);
    return { referent: node.referent, className: 'KeyframeSequence', name: a.name, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Animation', 'animation.delete_instance', 'Delete a real animation-related instance from the place.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    if (!ANIM_CLASSES.includes(nodeSummary(doc, node).className)) throw new AppError('VALIDATION_ERROR', 'Instance is not an animation instance');
    deleteInstance(doc, node.referent);
    const saved = await saveDocument(ctx, projectId, doc, 'animation.delete_instance', a);
    return { deleted: node.referent, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('Animation', 'animation.edit_keyframes', 'Authoring keyframe poses/curves requires the Roblox Animation Editor.', {}, async () =>
    unsupported('animation.edit_keyframes', 'Keyframe/Pose binary data and Roblox animation upload are not exposed to third-party Open Cloud. Author keyframes in Roblox Studio and re-import the .rbxlx.')),
];
