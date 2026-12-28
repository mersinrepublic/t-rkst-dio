import { AppError } from '../errors.js';
import {
  createInstance, deleteInstance, getNode, getPropertyName, nodeSummary,
  reparentInstance, type PlaceDocument, PUBLISH_UNSUPPORTED_CLASSES,
} from './model.js';
import {
  applyEditorProperty, eulerDegToMatrix, readAttributesProp, readCFrame, readScriptSource,
  writeAttributesProp, writeCFrame, writeScriptSource, writeTags, writeVector3, type Vec3,
} from './properties.js';
import { z } from 'zod';

const vec3Schema = z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() });
const attributeValueSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('string'), value: z.string() }),
  z.object({ type: z.literal('bool'), value: z.boolean() }),
  z.object({ type: z.literal('int32'), value: z.number().int() }),
  z.object({ type: z.literal('float32'), value: z.number() }),
  z.object({ type: z.literal('float64'), value: z.number() }),
  z.object({ type: z.literal('vector2'), value: z.tuple([z.number(), z.number()]) }),
  z.object({ type: z.literal('vector3'), value: z.tuple([z.number(), z.number(), z.number()]) }),
  z.object({ type: z.literal('color3'), value: z.tuple([z.number(), z.number(), z.number()]) }),
  z.object({ type: z.literal('udim'), value: z.tuple([z.number(), z.number()]) }),
  z.object({ type: z.literal('udim2'), value: z.tuple([z.number(), z.number(), z.number(), z.number()]) }),
  z.object({ type: z.literal('brickColor'), value: z.number().int() }),
  z.object({ type: z.literal('numberRange'), value: z.tuple([z.number(), z.number()]) }),
]);

export type AttributeValueInput = z.infer<typeof attributeValueSchema>;
export type Vec3Input = z.infer<typeof vec3Schema>;

export type PlaceOperation =
  | { type: 'set_property'; referent: string; name: string; value?: unknown }
  | { type: 'create_instance'; className: string; name: string; parentReferent: string; properties?: Record<string, unknown> }
  | { type: 'delete_instance'; referent: string }
  | { type: 'reparent_instance'; referent: string; parentReferent: string }
  | { type: 'set_script_source'; referent: string; source: string }
  | { type: 'set_tags'; referent: string; tags: string[] }
  | { type: 'set_attribute'; referent: string; key: string; value: AttributeValueInput }
  | { type: 'delete_attribute'; referent: string; key: string }
  | { type: 'set_transform'; referent: string; position?: Vec3Input; size?: Vec3Input; rotationEulerDeg?: Vec3Input }
  | { type: 'batch'; operations: PlaceOperation[] };

const operationSchema: z.ZodType<PlaceOperation> = z.lazy(() => z.discriminatedUnion('type', [
  z.object({ type: z.literal('set_property'), referent: z.string().min(1), name: z.string().min(1), value: z.any() }),
  z.object({ type: z.literal('create_instance'), className: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), name: z.string().min(1).max(120), parentReferent: z.string().min(1), properties: z.record(z.unknown()).optional() }),
  z.object({ type: z.literal('delete_instance'), referent: z.string().min(1) }),
  z.object({ type: z.literal('reparent_instance'), referent: z.string().min(1), parentReferent: z.string().min(1) }),
  z.object({ type: z.literal('set_script_source'), referent: z.string().min(1), source: z.string() }),
  z.object({ type: z.literal('set_tags'), referent: z.string().min(1), tags: z.array(z.string().min(1)) }),
  z.object({ type: z.literal('set_attribute'), referent: z.string().min(1), key: z.string().min(1), value: attributeValueSchema }),
  z.object({ type: z.literal('delete_attribute'), referent: z.string().min(1), key: z.string().min(1) }),
  z.object({ type: z.literal('set_transform'), referent: z.string().min(1), position: vec3Schema.optional(), size: vec3Schema.optional(), rotationEulerDeg: vec3Schema.optional() }),
  z.object({ type: z.literal('batch'), operations: z.array(operationSchema).min(1).max(100) }),
]));

export interface OperationResult {
  ok: true;
  affectedReferents: string[];
  message: string;
}

