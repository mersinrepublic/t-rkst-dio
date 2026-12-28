import { AppError } from '../errors.js';
import { attr, elementChildren, parseXml, serializeXml, textContent, type XmlElement } from './xml.js';

/** Roblox Open Cloud Place Publishing API does not update these instance types (official docs). */
export const PUBLISH_UNSUPPORTED_CLASSES = [
  'EditableImage',
  'EditableMesh',
  'PartOperation',
  'SurfaceAppearance',
  'BaseWrap',
] as const;

export const SERVICE_CLASSES = [
  'Workspace', 'Players', 'Lighting', 'ReplicatedFirst', 'ReplicatedStorage',
  'ServerScriptService', 'ServerStorage', 'StarterGui', 'StarterPack',
  'StarterPlayer', 'SoundService', 'Teams', 'TextChatService',
] as const;

export interface NodeHandle {
  referent: string;
  element: XmlElement;
  propertiesEl?: XmlElement;
  parent: NodeHandle | null;
}

export interface PlaceDocument {
  format: 'rbxlx';
  xml: XmlElement;
  index: Map<string, NodeHandle>;
  nextReferent: number;
  warnings: string[];
  newline: string;
}

export interface NodeSummary {
  referent: string;
  className: string;
  name: string;
  parentReferent: string | null;
  childCount: number;
  isService: boolean;
  isScript: boolean;
  isUnsupportedForPublish: boolean;
}

export function parsePlaceDocument(buffer: Buffer): PlaceDocument {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  let xml: XmlElement;
  try {
    xml = parseXml(text);
  } catch (err) {
    throw new AppError('VALIDATION_ERROR', `Invalid .rbxlx XML: ${err instanceof Error ? err.message : String(err)}`);
  }
  const version = attr(xml, 'version');
  if (version !== '4') {
    throw new AppError('UNSUPPORTED_FORMAT', `Unsupported .rbxlx version: ${version ?? 'missing'}. Roblox Studio exports version="4".`);
  }
  const doc: PlaceDocument = {
    format: 'rbxlx',
    xml,
    index: new Map(),
    nextReferent: 0,
    warnings: [],
    newline: text.includes('\r\n') ? '\r\n' : '\n',
  };
  indexTree(doc, null);
  return doc;
}

function indexTree(doc: PlaceDocument, parent: NodeHandle | null): void {
  for (const item of elementChildren(doc.xml)) {
    if (item.name !== 'Item') {
      if (item.name !== 'External' && item.name !== 'SharedStrings' && item.name !== 'Meta') {
        doc.warnings.push(`Ignored unexpected root element <${item.name}>`);
      }
      continue;
    }
    const referent = attr(item, 'referent');
    const className = attr(item, 'class');
    if (!referent || !className) {
      throw new AppError('VALIDATION_ERROR', 'Malformed .rbxlx: <Item> missing referent or class attribute');
    }
    if (doc.index.has(referent)) {
      throw new AppError('VALIDATION_ERROR', `Duplicate referent "${referent}" in .rbxlx`);
    }
    const num = Number.parseInt(referent, 10);
    if (Number.isFinite(num) && num >= doc.nextReferent) doc.nextReferent = num + 1;

    const props = elementChildren(item).find((c) => c.name === 'Properties');
    const handle: NodeHandle = { referent, element: item, propertiesEl: props, parent };
    doc.index.set(referent, handle);
    indexChildren(doc, handle);
  }
}

function indexChildren(doc: PlaceDocument, parent: NodeHandle): void {
  for (const child of elementChildren(parent.element)) {
    if (child.name === 'Item') {
      const referent = attr(child, 'referent');
      const className = attr(child, 'class');
      if (!referent || !className) {
        throw new AppError('VALIDATION_ERROR', 'Malformed .rbxlx: <Item> missing referent or class attribute');
      }
      if (doc.index.has(referent)) {
        throw new AppError('VALIDATION_ERROR', `Duplicate referent "${referent}" in .rbxlx`);
      }
      const num = Number.parseInt(referent, 10);
      if (Number.isFinite(num) && num >= doc.nextReferent) doc.nextReferent = num + 1;
      const props = elementChildren(child).find((c) => c.name === 'Properties');
      const handle: NodeHandle = { referent, element: child, propertiesEl: props, parent };
      doc.index.set(referent, handle);
      indexChildren(doc, handle);
    }
  }
}

