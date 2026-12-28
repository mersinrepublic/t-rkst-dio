import { AppError } from '../errors.js';
import { decodeAttributes, encodeAttributes, isAttributeTypeSupported, type AttributeValue } from './attributes.js';
import { getProperty, setProperty, type NodeHandle } from './model.js';
import { attr, elementChildren, textContent, type XmlElement } from './xml.js';

/** Official Enum.Material token values from Roblox creator-docs reference. */
export const MATERIAL_TOKENS: Record<string, number> = {
  Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528,
  Marble: 784, Basalt: 788, Slate: 800, CrackedLava: 804, Concrete: 816,
  Limestone: 820, Granite: 832, Pavement: 836, Brick: 848, Pebble: 864,
  Cobblestone: 880, Rock: 896, Sandstone: 912, CorrodedMetal: 1040,
  DiamondPlate: 1056, Foil: 1072, Metal: 1088, Grass: 1280, LeafyGrass: 1284,
  Sand: 1296, Fabric: 1312, Snow: 1328, Mud: 1344, Ground: 1360,
  Asphalt: 1376, Salt: 1392, Ice: 1536, Glacier: 1552, Glass: 1568,
  ForceField: 1584, Air: 1792, Water: 2048, Cardboard: 2304, Carpet: 2305,
  CeramicTiles: 2306, ClayRoofTiles: 2307, RoofShingles: 2308, Leather: 2309,
  Plaster: 2310, Rubber: 2311,
};
export const MATERIAL_BY_TOKEN: Record<number, string> = Object.fromEntries(
  Object.entries(MATERIAL_TOKENS).map(([name, token]) => [token, name]),
);

export const LIGHTING_TECHNOLOGY: Record<string, number> = {
  Legacy: 0, Voxel: 1, Compatibility: 2, ShadowMap: 3, Future: 4, Unified: 5,
};
export const LIGHTING_TECHNOLOGY_BY_TOKEN: Record<number, string> = Object.fromEntries(
  Object.entries(LIGHTING_TECHNOLOGY).map(([name, token]) => [token, name]),
);

export interface Vec3 { x: number; y: number; z: number }
export interface CFrameValue { position: Vec3; rotationMatrix: number[]; rotationEulerDeg: Vec3 }

export function readBinaryString(node: NodeHandle, name: string): Buffer | undefined {
  const prop = getProperty(node, name);
  if (!prop) return undefined;
  return Buffer.from(textContent(prop), 'base64');
}

export function writeBinaryString(node: NodeHandle, name: string, data: Buffer): void {
  setProperty(node, 'BinaryString', name, [{ kind: 'text', value: data.toString('base64') }]);
}

export function readTags(node: NodeHandle): string[] {
  const buf = readBinaryString(node, 'Tags');
  if (!buf || buf.length === 0) return [];
  return buf.toString('utf8').split('\0').filter(Boolean);
}

export function writeTags(node: NodeHandle, tags: string[]): void {
  const clean = [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
  if (clean.some((t) => t.includes('\0'))) throw new AppError('VALIDATION_ERROR', 'Tags cannot contain null bytes');
  writeBinaryString(node, 'Tags', Buffer.from(clean.join('\0'), 'utf8'));
}

export function readAttributesProp(node: NodeHandle): { attributes: Record<string, AttributeValue>; supported: boolean; reason?: string } {
  const buf = readBinaryString(node, 'AttributesSerialize');
  return decodeAttributes(buf ? buf.toString('base64') : '');
}

export function writeAttributesProp(node: NodeHandle, attributes: Record<string, AttributeValue>): void {
  const existing = readAttributesProp(node);
  if (!existing.supported) {
    throw new AppError('UNSUPPORTED_FORMAT', existing.reason ?? 'Attributes cannot be rewritten losslessly');
  }
  writeBinaryString(node, 'AttributesSerialize', Buffer.from(encodeAttributes(attributes), 'base64'));
}

function readComponents(el: XmlElement, keys: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const child of elementChildren(el)) {
    const v = Number(textContent(child));
    if (Number.isFinite(v)) out[child.name] = v;
  }
  for (const key of keys) if (!(key in out)) out[key] = 0;
  return out;
}

