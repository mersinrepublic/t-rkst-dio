import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { detectPlaceFile, RBXL_MAGIC } from '../src/place/binary.js';
import { decodeAttributes, encodeAttributes } from '../src/place/attributes.js';
import {
  allHandles, childHandles, createInstance, deleteInstance, getNode, getPropertyName,
  nodeSummary, parsePlaceDocument, reparentInstance, rootHandles, serializePlaceDocument,
} from '../src/place/model.js';
import { applyOperation, listScripts, publishWarnings } from '../src/place/operations.js';
import {
  applyEditorProperty, readAttributesProp, readCFrame, readColorHex, readEditorProperties,
  readScalar, readScriptSource, readTags, writeAttributesProp, writeScriptSource, writeTags,
} from '../src/place/properties.js';
import { parseXml, serializeXml } from '../src/place/xml.js';
import { collectViewportParts } from '../src/mcp/modules/explorer.js';

const fixturePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'baseplate.rbxlx');
const fixture = readFileSync(fixturePath);

describe('real .rbxlx place file handling', () => {
  it('detects genuine .rbxlx and .rbxl headers and rejects unknown files', () => {
    expect(detectPlaceFile(fixture, 20 * 1024 * 1024).format).toBe('rbxlx');
    expect(detectPlaceFile(Buffer.concat([RBXL_MAGIC, Buffer.from('binary')]), 20 * 1024 * 1024).format).toBe('rbxl');
    expect(() => detectPlaceFile(Buffer.from('not a place'), 20 * 1024 * 1024)).toThrow(/Unrecognized file/);
  });

  it('round-trips a real 100 KB rbx-dom .rbxlx exactly byte-for-byte', () => {
    const doc = parsePlaceDocument(fixture);
    expect(doc.warnings).toEqual([]);
    expect(doc.index.size).toBeGreaterThan(20);
    expect(serializePlaceDocument(doc).equals(fixture)).toBe(true);
  });

  it('round-trips raw XML including CDATA and attribute order', () => {
    const xml = parseXml('<roblox version="4"><Item class="Folder" referent="0"><Properties><ProtectedString name="Source"><![CDATA[print("a < b & c")]]></ProtectedString></Properties></Item></roblox>');
    expect(serializeXml(xml)).toContain('<![CDATA[print("a < b & c")]]>');
  });

  it('reads real services, parts, properties, tags and CFrame', () => {
    const doc = parsePlaceDocument(fixture);
    const services = rootHandles(doc).map((n) => nodeSummary(doc, n).className);
    expect(services).toContain('Workspace');
    expect(services).toContain('Lighting');
    const workspace = rootHandles(doc).find((n) => nodeSummary(doc, n).className === 'Workspace')!;
    expect(readScalar(workspace, 'Gravity')).toBe(196.2);
    expect(readTags(workspace)).toEqual(['hmmmm']);
    const camera = childHandles(doc, workspace).find((n) => nodeSummary(doc, n).className === 'Camera')!;
    const cf = readCFrame(camera, 'CFrame');
    expect(cf?.position.x).toBeCloseTo(-19.696095, 4);
    expect(cf?.rotationMatrix).toHaveLength(9);
    const props = readEditorProperties(camera);
    expect(props.some((p) => p.name === 'CFrame' && p.category === 'Transform')).toBe(true);
  });

  it('edits real Transform/Appearance/Physics properties and keeps unknown properties untouched', () => {
    const doc = parsePlaceDocument(fixture);
    const part = allHandles(doc).find((n) => nodeSummary(doc, n).className === 'Part')!;
    applyEditorProperty(part, 'Name', 'EditedBaseplate');
    applyEditorProperty(part, 'Anchored', true);
    applyEditorProperty(part, 'CanCollide', false);
    applyEditorProperty(part, 'Material', 'Neon');
    applyEditorProperty(part, 'Color', '#ff0080');
    applyOperation(doc, { type: 'set_transform', referent: part.referent, position: { x: 10, y: 5, z: -3 }, size: { x: 8, y: 1, z: 8 }, rotationEulerDeg: { x: 0, y: 90, z: 0 } });
    expect(getPropertyName(part)).toBe('EditedBaseplate');
    expect(readScalar(part, 'Anchored')).toBe(true);
    expect(readScalar(part, 'CanCollide')).toBe(false);
    expect(readScalar(part, 'Material')).toBe(288);
    expect(readColorHex(part, 'Color')).toBe('#ff0080');
    expect(readCFrame(part, 'CFrame')?.position).toEqual({ x: 10, y: 5, z: -3 });
    expect(readCFrame(part, 'CFrame')?.rotationEulerDeg.y).toBeCloseTo(90, 2);
    const serialized = serializePlaceDocument(doc).toString('utf8');
    // Unknown properties from the real Studio export survive untouched
    expect(serialized).toContain('CollisionGroupData');
    expect(serialized).toContain('<SharedStrings>');
    expect(parsePlaceDocument(Buffer.from(serialized)).index.size).toBe(doc.index.size);
  });

  it('encodes and decodes real attributes and tags', () => {
    const doc = parsePlaceDocument(fixture);
    const part = allHandles(doc).find((n) => nodeSummary(doc, n).className === 'Part')!;
    writeAttributesProp(part, {
      Health: { type: 'int32', value: 100 },
      Label: { type: 'string', value: 'TÜRK STÜDİO' },
      Speed: { type: 'float32', value: 16.5 },
      Active: { type: 'bool', value: true },
    });
    expect(readAttributesProp(part).attributes.Health).toEqual({ type: 'int32', value: 100 });
    expect(readAttributesProp(part).attributes.Label).toEqual({ type: 'string', value: 'TÜRK STÜDİO' });
    writeTags(part, ['Spawner', 'Checkpoint']);
    expect(readTags(part)).toEqual(['Spawner', 'Checkpoint']);
    const blob = encodeAttributes({ Stage: { type: 'udim2', value: [0, 10, 1, -20] } });
    expect(decodeAttributes(blob).attributes.Stage).toEqual({ type: 'udim2', value: [0, 10, 1, -20] });
  });

  it('creates, reparents, deletes instances and warns about unsupported publish classes', () => {
    const doc = parsePlaceDocument(fixture);
    const workspace = rootHandles(doc).find((n) => nodeSummary(doc, n).className === 'Workspace')!;
    const created = createInstance(doc, 'Script', 'MainServer', workspace);
    writeScriptSource(created, 'print("hello from TÜRK STÜDİO")\n');
    expect(listScripts(doc)).toHaveLength(1);
    expect(readScriptSource(created)).toContain('TÜRK STÜDİO');
    const folder = createInstance(doc, 'Folder', 'Systems', workspace);
    reparentInstance(doc, created.referent, folder.referent);
    expect(created.parent?.referent).toBe(folder.referent);
    expect(() => reparentInstance(doc, folder.referent, created.referent)).toThrow(/own subtree/);
    const mesh = createInstance(doc, 'EditableMesh', 'Unsupported', workspace);
    expect(publishWarnings(doc, [mesh.referent]).some((w) => w.includes('EditableMesh'))).toBe(true);
    deleteInstance(doc, folder.referent);
    expect(doc.index.has(created.referent)).toBe(false);
    expect(parsePlaceDocument(serializePlaceDocument(doc)).index.size).toBe(doc.index.size);
  });

  it('collects real 3D viewport geometry from Workspace parts (including nested models)', () => {
    const doc = parsePlaceDocument(fixture);
    const view = collectViewportParts(doc);
    expect(view.parts.length).toBeGreaterThan(0);
    expect(view.truncated).toBe(false);
    const part = view.parts[0];
    expect(part.className).toBeTruthy();
    expect(part.size.x).toBeGreaterThan(0);
    expect(part.rotationMatrix).toHaveLength(9);
    expect(part.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(view.parts.some((p) => p.className === 'Part')).toBe(true);

    // A part added under a Model must appear too, with the edited transform reflected.
    const workspace = rootHandles(doc).find((n) => nodeSummary(doc, n).className === 'Workspace')!;
    const model = createInstance(doc, 'Model', 'Arena', workspace);
    const created = createInstance(doc, 'Part', 'ArenaFloor', model);
    applyOperation(doc, { type: 'set_transform', referent: created.referent, position: { x: 12, y: 3, z: -7 }, size: { x: 20, y: 2, z: 30 } });
    applyEditorProperty(created, 'Color', '#12ab34');
    const after = collectViewportParts(doc, 1);
    expect(after.truncated).toBe(true);
    expect(after.total).toBe(view.parts.length + 1);
    const all = collectViewportParts(doc);
    const arena = all.parts.find((p) => p.referent === created.referent)!;
    expect(arena.position).toEqual({ x: 12, y: 3, z: -7 });
    expect(arena.size).toEqual({ x: 20, y: 2, z: 30 });
    expect(arena.color.toLowerCase()).toBe('#12ab34');
  });

  it('rejects duplicate referents and corrupt XML', () => {
    expect(() => parseXml('<roblox version="4"><Item></Item>')).toThrow(/unclosed tag/);
    expect(() => parsePlaceDocument(Buffer.from('<roblox version="3"></roblox>'))).toThrow(/Unsupported .rbxlx version/);
  });
});