export function applyOperation(doc: PlaceDocument, raw: unknown): OperationResult {
  const parsed = operationSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 'Invalid operation payload', 400, parsed.error.flatten());
  }
  const op = parsed.data;
  if (op.type === 'batch') {
    const affected: string[] = [];
    for (const sub of op.operations) {
      const res = applyOperation(doc, sub);
      affected.push(...res.affectedReferents);
    }
    return { ok: true, affectedReferents: [...new Set(affected)], message: `Applied ${op.operations.length} operations` };
  }

  switch (op.type) {
    case 'set_property': {
      const node = getNode(doc, op.referent);
      applyEditorProperty(node, op.name, op.value);
      return { ok: true, affectedReferents: [op.referent], message: `Set ${op.name} on ${getPropertyName(node)}` };
    }
    case 'create_instance': {
      const parent = getNode(doc, op.parentReferent);
      const node = createInstance(doc, op.className, op.name, parent);
      if (op.properties) {
        for (const [key, value] of Object.entries(op.properties)) {
          applyEditorProperty(node, key, value);
        }
      }
      return { ok: true, affectedReferents: [node.referent], message: `Created ${op.className} "${op.name}"` };
    }
    case 'delete_instance': {
      const node = getNode(doc, op.referent);
      const name = getPropertyName(node);
      deleteInstance(doc, op.referent);
      return { ok: true, affectedReferents: [op.referent], message: `Deleted ${name}` };
    }
    case 'reparent_instance': {
      reparentInstance(doc, op.referent, op.parentReferent);
      return { ok: true, affectedReferents: [op.referent, op.parentReferent], message: 'Instance reparented' };
    }
    case 'set_script_source': {
      const node = getNode(doc, op.referent);
      writeScriptSource(node, op.source);
      return { ok: true, affectedReferents: [op.referent], message: `Updated script source (${Buffer.byteLength(op.source, 'utf8')} bytes)` };
    }
    case 'set_tags': {
      const node = getNode(doc, op.referent);
      writeTags(node, op.tags);
      return { ok: true, affectedReferents: [op.referent], message: 'Tags updated' };
    }
    case 'set_attribute': {
      const node = getNode(doc, op.referent);
      const current = readAttributesProp(node);
      if (!current.supported) throw new AppError('UNSUPPORTED_FORMAT', current.reason ?? 'Attributes cannot be edited');
      writeAttributesProp(node, { ...current.attributes, [op.key]: op.value });
      return { ok: true, affectedReferents: [op.referent], message: `Attribute "${op.key}" updated` };
    }
    case 'delete_attribute': {
      const node = getNode(doc, op.referent);
      const current = readAttributesProp(node);
      if (!current.supported) throw new AppError('UNSUPPORTED_FORMAT', current.reason ?? 'Attributes cannot be edited');
      if (!(op.key in current.attributes)) throw new AppError('NOT_FOUND', `Attribute "${op.key}" does not exist`);
      const next = { ...current.attributes };
      delete next[op.key];
      writeAttributesProp(node, next);
      return { ok: true, affectedReferents: [op.referent], message: `Attribute "${op.key}" deleted` };
    }
    case 'set_transform': {
      const node = getNode(doc, op.referent);
      const cf = readCFrame(node, 'CFrame');
      if (op.position || op.rotationEulerDeg) {
        if (!cf) writeCFrame(node, 'CFrame', op.position as Vec3 ?? { x: 0, y: 0, z: 0 });
        else {
          const rot = op.rotationEulerDeg ? eulerDegToMatrix(op.rotationEulerDeg) : undefined;
          writeCFrame(node, 'CFrame', op.position ?? cf.position, rot);
        }
      }
      if (op.size) {
        const sizeProp = ['size', 'Size'].find((n) => node.propertiesEl?.children.some((c) => c.kind === 'element' && c.attributes.some((a) => a.name === 'name' && a.value === n)));
        writeVector3(node, sizeProp ?? 'size', op.size);
      }
      return { ok: true, affectedReferents: [op.referent], message: 'Transform updated' };
    }
  }
}

/** Warns when edited/created instances belong to classes the Roblox Publishing API cannot update. */
export function publishWarnings(doc: PlaceDocument, affectedReferents: string[] = []): string[] {
  const warnings = [...doc.warnings];
  const affected = new Set(affectedReferents);
  if (affected.size > 0) {
    for (const ref of affected) {
      const node = doc.index.get(ref);
      if (node && PUBLISH_UNSUPPORTED_CLASSES.includes(nodeSummary(doc, node).className as typeof PUBLISH_UNSUPPORTED_CLASSES[number])) {
        warnings.push(`${nodeSummary(doc, node).className} "${nodeSummary(doc, node).name}" is not updated by Open Cloud Place Publishing; publish from Roblox Studio to apply those changes.`);
      }
    }
  } else {
    for (const node of doc.index.values()) {
      const className = nodeSummary(doc, node).className;
      if (PUBLISH_UNSUPPORTED_CLASSES.includes(className as typeof PUBLISH_UNSUPPORTED_CLASSES[number])) {
        warnings.push(`Place contains ${className} instance(s) that Open Cloud Place Publishing does not update.`);
        break;
      }
    }
  }
  return [...new Set(warnings)];
}

export function listScripts(doc: PlaceDocument): Array<{ referent: string; className: string; name: string; path: string; source: string; bytes: number }> {
  const out = [];
  for (const node of doc.index.values()) {
    const className = nodeSummary(doc, node).className;
    if (['Script', 'LocalScript', 'ModuleScript'].includes(className)) {
      const source = readScriptSource(node);
      const parts: string[] = [];
      let cur = node;
      while (cur) { parts.unshift(getPropertyName(cur)); cur = cur.parent!; }
      out.push({ referent: node.referent, className, name: getPropertyName(node), path: parts.join('/'), source, bytes: Buffer.byteLength(source, 'utf8') });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