function makeComponents(values: Record<string, number>, order: string[]): XmlElement['children'] {
  return order.map((key) => ({
    kind: 'element',
    name: key,
    attributes: [],
    children: [{ kind: 'text', value: formatNumber(values[key] ?? 0) }],
  }));
}

export function formatNumber(n: number): string {
  return Object.is(n, -0) ? '0' : String(Number(n.toPrecision(10)));
}

export function readVector3(node: NodeHandle, name: string): Vec3 | undefined {
  const prop = getProperty(node, name);
  if (!prop) return undefined;
  const c = readComponents(prop, ['X', 'Y', 'Z']);
  return { x: c.X, y: c.Y, z: c.Z };
}

export function writeVector3(node: NodeHandle, name: string, v: Vec3): void {
  setProperty(node, 'Vector3', name, makeComponents({ X: v.x, Y: v.y, Z: v.z }, ['X', 'Y', 'Z']));
}

/** Matrix -> Euler XYZ in degrees (Roblox CFrame order). */
export function matrixToEulerDeg(m: number[]): Vec3 {
  const [r00, r01, r02, r10, r11, r12, r20, r21, r22] = m;
  const clamp = (x: number) => Math.max(-1, Math.min(1, x));
  const y = Math.asin(clamp(-r20));
  let x: number;
  let z: number;
  if (Math.abs(Math.cos(y)) > 1e-6) {
    x = Math.atan2(r21, r22);
    z = Math.atan2(r10, r00);
  } else {
    x = Math.atan2(-r12, r11);
    z = 0;
  }
  const radToDeg = 180 / Math.PI;
  return { x: x * radToDeg, y: y * radToDeg, z: z * radToDeg };
}

/** Euler XYZ degrees -> row-major 3x3 rotation matrix. */
export function eulerDegToMatrix(e: Vec3): number[] {
  const cx = Math.cos(e.x * Math.PI / 180), sx = Math.sin(e.x * Math.PI / 180);
  const cy = Math.cos(e.y * Math.PI / 180), sy = Math.sin(e.y * Math.PI / 180);
  const cz = Math.cos(e.z * Math.PI / 180), sz = Math.sin(e.z * Math.PI / 180);
  // Roblox CFrame.fromEulerAnglesXYZ: R = Rz * Ry * Rx (in Roblox's row-vector convention)
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ];
}

export function readCFrame(node: NodeHandle, name: string): CFrameValue | undefined {
  const prop = getProperty(node, name);
  if (!prop) return undefined;
  const keys = ['X', 'Y', 'Z', 'R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'];
  const c = readComponents(prop, keys);
  const m = [c.R00, c.R01, c.R02, c.R10, c.R11, c.R12, c.R20, c.R21, c.R22];
  if (m.every((v, i) => v === [1, 0, 0, 0, 1, 0, 0, 0, 1][i])) {
    m[0] = 1; m[4] = 1; m[8] = 1;
  }
  return {
    position: { x: c.X, y: c.Y, z: c.Z },
    rotationMatrix: m,
    rotationEulerDeg: matrixToEulerDeg(m),
  };
}

export function writeCFrame(node: NodeHandle, name: string, position: Vec3, rotationMatrix?: number[]): void {
  const existing = readCFrame(node, name);
  const m = rotationMatrix ?? existing?.rotationMatrix ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const values: Record<string, number> = {
    X: position.x, Y: position.y, Z: position.z,
    R00: m[0], R01: m[1], R02: m[2],
    R10: m[3], R11: m[4], R12: m[5],
    R20: m[6], R21: m[7], R22: m[8],
  };
  setProperty(node, 'CoordinateFrame', name, makeComponents(values, ['X', 'Y', 'Z', 'R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22']));
}