export function serializePlaceDocument(doc: PlaceDocument): Buffer {
  return Buffer.from(serializeXml(doc.xml, '  ', doc.newline ?? '\n'), 'utf8');
}

export function getNode(doc: PlaceDocument, referent: string): NodeHandle {
  const node = doc.index.get(referent);
  if (!node) throw new AppError('NOT_FOUND', `Instance referent "${referent}" not found in Place`);
  return node;
}

export function getClassName(node: NodeHandle): string {
  return attr(node.element, 'class') ?? '';
}

export function getPropertyName(node: NodeHandle): string {
  const prop = getProperty(node, 'Name');
  return prop ? textContent(prop) || getClassName(node) : getClassName(node);
}

export function setPropertyName(node: NodeHandle, name: string): void {
  const clean = String(name).trim();
  if (!clean || clean.length > 120) throw new AppError('VALIDATION_ERROR', 'Instance Name must be 1-120 characters');
  setProperty(node, 'string', 'Name', [{ kind: 'text', value: clean }]);
}

export function getProperty(node: NodeHandle, name: string): XmlElement | undefined {
  if (!node.propertiesEl) return undefined;
  return elementChildren(node.propertiesEl).find((p) => attr(p, 'name') === name);
}

export function setProperty(
  node: NodeHandle,
  type: string,
  name: string,
  value: XmlElement['children'],
): XmlElement {
  if (!node.propertiesEl) {
    node.propertiesEl = { kind: 'element', name: 'Properties', attributes: [], children: [] };
    node.element.children.unshift(node.propertiesEl);
  }
  const existing = elementChildren(node.propertiesEl).find((p) => attr(p, 'name') === name);
  if (existing) {
    existing.name = type;
    existing.children = value;
    return existing;
  }
  const created: XmlElement = {
    kind: 'element',
    name: type,
    attributes: [{ name: 'name', value: name }],
    children: value,
  };
  // Studio keeps properties alphabetically sorted when adding new ones.
  const siblings = elementChildren(node.propertiesEl);
  const insertIndex = siblings.findIndex((s) => (attr(s, 'name') ?? '') > name);
  if (insertIndex === -1) node.propertiesEl.children.push(created);
  else {
    const idx = node.propertiesEl.children.indexOf(siblings[insertIndex]);
    node.propertiesEl.children.splice(idx, 0, created);
  }
  return created;
}

export function removeProperty(node: NodeHandle, name: string): boolean {
  if (!node.propertiesEl) return false;
  const prop = elementChildren(node.propertiesEl).find((p) => attr(p, 'name') === name);
  if (!prop) return false;
  node.propertiesEl.children.splice(node.propertiesEl.children.indexOf(prop), 1);
  return true;
}

export function listProperties(node: NodeHandle): Array<{ type: string; name: string; element: XmlElement }> {
  if (!node.propertiesEl) return [];
  return elementChildren(node.propertiesEl).map((p) => ({
    type: p.name,
    name: attr(p, 'name') ?? '',
    element: p,
  }));
}

export function childHandles(doc: PlaceDocument, node: NodeHandle): NodeHandle[] {
  return elementChildren(node.element)
    .filter((c) => c.name === 'Item')
    .map((c) => doc.index.get(attr(c, 'referent') ?? ''))
    .filter((h): h is NodeHandle => Boolean(h));
}

export function rootHandles(doc: PlaceDocument): NodeHandle[] {
  return elementChildren(doc.xml)
    .filter((c) => c.name === 'Item')
    .map((c) => doc.index.get(attr(c, 'referent') ?? ''))
    .filter((h): h is NodeHandle => Boolean(h));
}

export function allHandles(doc: PlaceDocument): NodeHandle[] {
  return [...doc.index.values()];
}

export function nodeSummary(doc: PlaceDocument, node: NodeHandle): NodeSummary {
  const className = getClassName(node);
  return {
    referent: node.referent,
    className,
    name: getPropertyName(node),
    parentReferent: node.parent?.referent ?? null,
    childCount: childHandles(doc, node).length,
    isService: (SERVICE_CLASSES as readonly string[]).includes(className),
    isScript: ['Script', 'LocalScript', 'ModuleScript'].includes(className),
    isUnsupportedForPublish: (PUBLISH_UNSUPPORTED_CLASSES as readonly string[]).includes(className),
  };
}

