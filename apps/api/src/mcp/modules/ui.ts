import { AppError } from '../../errors.js';
import { createInstance, getNode, getPropertyName, nodeSummary } from '../../place/model.js';
import { applyEditorProperty, readEditorProperties, readScriptSource, writeScalar } from '../../place/properties.js';
import { loadDocument, saveDocument, tool, type McpToolDefinition } from '../context.js';

const UI_CLASSES = ['ScreenGui', 'CoreGui', 'StarterGui', 'Frame', 'ScrollingFrame', 'TextLabel', 'TextButton', 'ImageLabel', 'ImageButton', 'TextBox', 'BillboardGui', 'SurfaceGui', 'UIListLayout', 'UIGridLayout', 'UICorner', 'UIStroke', 'UIPadding', 'UIScale'];
const VFX_CLASSES = ['Sound', 'ParticleEmitter', 'Trail', 'Beam', 'Light', 'PointLight', 'SpotLight', 'SurfaceLight', 'Attachment', 'Fire', 'Smoke', 'Sparkles'];

export const uiTools: McpToolDefinition[] = [
  tool('UI', 'ui.list_instances', 'List all real GUI instances in the active place.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return {
      instances: [...doc.index.values()]
        .filter((n) => UI_CLASSES.includes(nodeSummary(doc, n).className))
        .map((n) => ({ ...nodeSummary(doc, n), properties: readEditorProperties(n) })),
    };
  }),
  tool('UI', 'ui.create_screen_gui', 'Create a real ScreenGui under StarterGui (or another parent).', {
    type: 'object', required: ['name'], properties: { name: { type: 'string' }, parentReferent: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const parent = a.parentReferent ? getNode(doc, String(a.parentReferent)) : [...doc.index.values()].find((n) => nodeSummary(doc, n).className === 'StarterGui');
    if (!parent) throw new AppError('NOT_FOUND', 'StarterGui not found; provide parentReferent');
    const node = createInstance(doc, 'ScreenGui', a.name, parent);
    const saved = await saveDocument(ctx, projectId, doc, 'ui.create_screen_gui', a);
    return { referent: node.referent, name: a.name, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('UI', 'ui.create_element', 'Create a real UI element (Frame, TextLabel, TextButton, ImageLabel, UICorner, etc.) under a GUI parent.', {
    type: 'object', required: ['className', 'name', 'parentReferent'], properties: {
      className: { type: 'string', enum: UI_CLASSES }, name: { type: 'string' }, parentReferent: { type: 'string' },
      properties: { type: 'object' },
    },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const parent = getNode(doc, String(a.parentReferent));
    const node = createInstance(doc, a.className, a.name, parent);
    for (const [k, v] of Object.entries(a.properties ?? {})) applyEditorProperty(node, k, v);
    const saved = await saveDocument(ctx, projectId, doc, 'ui.create_element', a);
    return { referent: node.referent, className: a.className, name: a.name, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('UI', 'ui.set_text', 'Set the Text property of a real TextLabel/TextButton/TextBox.', {
    type: 'object', required: ['referent', 'text'], properties: { referent: { type: 'string' }, text: { type: 'string' } },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    writeScalar(node, 'Text', a.text);
    const saved = await saveDocument(ctx, projectId, doc, 'ui.set_text', a);
    return { referent: node.referent, text: a.text, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('UI', 'ui.set_property', 'Set a supported property on a real UI instance (Visible, Size, Position, BackgroundColor3, TextColor3, etc.).', {
    type: 'object', required: ['referent', 'name', 'value'], properties: { referent: { type: 'string' }, name: { type: 'string' }, value: {} },
  }, async (a, ctx) => {
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    applyEditorProperty(node, String(a.name), a.value);
    const saved = await saveDocument(ctx, projectId, doc, 'ui.set_property', a);
    return { referent: node.referent, name: a.name, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('UI', 'ui.list_sound_vfx', 'List real Sound, VFX and Light instances in the active place.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return {
      instances: [...doc.index.values()]
        .filter((n) => VFX_CLASSES.includes(nodeSummary(doc, n).className))
        .map((n) => ({ ...nodeSummary(doc, n), properties: readEditorProperties(n) })),
    };
  }),
  tool('UI', 'ui.set_sound_or_vfx_asset', 'Set SoundId or Texture on a real Sound/VFX instance after verifying the asset ID with Roblox.', {
    type: 'object', required: ['referent', 'propertyName', 'assetId'], properties: {
      referent: { type: 'string' }, propertyName: { type: 'string', enum: ['SoundId', 'Texture'] }, assetId: { type: 'string' },
    },
  }, async (a, ctx) => {
    const verified = (await ctx.projects.cloud(ctx.session).call('getAsset', { assetId: a.assetId })).data;
    const { projectId, doc } = await loadDocument(ctx);
    const node = getNode(doc, String(a.referent));
    applyEditorProperty(node, a.propertyName, `rbxassetid://${a.assetId}`);
    const saved = await saveDocument(ctx, projectId, doc, 'ui.set_sound_or_vfx_asset', a);
    return { referent: node.referent, property: a.propertyName, verifiedAsset: verified, revision: saved.revision };
  }, { mutating: true, requiresProject: true }),
  tool('UI', 'ui.list_localization_scripts', 'Find real LocalizationTable / StarterGui scripts that manage translations.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return {
      tables: [...doc.index.values()].filter((n) => nodeSummary(doc, n).className === 'LocalizationTable').map((n) => nodeSummary(doc, n)),
      scripts: [...doc.index.values()]
        .filter((n) => ['Script', 'LocalScript', 'ModuleScript'].includes(nodeSummary(doc, n).className))
        .filter((n) => /localization|translate|Locale/i.test(readScriptSource(n)))
        .map((n) => ({ ...nodeSummary(doc, n), name: getPropertyName(n) })),
    };
  }),
];