export function readColorHex(node: NodeHandle, name: string): string | undefined {
  const prop = getProperty(node, name);
  if (!prop) return undefined;
  if (prop.name === 'Color3uint8') {
    const packed = Number(textContent(prop));
    if (!Number.isFinite(packed)) return undefined;
    const r = (packed >> 16) & 0xff, g = (packed >> 8) & 0xff, b = packed & 0xff;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  if (prop.name === 'Color3') {
    const c = readComponents(prop, ['R', 'G', 'B']);
    return `#${[c.R, c.G, c.B].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
  return undefined;
}

export function writeColorHex(node: NodeHandle, name: string, hex: string): void {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw new AppError('VALIDATION_ERROR', `Invalid color hex: ${hex}`);
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const prop = getProperty(node, name);
  if (prop?.name === 'Color3') {
    setProperty(node, 'Color3', name, makeComponents({ R: r / 255, G: g / 255, B: b / 255 }, ['R', 'G', 'B']));
  } else {
    setProperty(node, 'Color3uint8', name, [{ kind: 'text', value: String(r * 65536 + g * 256 + b) }]);
  }
}

export function readScalar(node: NodeHandle, name: string): string | number | boolean | undefined {
  const prop = getProperty(node, name);
  if (!prop) return undefined;
  const raw = textContent(prop);
  switch (prop.name) {
    case 'bool': return raw === 'true';
    case 'float':
    case 'double':
    case 'int':
    case 'int64':
    case 'token': {
      const num = Number(raw);
      return Number.isFinite(num) ? num : raw;
    }
    default: return raw;
  }
}

export function writeScalar(node: NodeHandle, name: string, value: string | number | boolean): void {
  const existing = getProperty(node, name);
  let type = existing?.name;
  if (!type || type === 'ProtectedString' || type === 'string') {
    type = typeof value === 'boolean' ? 'bool'
      : typeof value === 'number' ? (Number.isInteger(value) ? 'int' : 'float')
      : 'string';
  }
  if (type === 'bool' && typeof value !== 'boolean') throw new AppError('VALIDATION_ERROR', `${name} expects a boolean`);
  setProperty(node, type, name, [{ kind: 'text', value: String(value) }]);
}

export function readScriptSource(node: NodeHandle): string {
  const prop = getProperty(node, 'Source');
  if (!prop) return '';
  return textContent(prop);
}

export function writeScriptSource(node: NodeHandle, source: string): void {
  if (Buffer.byteLength(source, 'utf8') > 200_000) {
    throw new AppError('VALIDATION_ERROR', 'Roblox Cloud instance limit: Script source max 200,000 bytes');
  }
  setProperty(node, 'ProtectedString', 'Source', [{ kind: 'cdata', value: source }]);
}

export interface EditorProperty {
  name: string;
  xmlType: string;
  category: 'Transform' | 'Appearance' | 'Physics' | 'Data' | 'Lighting' | 'Script' | 'Other';
  value: unknown;
  editable: boolean;
  note?: string;
}

const TRANSFORM_PROPS = new Set(['CFrame', 'Position', 'size', 'Size', 'Orientation']);
const APPEARANCE_PROPS = new Set(['Color', 'Color3uint8', 'Color3', 'Material', 'Transparency', 'Reflectance', 'Decal', 'Texture', 'SurfaceGui']);
const PHYSICS_PROPS = new Set(['Anchored', 'CanCollide', 'CanTouch', 'CanQuery', 'Locked', 'Massless', 'CastShadow', 'CollisionGroup']);
const LIGHTING_PROPS = new Set(['Ambient', 'Brightness', 'ClockTime', 'OutdoorAmbient', 'GlobalShadows', 'FogColor', 'FogEnd', 'FogStart', 'Technology', 'ExposureCompensation', 'ColorShift_Top', 'ColorShift_Bottom']);
const DATA_PROPS = new Set(['AttributesSerialize', 'Tags', 'Source', 'Name', 'ClassName', 'Disabled', 'RunContext', 'Archivable']);

export function readEditorProperties(node: NodeHandle): EditorProperty[] {
  const props: EditorProperty[] = [];
  for (const p of elementChildren(node.propertiesEl ?? { kind: 'element', name: 'Properties', attributes: [], children: [] })) {
    const name = attr(p, 'name') ?? '';
    let value: unknown = textContent(p);
    let editable = true;
    let note: string | undefined;

    if (name === 'AttributesSerialize') {
      const decoded = decodeAttributes(Buffer.from(textContent(p), 'base64').toString('base64'));
      value = decoded.attributes;
      editable = decoded.supported;
      note = decoded.reason;
    } else if (name === 'Tags') {
      value = readTags(node);
    } else if (name === 'Source') {
      value = textContent(p);
    } else if (name === 'CFrame' || p.name === 'CoordinateFrame') {
      value = readCFrame(node, name);
    } else if (p.name === 'Vector3') {
      value = readVector3(node, name);
    } else if (p.name === 'Color3uint8' || p.name === 'Color3') {
      value = readColorHex(node, name);
    } else if (p.name === 'token' && (name === 'Material' || name === 'MaterialVariant')) {
      value = name === 'Material'
        ? (MATERIAL_BY_TOKEN[Number(textContent(p))] ?? `Token(${textContent(p)})`)
        : textContent(p);
    } else if (p.name === 'token' && name === 'Technology') {
      value = LIGHTING_TECHNOLOGY_BY_TOKEN[Number(textContent(p))] ?? textContent(p);
    } else if (p.name === 'bool') {
      value = textContent(p) === 'true';
    } else if (['float', 'double', 'int', 'int64', 'token'].includes(p.name)) {
      const num = Number(textContent(p));
      value = Number.isFinite(num) ? num : textContent(p);
    } else if (p.name === 'Ref') {
      value = textContent(p);
      note = 'Instance reference (referent ID)';
    } else if (p.name === 'BinaryString' || p.name === 'SharedString') {
      value = `<${p.name}: ${Buffer.byteLength(textContent(p), 'base64') || textContent(p).length} bytes>`;
      editable = false;
      note = 'Binary asset data is preserved untouched';
    }

    const category: EditorProperty['category'] = TRANSFORM_PROPS.has(name) || p.name === 'CoordinateFrame' ? 'Transform'
      : APPEARANCE_PROPS.has(name) ? 'Appearance'
      : PHYSICS_PROPS.has(name) ? 'Physics'
      : LIGHTING_PROPS.has(name) ? 'Lighting'
      : DATA_PROPS.has(name) ? 'Data'
      : 'Other';
    props.push({ name, xmlType: p.name, category, value, editable, note });
  }
  return props.sort((a, b) => a.name.localeCompare(b.name));
}

export function applyEditorProperty(node: NodeHandle, name: string, value: unknown): void {
  const prop = getProperty(node, name);
  switch (name) {
    case 'Name':
      if (typeof value !== 'string') throw new AppError('VALIDATION_ERROR', 'Name must be a string');
      setProperty(node, 'string', 'Name', [{ kind: 'text', value }]);
      return;
    case 'CFrame':
    case 'Position': {
      if (!value || typeof value !== 'object') throw new AppError('VALIDATION_ERROR', `${name} must be an object {x,y,z}`);
      const v = value as Partial<Vec3> & { rotationEulerDeg?: Vec3; rotationMatrix?: number[] };
      const pos = { x: Number(v.x ?? 0), y: Number(v.y ?? 0), z: Number(v.z ?? 0) };
      if (![pos.x, pos.y, pos.z].every(Number.isFinite)) throw new AppError('VALIDATION_ERROR', `${name} contains non-finite coordinate`);
      if (name === 'CFrame') {
        const matrix = v.rotationMatrix ?? (v.rotationEulerDeg ? eulerDegToMatrix(v.rotationEulerDeg) : undefined);
        writeCFrame(node, 'CFrame', pos, matrix);
      } else {
        writeVector3(node, 'Position', pos);
      }
      return;
    }
    case 'size':
    case 'Size': {
      if (!value || typeof value !== 'object') throw new AppError('VALIDATION_ERROR', 'Size must be {x,y,z}');
      const v = value as Vec3;
      writeVector3(node, prop?.name ?? 'size', { x: Number(v.x), y: Number(v.y), z: Number(v.z) });
      return;
    }
    case 'Orientation': {
      if (!value || typeof value !== 'object') throw new AppError('VALIDATION_ERROR', 'Orientation must be {x,y,z} degrees');
      const cf = readCFrame(node, 'CFrame');
      if (!cf) throw new AppError('VALIDATION_ERROR', 'Instance has no CFrame to apply Orientation to');
      writeCFrame(node, 'CFrame', cf.position, eulerDegToMatrix(value as Vec3));
      return;
    }
    case 'Material': {
      const key = String(value);
      if (!(key in MATERIAL_TOKENS)) throw new AppError('VALIDATION_ERROR', `Unknown Material "${key}"`);
      setProperty(node, 'token', 'Material', [{ kind: 'text', value: String(MATERIAL_TOKENS[key]) }]);
      return;
    }
    case 'Technology': {
      const key = String(value);
      if (!(key in LIGHTING_TECHNOLOGY)) throw new AppError('VALIDATION_ERROR', `Unknown Lighting Technology "${key}"`);
      setProperty(node, 'token', 'Technology', [{ kind: 'text', value: String(LIGHTING_TECHNOLOGY[key]) }]);
      return;
    }
    case 'Color':
    case 'Color3uint8':
    case 'Color3':
    case 'Ambient':
    case 'OutdoorAmbient':
    case 'FogColor':
    case 'ColorShift_Top':
    case 'ColorShift_Bottom': {
      if (typeof value !== 'string') throw new AppError('VALIDATION_ERROR', `${name} must be a #RRGGBB hex color`);
      writeColorHex(node, name, value);
      return;
    }
    case 'Tags':
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) throw new AppError('VALIDATION_ERROR', 'Tags must be an array of strings');
      writeTags(node, value as string[]);
      return;
    case 'AttributesSerialize': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AppError('VALIDATION_ERROR', 'Attributes must be an object');
      const current = readAttributesProp(node);
      const incoming = value as Record<string, { type?: string; value?: unknown } | string | number | boolean>;
      const next: Record<string, AttributeValue> = current.supported ? { ...current.attributes } : {};
      for (const [key, entry] of Object.entries(incoming)) {
        if (entry && typeof entry === 'object' && 'type' in entry) {
          next[key] = entry as unknown as AttributeValue;
        } else if (typeof entry === 'string') next[key] = { type: 'string', value: entry };
        else if (typeof entry === 'boolean') next[key] = { type: 'bool', value: entry };
        else if (typeof entry === 'number') next[key] = Number.isInteger(entry) ? { type: 'int32', value: entry } : { type: 'float64', value: entry };
        else throw new AppError('VALIDATION_ERROR', `Unsupported attribute value for "${key}"`);
      }
      writeAttributesProp(node, next);
      return;
    }
    case 'Source':
      if (typeof value !== 'string') throw new AppError('VALIDATION_ERROR', 'Source must be a string');
      writeScriptSource(node, value);
      return;
    default: {
      if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
        writeScalar(node, name, value);
        return;
      }
      if (value && typeof value === 'object' && 'x' in value && 'y' in value && 'z' in value) {
        writeVector3(node, name, value as Vec3);
        return;
      }
      throw new AppError('UNSUPPORTED_FORMAT', `Editing property "${name}" (${prop?.name ?? 'unknown type'}) is not supported. Preserve it or edit in Roblox Studio.`, 422);
    }
  }
}

export function isAttributeEncodedType(typeId: number): boolean {
  return isAttributeTypeSupported(typeId);
}