export function findService(doc: PlaceDocument, className: string): NodeHandle | undefined {
  return rootHandles(doc).find((h) => getClassName(h) === className);
}

export function ensureService(doc: PlaceDocument, className: string): NodeHandle {
  const existing = findService(doc, className);
  if (existing) return existing;
  const referent = String(doc.nextReferent++);
  const el: XmlElement = {
    kind: 'element',
    name: 'Item',
    attributes: [{ name: 'class', value: className }, { name: 'referent', value: referent }],
    children: [{
      kind: 'element',
      name: 'Properties',
      attributes: [],
      children: [{ kind: 'element', name: 'string', attributes: [{ name: 'name', value: 'Name' }], children: [{ kind: 'text', value: className }] }],
    }],
  };
  doc.xml.children.push(el);
  const handle: NodeHandle = { referent, element: el, propertiesEl: el.children[0] as XmlElement, parent: null };
  doc.index.set(referent, handle);
  return handle;
}

export function createInstance(
  doc: PlaceDocument,
  className: string,
  name: string,
  parent: NodeHandle,
): NodeHandle {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(className)) {
    throw new AppError('VALIDATION_ERROR', `Invalid Roblox class name: ${className}`);
  }
  const referent = String(doc.nextReferent++);
  const el: XmlElement = {
    kind: 'element',
    name: 'Item',
    attributes: [{ name: 'class', value: className }, { name: 'referent', value: referent }],
    children: [{
      kind: 'element',
      name: 'Properties',
      attributes: [],
      children: [
        { kind: 'element', name: 'string', attributes: [{ name: 'name', value: 'Name' }], children: [{ kind: 'text', value: name }] },
      ],
    }],
  };
  parent.element.children.push(el);
  const handle: NodeHandle = { referent, element: el, propertiesEl: el.children[0] as XmlElement, parent };
  doc.index.set(referent, handle);
  if (PUBLISH_UNSUPPORTED_CLASSES.includes(className as typeof PUBLISH_UNSUPPORTED_CLASSES[number])) {
    doc.warnings.push(`Instance ${className} (${name}) is not updated by Roblox Open Cloud Place Publishing API; publish from Roblox Studio instead.`);
  }
  return handle;
}

export function deleteInstance(doc: PlaceDocument, referent: string): void {
  const node = getNode(doc, referent);
  if (!node.parent) throw new AppError('VALIDATION_ERROR', 'Cannot delete a root DataModel service');
  const subtree = collectSubtree(doc, node);
  for (const item of subtree) doc.index.delete(item.referent);
  const idx = node.parent.element.children.indexOf(node.element);
  if (idx !== -1) node.parent.element.children.splice(idx, 1);
}

export function collectSubtree(doc: PlaceDocument, node: NodeHandle): NodeHandle[] {
  const out: NodeHandle[] = [node];
  for (const child of childHandles(doc, node)) out.push(...collectSubtree(doc, child));
  return out;
}

export function reparentInstance(doc: PlaceDocument, referent: string, newParentReferent: string): void {
  const node = getNode(doc, referent);
  const newParent = getNode(doc, newParentReferent);
  const subtree = collectSubtree(doc, node);
  if (subtree.some((n) => n.referent === newParent.referent)) {
    throw new AppError('VALIDATION_ERROR', 'Cannot reparent an instance into its own subtree');
  }
  if (node.parent) {
    const idx = node.parent.element.children.indexOf(node.element);
    if (idx !== -1) node.parent.element.children.splice(idx, 1);
  } else {
    const idx = doc.xml.children.indexOf(node.element);
    if (idx !== -1) doc.xml.children.splice(idx, 1);
  }
  newParent.element.children.push(node.element);
  node.parent = newParent;
}

export function getPath(doc: PlaceDocument, node: NodeHandle): string {
  const parts: string[] = [];
  let cur: NodeHandle | null = node;
  while (cur) {
    parts.unshift(getPropertyName(cur));
    cur = cur.parent;
  }
  return parts.join('/');
}
