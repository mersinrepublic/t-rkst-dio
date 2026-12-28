import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { detectPlaceFile, RBXL_MAGIC } from '../src/place/binary.js';
import { parseBinaryPlace, wrapXmlModelInWorkspace } from '../src/place/binaryParser.js';
import { allHandles, parsePlaceDocument, rootHandles, serializePlaceDocument } from '../src/place/model.js';
import { attr, elementChildren, serializeXml, textContent } from '../src/place/xml.js';
import { readCFrame, readColorHex, readEditorProperties, readScalar, readTags } from '../src/place/properties.js';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'rbx');
const fixture = (rel: string) => readFileSync(path.join(fixtures, rel));

const ALL_FIXTURES = [
  'models/attributes', 'models/axes', 'models/ball-socket-constraint', 'models/bloomeffect',
  'models/body-movers', 'models/cframe-case-mixture', 'models/cframe-special-cases',
  'models/content-mixed', 'models/default-inserted-folder', 'models/default-inserted-modulescript',
  'models/default-inserted-part', 'models/empty-stylerule', 'models/faces',
  'models/folder-with-cframe-attributes', 'models/folder-with-enum-attribute',
  'models/folder-with-font-attribute', 'models/font', 'models/funny-numbervalue',
  'models/funny-uipadding', 'models/imagelabel-content', 'models/lighting-with-int32-attribute',
  'models/netassetref', 'models/number-values-with-security-capabilities',
  'models/optionalcoordinateframe-models', 'models/physical-properties-acoustics',
  'models/ref-adjacent', 'models/ref-child', 'models/ref-parent', 'models/tags',
  'models/text-label-with-font', 'models/three-beams', 'models/three-brickcolorvalues',
  'models/three-color3values', 'models/three-intvalues', 'models/three-nested-folders',
  'models/three-uigradients', 'models/three-unique-parts', 'models/three-vector3values',
  'models/two-cframevalues', 'models/two-particleemitters', 'models/two-ray-values',
  'models/weldconstraint', 'places/baseplate-413', 'places/baseplate-454', 'places/baseplate-566',
];

describe('real Roblox binary .rbxl / .rbxm support', () => {
  it('detects all four official Roblox file formats', () => {
    const place = fixture('places/baseplate-413/binary.rbxl');
    const model = fixture('models/default-inserted-part/binary.rbxm');
    const placeXml = fixture('places/baseplate-413/xml.rbxlx');
    const modelXml = fixture('models/default-inserted-part/xml.rbxmx');
    expect(detectPlaceFile(place, 20 * 1024 * 1024, 'baseplate.rbxl').format).toBe('rbxl');
    expect(detectPlaceFile(model, 20 * 1024 * 1024, 'part.rbxm').format).toBe('rbxm');
    expect(detectPlaceFile(placeXml, 20 * 1024 * 1024, 'baseplate.rbxlx').format).toBe('rbxlx');
    expect(detectPlaceFile(modelXml, 20 * 1024 * 1024, 'part.rbxmx').format).toBe('rbxmx');
    expect(detectPlaceFile(Buffer.concat([RBXL_MAGIC, Buffer.from('x')]), 20 * 1024 * 1024).format).toBe('rbxl');
    expect(() => detectPlaceFile(Buffer.from('random bytes'), 20 * 1024 * 1024)).toThrow(/Unrecognized file/);
  });

  it('decodes a real 17 KB binary .rbxl place into an editable PlaceDocument', () => {
    const buf = fixture('places/baseplate-413/binary.rbxl');
    const parsed = parseBinaryPlace(buf);
    expect(parsed.instanceCount).toBeGreaterThan(20);
    expect(parsed.warnings).toEqual([]);
    const doc = parsePlaceDocument(Buffer.from(serializeXml(parsed.xml), 'utf8'));
    const ref = parsePlaceDocument(fixture('places/baseplate-413/xml.rbxlx'));
    expect(doc.warnings).toEqual([]);
    expect(doc.index.size).toBe(ref.index.size);
    const workspace = rootHandles(doc).find((n) => attr(n.element, 'class') === 'Workspace')!;
    expect(readScalar(workspace, 'Gravity')).toBeCloseTo(196.2, 4);
    expect(readEditorProperties(workspace).some((p) => p.name === 'Gravity')).toBe(true);
    const part = allHandles(doc).find((n) => attr(n.element, 'class') === 'Part')!;
    expect(readScalar(part, 'BackParamA')).toBeCloseTo(-0.5, 5);
    expect(() => serializePlaceDocument(doc)).not.toThrow();
  });

  it('decodes every binary property type across 45 real rbx-dom fixture pairs', () => {
    for (const dir of ALL_FIXTURES) {
      const isModel = dir.startsWith('models/');
      const buf = fixture(`${dir}/${isModel ? 'binary.rbxm' : 'binary.rbxl'}`);
      const ref = parsePlaceDocument(fixture(`${dir}/${isModel ? 'xml.rbxmx' : 'xml.rbxlx'}`));
      const parsed = parseBinaryPlace(buf, isModel);
      expect(parsed.warnings, dir).toEqual([]);
      const doc = parsePlaceDocument(Buffer.from(serializeXml(parsed.xml), 'utf8'));
      expect(doc.warnings, dir).toEqual([]);
      expect(doc.index.size, dir).toBe(isModel ? ref.index.size + 1 : ref.index.size);
      expect(doc.nextReferent, dir).toBeGreaterThan(0);
    }
  });

  it('wraps .rbxm and .rbxmx model roots inside Workspace so they are editable and publishable', () => {
    const xmlModel = parsePlaceDocument(wrapXmlModelInWorkspace(fixture('models/default-inserted-part/xml.rbxmx')));
    expect(rootHandles(xmlModel).map((n) => attr(n.element, 'class'))).toEqual(['Workspace']);
    expect(xmlModel.index.size).toBeGreaterThan(1);

    const parsed = parseBinaryPlace(fixture('models/default-inserted-part/binary.rbxm'), true);
    const roots = elementChildren(parsed.xml).filter((c) => c.name === 'Item');
    expect(roots).toHaveLength(1);
    expect(attr(roots[0], 'class')).toBe('Workspace');
    const doc = parsePlaceDocument(Buffer.from(serializeXml(parsed.xml), 'utf8'));
    const part = allHandles(doc).find((n) => attr(n.element, 'class') === 'Part')!;
    expect(part).toBeDefined();
    expect(readColorHex(part, 'Color3uint8')).toMatch(/^#[0-9a-f]{6}$/);
    expect(readCFrame(part, 'CFrame')?.rotationMatrix).toHaveLength(9);
    expect(readCFrame(part, 'CFrame')?.position.x).toBeCloseTo(-6, 4);
  });

  it('preserves Tags, Attributes, SecurityCapabilities, Content and UniqueId values', () => {
    const tags = parseBinaryPlace(fixture('models/tags/binary.rbxm'), true);
    const tagsDoc = parsePlaceDocument(Buffer.from(serializeXml(tags.xml), 'utf8'));
    const folder = allHandles(tagsDoc).find((n) => attr(n.element, 'class') === 'Folder')!;
    expect(readTags(folder)).toEqual(['Cool', 'My', 'Tags']);

    const attrs = parseBinaryPlace(fixture('models/attributes/binary.rbxm'), true);
    expect(serializeXml(attrs.xml)).toContain('AttributesSerialize');

    const caps = parseBinaryPlace(fixture('models/number-values-with-security-capabilities/binary.rbxm'), true);
    expect(serializeXml(caps.xml)).toContain('<SecurityCapabilities name="Capabilities">2882400000</SecurityCapabilities>');

    const content = parseBinaryPlace(fixture('models/content-mixed/binary.rbxm'), true);
    const contentXml = serializeXml(content.xml);
    expect(contentXml).toContain('<url>rbxasset://textures/SpawnLocation.png</url>');
    expect(contentXml).toMatch(/<Content name="Texture">\s*<null><\/null>\s*<\/Content>/);
    expect(contentXml).not.toContain('<Content name="Texture"><Content>');

    const place566 = parseBinaryPlace(fixture('places/baseplate-566/binary.rbxl'));
    expect(serializeXml(place566.xml)).toMatch(/<UniqueId name="UniqueId">[0-9a-f]{32}<\/UniqueId>/);
  });
});
