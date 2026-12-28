/**
 * Lossless-to-XML decoder for Roblox binary model files (.rbxl / .rbxm), format version 0.
 *
 * Parses the official binary chunk format (header, META, SSTR, INST, PROP, PRNT, END)
 * with LZ4 block and Zstandard chunk decompression, then emits an equivalent
 * version="4" XML PlaceDocument that the rest of the editor can read and edit.
 *
 * Property type mapping is derived from Roblox's reflection database so that
 * legacy ContentId, BinaryString, ProtectedString, Attributes and Tags values
 * retain their exact XML representation.
 */

import { createHash } from 'node:crypto';
import { decompress as zstdDecompress } from 'fzstd';
import { AppError } from '../errors.js';
import { parseXml, serializeXml, type XmlElement, type XmlNode } from './xml.js';

export const RBXL_MAGIC = Buffer.from('<roblox!\x89\xff\r\n\x1a\n', 'latin1');
const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

/** Binary String (0x01) properties whose XML tag is not <string>. */
const STRING_XML_TYPES: Record<string, 'BinaryString' | 'Content' | 'ProtectedString'> = {
  // Legacy Content properties stored as binary String, emitted as modern XML <Content><url>
  ActivatedCursorIcon: 'Content',
  AnimationId: 'Content',
  Asset: 'Content',
  AssetId: 'Content',
  BottomImage: 'Content',
  CageMeshId: 'Content',
  CameraButtonIcon: 'Content',
  ColorMap: 'Content',
  CursorIcon: 'Content',
  FallbackImage: 'Content',
  Graphic: 'Content',
  HSRAssetId: 'Content',
  HoverImage: 'Content',
  Icon: 'Content',
  Image: 'Content',
  LinkedSource: 'Content',
  MeshID: 'Content',
  MeshId: 'Content',
  MetalnessMap: 'Content',
  MidImage: 'Content',
  MoonTextureId: 'Content',
  MouseIcon: 'Content',
  NormalMap: 'Content',
  Outfit1: 'Content',
  Outfit2: 'Content',
  PackageId: 'Content',
  PackageIdSerialize: 'Content',
  PantsTemplate: 'Content',
  PressedImage: 'Content',
  ReferenceMeshId: 'Content',
  RoughnessMap: 'Content',
  ShirtTemplate: 'Content',
  SkyboxBk: 'Content',
  SkyboxDn: 'Content',
  SkyboxFt: 'Content',
  SkyboxLf: 'Content',
  SkyboxRt: 'Content',
  SkyboxUp: 'Content',
  SoundId: 'Content',
  SunTextureId: 'Content',
  TemporaryCageMeshId: 'Content',
  TemporaryReferenceId: 'Content',
  Texture: 'Content',
  TextureID: 'Content',
  TextureId: 'Content',
  TexturePack: 'Content',
  TopImage: 'Content',
  Video: 'Content',

  AccessList: 'BinaryString',
  AngleAttenuation: 'BinaryString',
  AttributesSerialize: 'BinaryString',
  AuroraScriptBindingsSerialize: 'BinaryString',
  BoneParentIndices: 'BinaryString',
  ChildData: 'BinaryString',
  ClusterGridV3: 'BinaryString',
  CollisionGroupData: 'BinaryString',
  ConditionsSerialize: 'BinaryString',
  Data: 'BinaryString',
  DistanceAttenuation: 'BinaryString',
  FirstBinaryString: 'BinaryString',
  Generic: 'BinaryString',
  GridV3: 'BinaryString',
  GuidBinaryString: 'BinaryString',
  HSRData: 'BinaryString',
  HSRMeshIdData: 'BinaryString',
  HiddenServices: 'BinaryString',
  ImageData: 'BinaryString',
  InputBindingMappingsRaw: 'BinaryString',
  InputPinData: 'BinaryString',
  InternalOverrideFACSData: 'BinaryString',
  MergeIndex: 'BinaryString',
  MaterialColors: 'BinaryString',
  MergeSessionBlob: 'BinaryString',
  MeshData: 'BinaryString',
  ParametersSerialize: 'BinaryString',
  PhysicsData: 'BinaryString',
  PhysicsGrid: 'BinaryString',
  PropertiesSerialize: 'BinaryString',
  PropertyTransitionsSerialize: 'BinaryString',
  RawJoinData: 'BinaryString',
  SecondBinaryString: 'BinaryString',
  SerializedDefaultAttributes: 'BinaryString',
  SerializedEmulatedPolicyInfo: 'BinaryString',
  SerializedOverrides: 'BinaryString',
  SmoothGrid: 'BinaryString',
  Source: 'ProtectedString',
  StateSchema: 'BinaryString',
  Tags: 'BinaryString',
  ThirdBinaryString: 'BinaryString',
  ValuesAndTimes: 'BinaryString',
  VisibleServices: 'BinaryString',
  WaveformData: 'BinaryString',
  label: 'BinaryString',
  name: 'BinaryString',
  parent: 'BinaryString',
  postTransform: 'BinaryString',
  preTransform: 'BinaryString',
  transform: 'BinaryString',
};

const NET_ASSET_REF_PROPS = new Set(['ContentMap', 'SolidMeshHolder']);

/** CFrame rotation lookup from rbx_types::Matrix3::from_basic_rotation_id. */
const BASIC_ROTATIONS: Record<number, number[]> = {
  0x02: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  0x03: [1, 0, 0, 0, 0, -1, 0, 1, 0],
  0x05: [1, 0, 0, 0, -1, 0, 0, 0, -1],
  0x06: [1, 0, 0, 0, 0, 1, 0, -1, 0],
  0x07: [0, 1, 0, 1, 0, 0, 0, 0, -1],
  0x09: [0, 0, 1, 1, 0, 0, 0, 1, 0],
  0x0a: [0, -1, 0, 1, 0, 0, 0, 0, 1],
  0x0c: [0, 0, -1, 1, 0, 0, 0, -1, 0],
  0x0d: [0, 1, 0, 0, 0, 1, 1, 0, 0],
  0x0e: [0, 0, -1, 0, 1, 0, 1, 0, 0],
  0x10: [0, -1, 0, 0, 0, -1, 1, 0, 0],
  0x11: [0, 0, 1, 0, -1, 0, 1, 0, 0],
  0x14: [-1, 0, 0, 0, 1, 0, 0, 0, -1],
  0x15: [-1, 0, 0, 0, 0, 1, 0, 1, 0],
  0x17: [-1, 0, 0, 0, -1, 0, 0, 0, 1],
  0x18: [-1, 0, 0, 0, 0, -1, 0, -1, 0],
  0x19: [0, 1, 0, -1, 0, 0, 0, 0, 1],
  0x1b: [0, 0, -1, -1, 0, 0, 0, 1, 0],
  0x1c: [0, -1, 0, -1, 0, 0, 0, 0, -1],
  0x1e: [0, 0, 1, -1, 0, 0, 0, -1, 0],
  0x1f: [0, 1, 0, 0, 0, -1, -1, 0, 0],
  0x20: [0, 0, 1, 0, 1, 0, -1, 0, 0],
  0x22: [0, -1, 0, 0, 0, 1, -1, 0, 0],
  0x23: [0, 0, -1, 0, -1, 0, -1, 0, 0],
};

interface SharedStringEntry {
  md5: Buffer;
  data: Buffer;
}

interface BinaryInstance {
  ref: number;
  className: string;
  classId: number;
  element: XmlElement;
  properties: XmlElement;
  children: number[];
}

class Reader {
  pos = 0;
  constructor(readonly buf: Buffer) {}

  get remaining(): number { return this.buf.length - this.pos; }

  need(n: number): void {
    if (n < 0 || this.pos + n > this.buf.length) {
      throw new AppError('VALIDATION_ERROR', `Truncated binary Roblox file at offset ${this.pos} (needed ${n} bytes)`);
    }
  }

  bytes(n: number): Buffer {
    this.need(n);
    const out = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  u8(): number { return this.bytes(1)[0]; }
  u16(): number { return this.bytes(2).readUInt16LE(0); }
  i16(): number { return this.bytes(2).readInt16LE(0); }
  u32(): number { return this.bytes(4).readUInt32LE(0); }
  i32(): number { return this.bytes(4).readInt32LE(0); }
  f32(): number { return this.bytes(4).readFloatLE(0); }
  f64(): number { return this.bytes(8).readDoubleLE(0); }

  stringBytes(): Buffer {
    const len = this.u32();
    return this.bytes(len);
  }

  string(): string {
    return this.stringBytes().toString('utf8');
  }

  /** Column-major byte de-interleaving for arrays of fixed-width values. */
  interleaved(count: number, width: number): Buffer[] {
    if (count === 0) return [];
    const total = count * width;
    this.need(total);
    const out: Buffer[] = new Array(count);
    for (let j = 0; j < width; j++) {
      const col = this.pos + j * count;
      for (let i = 0; i < count; i++) {
        if (!out[i]) out[i] = Buffer.allocUnsafe(width);
        out[i][j] = this.buf[col + i];
      }
    }
    this.pos += total;
    return out;
  }

  interleavedU32(count: number): number[] {
    return this.interleaved(count, 4).map((b) => b.readUInt32BE(0));
  }

  /** Zig-zag integer untransformation (32-bit). */
  static untransform32(x: number): number {
    return ((x >>> 1) ^ -(x & 1)) | 0;
  }

  static untransform64(x: bigint): bigint {
    return (x >> 1n) ^ -(x & 1n);
  }

  /** Roblox's proprietary float32: sign bit moved to the LSB of a big-endian word. */
  static robloxFloat32(word: number): number {
    // Roblox stores the sign bit in the LSB; rotate right by 1 to get IEEE-754 bits.
    const ieee = ((word >>> 1) | (word << 31)) >>> 0;
    const b = Buffer.allocUnsafe(4);
    b.writeUInt32LE(ieee, 0);
    return b.readFloatLE(0);
  }

  interleavedI32(count: number): number[] {
    return this.interleavedU32(count).map(Reader.untransform32);
  }

  interleavedRobloxF32(count: number): number[] {
    return this.interleavedU32(count).map(Reader.robloxFloat32);
  }

  interleavedI64(count: number): bigint[] {
    return this.interleaved(count, 8).map((b) => Reader.untransform64(b.readBigUInt64BE(0)));
  }

  /** Referents are delta-encoded, zig-zag transformed big-endian i32 values. */
  referentArray(count: number): number[] {
    const out: number[] = [];
    let prev = 0;
    for (const delta of this.interleavedI32(count)) {
      prev += delta;
      out.push(prev);
    }
    return out;
  }
}

/** Standard LZ4 raw block decompressor (no frame header). */
function decompressLz4Block(input: Buffer, expectedSize: number): Buffer {
  const out = Buffer.allocUnsafe(expectedSize);
  let ip = 0;
  let op = 0;
  const n = input.length;
  while (ip < n) {
    const token = input[ip++];
    let literalLen = token >>> 4;
    if (literalLen === 15) {
      let extra = 0;
      while (true) {
        if (ip >= n) throw new AppError('VALIDATION_ERROR', 'Truncated LZ4 literal length');
        const b = input[ip++];
        extra += b;
        if (b !== 255) break;
      }
      literalLen += extra;
    }
    if (ip + literalLen > n || op + literalLen > expectedSize) {
      throw new AppError('VALIDATION_ERROR', 'LZ4 literal exceeds block bounds');
    }
    input.copy(out, op, ip, ip + literalLen);
    ip += literalLen;
    op += literalLen;
    if (ip === n) break;
    if (ip + 2 > n) throw new AppError('VALIDATION_ERROR', 'Truncated LZ4 match offset');
    const offset = input.readUInt16LE(ip);
    ip += 2;
    if (offset === 0 || offset > op) throw new AppError('VALIDATION_ERROR', 'Invalid LZ4 match offset');
    let matchLen = (token & 0x0f) + 4;
    if ((token & 0x0f) === 15) {
      let extra = 0;
      while (true) {
        if (ip >= n) throw new AppError('VALIDATION_ERROR', 'Truncated LZ4 match length');
        const b = input[ip++];
        extra += b;
        if (b !== 255) break;
      }
      matchLen += extra;
    }
    if (op + matchLen > expectedSize) throw new AppError('VALIDATION_ERROR', 'LZ4 match exceeds block bounds');
    let src = op - offset;
    for (let i = 0; i < matchLen; i++) {
      out[op++] = out[src++];
    }
  }
  if (op !== expectedSize) {
    throw new AppError('VALIDATION_ERROR', `LZ4 block decoded ${op} bytes, expected ${expectedSize}`);
  }
  return out;
}

function decompressChunk(data: Buffer, compressedLength: number, uncompressedLength: number): Buffer {
  // Refuse hostile chunk headers that could trigger multi-gigabyte allocations.
  if (!Number.isSafeInteger(uncompressedLength) || uncompressedLength < 0 || uncompressedLength > 256 * 1024 * 1024) {
    throw new AppError('VALIDATION_ERROR', `Uncompressed Roblox chunk exceeds the 256 MB safety limit (${uncompressedLength} bytes)`);
  }
  if (compressedLength === 0) {
    if (data.length !== uncompressedLength) {
      throw new AppError('VALIDATION_ERROR', 'Chunk length does not match header');
    }
    return data;
  }
  const body = data.subarray(0, compressedLength);
  if (body.length >= 4 && body.subarray(0, 4).equals(ZSTD_MAGIC)) {
    try {
      const out = Buffer.from(zstdDecompress(body));
      if (out.length !== uncompressedLength) {
        throw new AppError('VALIDATION_ERROR', `ZSTD chunk decoded ${out.length} bytes, expected ${uncompressedLength}`);
      }
      return out;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('VALIDATION_ERROR', `Failed to decompress ZSTD chunk: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return decompressLz4Block(body, uncompressedLength);
}

function textNode(value: string): XmlNode {
  return { kind: 'text', value };
}

function fmt32(n: number): string {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  if (Object.is(n, -0)) return '0';
  return String(Number(n.toPrecision(9)));
}

function fmt64(n: number): string {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  if (Object.is(n, -0)) return '0';
  return String(n);
}

function el(name: string, children: XmlNode[] = [], attributes: Array<{ name: string; value: string }> = []): XmlElement {
  return { kind: 'element', name, attributes, children };
}

function childEl(name: string, value: string | number | bigint): XmlElement {
  return el(String(name), [textNode(String(value))]);
}

function contentEl(tag: string, value: string): XmlElement {
  return el(tag, [el(value.length > 0 ? 'url' : 'null', value.length > 0 ? [textNode(value)] : [])]);
}

function propElement(tag: string, name: string, children: XmlNode[]): XmlElement {
  return el(tag, children, [{ name: 'name', value: name }]);
}

interface PropDecodeContext {
  className: string;
  propName: string;
  typeId: number;
  count: number;
  reader: Reader;
  sharedStrings: SharedStringEntry[];
  referencedShared: Map<number, SharedStringEntry>;
  references: Map<number, number>;
  warnings: string[];
}

function decodePropValues(ctx: PropDecodeContext): Array<{ tag: string; children: XmlNode[]; extraShared?: SharedStringEntry }> {
  const { reader: r, count: n, className, propName, typeId } = ctx;
  const out: Array<{ tag: string; children: XmlNode[]; extraShared?: SharedStringEntry }> = [];

  const tagForString = (): string => {
    if (propName === 'Source' && ['Script', 'LocalScript', 'ModuleScript', 'AuroraScript'].includes(className)) return 'ProtectedString';
    if (propName === 'Value' && className === 'BinaryStringValue') return 'BinaryString';
    return STRING_XML_TYPES[propName] ?? 'string';
  };

  const push = (tag: string, make: (i: number) => XmlNode[]) => {
    for (let i = 0; i < n; i++) out.push({ tag, children: make(i) });
  };

  switch (typeId) {
    case 0x01: { // String
      const values: Buffer[] = [];
      for (let i = 0; i < n; i++) values.push(r.stringBytes());
      const tag = tagForString();
      push(tag, (i) => {
        const raw = values[i];
        if (tag === 'BinaryString') return raw.length > 0 ? [textNode(raw.toString('base64'))] : [];
        const str = raw.toString('utf8');
        if (tag === 'Content') return [el(str.length > 0 ? 'url' : 'null', str.length > 0 ? [textNode(str)] : [])];
        if (tag === 'ProtectedString') {
          if (str.includes(']]>')) return [textNode(str)];
          return [{ kind: 'cdata', value: str }];
        }
        if (str.includes('\r') || str.includes('\n') || str.includes('\t')) {
          return [{ kind: 'cdata', value: str }];
        }
        return [textNode(str)];
      });
      return out;
    }
    case 0x02: { // Bool
      const values = r.bytes(n);
      push('bool', (i) => [textNode(values[i] !== 0 ? 'true' : 'false')]);
      return out;
    }
    case 0x03: { // Int32
      const values = r.interleavedI32(n);
      const tag = (className === 'IntConstrainedValue' && ['MinValue', 'MaxValue'].includes(propName)) ? 'int64' : 'int';
      push(tag, (i) => [textNode(String(values[i]))]);
      return out;
    }
    case 0x04: { // Float32
      const values = r.interleavedRobloxF32(n);
      push('float', (i) => [textNode(fmt32(values[i]))]);
      return out;
    }
    case 0x05: { // Float64
      const values: number[] = [];
      for (let i = 0; i < n; i++) values.push(r.f64());
      push('double', (i) => [textNode(fmt64(values[i]))]);
      return out;
    }
    case 0x06: { // UDim
      const s = r.interleavedRobloxF32(n);
      const o = r.interleavedI32(n);
      push('UDim', (i) => [childEl('S', fmt32(s[i])), childEl('O', o[i])]);
      return out;
    }
    case 0x07: { // UDim2
      const xs = r.interleavedRobloxF32(n);
      const ys = r.interleavedRobloxF32(n);
      const xo = r.interleavedI32(n);
      const yo = r.interleavedI32(n);
      push('UDim2', (i) => [
        childEl('XS', fmt32(xs[i])), childEl('XO', xo[i]),
        childEl('YS', fmt32(ys[i])), childEl('YO', yo[i]),
      ]);
      return out;
    }
    case 0x08: { // Ray
      const values: number[][] = [];
      for (let i = 0; i < n; i++) {
        const v: number[] = [];
        for (let k = 0; k < 6; k++) v.push(r.f32());
        values.push(v);
      }
      push('Ray', (i) => {
        const v = values[i];
        return [
          el('origin', [childEl('X', fmt32(v[0])), childEl('Y', fmt32(v[1])), childEl('Z', fmt32(v[2]))]),
          el('direction', [childEl('X', fmt32(v[3])), childEl('Y', fmt32(v[4])), childEl('Z', fmt32(v[5]))]),
        ];
      });
      return out;
    }
    case 0x09: { // Faces
      const values = r.bytes(n);
      push('Faces', (i) => [childEl('faces', values[i] & 0x3f)]);
      return out;
    }
    case 0x0a: { // Axes
      const values = r.bytes(n);
      push('Axes', (i) => [childEl('axes', values[i] & 0x07)]);
      return out;
    }
    case 0x0b: { // BrickColor -> XML <int>
      const values = r.interleavedU32(n);
      push('int', (i) => [textNode(String(values[i]))]);
      return out;
    }
    case 0x0c: { // Color3
      const rr = r.interleavedRobloxF32(n);
      const gg = r.interleavedRobloxF32(n);
      const bb = r.interleavedRobloxF32(n);
      push('Color3', (i) => [childEl('R', fmt32(rr[i])), childEl('G', fmt32(gg[i])), childEl('B', fmt32(bb[i]))]);
      return out;
    }
    case 0x0d: { // Vector2
      const xx = r.interleavedRobloxF32(n);
      const yy = r.interleavedRobloxF32(n);
      push('Vector2', (i) => [childEl('X', fmt32(xx[i])), childEl('Y', fmt32(yy[i]))]);
      return out;
    }
    case 0x0e: { // Vector3
      const xx = r.interleavedRobloxF32(n);
      const yy = r.interleavedRobloxF32(n);
      const zz = r.interleavedRobloxF32(n);
      push('Vector3', (i) => [childEl('X', fmt32(xx[i])), childEl('Y', fmt32(yy[i])), childEl('Z', fmt32(zz[i]))]);
      return out;
    }
    case 0x10: { // CFrame
      const rotations: number[][] = [];
      for (let i = 0; i < n; i++) {
        const id = r.u8();
        if (id === 0) {
          const m: number[] = [];
          for (let k = 0; k < 9; k++) m.push(r.f32());
          rotations.push(m);
        } else if (BASIC_ROTATIONS[id]) {
          rotations.push(BASIC_ROTATIONS[id]);
        } else {
          throw new AppError('VALIDATION_ERROR', `Unknown CFrame rotation id 0x${id.toString(16)} in ${className}.${propName}`);
        }
      }
      const px = r.interleavedRobloxF32(n);
      const py = r.interleavedRobloxF32(n);
      const pz = r.interleavedRobloxF32(n);
      push('CoordinateFrame', (i) => {
        const m = rotations[i];
        return [
          childEl('X', fmt32(px[i])), childEl('Y', fmt32(py[i])), childEl('Z', fmt32(pz[i])),
          childEl('R00', fmt32(m[0])), childEl('R01', fmt32(m[1])), childEl('R02', fmt32(m[2])),
          childEl('R10', fmt32(m[3])), childEl('R11', fmt32(m[4])), childEl('R12', fmt32(m[5])),
          childEl('R20', fmt32(m[6])), childEl('R21', fmt32(m[7])), childEl('R22', fmt32(m[8])),
        ];
      });
      return out;
    }
    case 0x12: { // Enum
      const values = r.interleavedU32(n);
      push('token', (i) => [textNode(String(values[i]))]);
      return out;
    }
    case 0x13: { // Ref
      const values = r.referentArray(n);
      push('Ref', (i) => [textNode(values[i] < 0 ? 'null' : String(values[i]))]);
      return out;
    }
    case 0x14: { // Vector3int16
      const values: number[][] = [];
      for (let i = 0; i < n; i++) values.push([r.i16(), r.i16(), r.i16()]);
      push('Vector3int16', (i) => [childEl('X', values[i][0]), childEl('Y', values[i][1]), childEl('Z', values[i][2])]);
      return out;
    }
    case 0x15: { // NumberSequence
      const values: string[] = [];
      for (let i = 0; i < n; i++) {
        const k = r.u32();
        let text = '';
        for (let j = 0; j < k; j++) {
          text += `${fmt32(r.f32())} ${fmt32(r.f32())} ${fmt32(r.f32())} `;
        }
        values.push(text);
      }
      push('NumberSequence', (i) => [textNode(values[i])]);
      return out;
    }
    case 0x16: { // ColorSequence
      const values: string[] = [];
      for (let i = 0; i < n; i++) {
        const k = r.u32();
        let text = '';
        for (let j = 0; j < k; j++) {
          const time = fmt32(r.f32());
          const red = fmt32(r.f32());
          const green = fmt32(r.f32());
          const blue = fmt32(r.f32());
          r.f32(); // unused envelope
          text += `${time} ${red} ${green} ${blue} 0 `;
        }
        values.push(text);
      }
      push('ColorSequence', (i) => [textNode(values[i])]);
      return out;
    }
    case 0x17: { // NumberRange
      const values: string[] = [];
      for (let i = 0; i < n; i++) values.push(`${fmt32(r.f32())} ${fmt32(r.f32())} `);
      push('NumberRange', (i) => [textNode(values[i])]);
      return out;
    }
    case 0x18: { // Rect
      const xmin = r.interleavedRobloxF32(n);
      const ymin = r.interleavedRobloxF32(n);
      const xmax = r.interleavedRobloxF32(n);
      const ymax = r.interleavedRobloxF32(n);
      push('Rect2D', (i) => [
        el('min', [childEl('X', fmt32(xmin[i])), childEl('Y', fmt32(ymin[i]))]),
        el('max', [childEl('X', fmt32(xmax[i])), childEl('Y', fmt32(ymax[i]))]),
      ]);
      return out;
    }
    case 0x19: { // PhysicalProperties
      const values: XmlNode[][] = [];
      for (let i = 0; i < n; i++) {
        const disc = r.u8();
        const custom = (disc & 1) !== 0;
        const hasAcoustic = (disc & 2) !== 0;
        const nodes: XmlNode[] = [childEl('CustomPhysics', custom ? 'true' : 'false')];
        if (custom) {
          nodes.push(childEl('Density', fmt32(r.f32())));
          nodes.push(childEl('Friction', fmt32(r.f32())));
          nodes.push(childEl('Elasticity', fmt32(r.f32())));
          nodes.push(childEl('FrictionWeight', fmt32(r.f32())));
          nodes.push(childEl('ElasticityWeight', fmt32(r.f32())));
          if (hasAcoustic) nodes.push(childEl('AcousticAbsorption', fmt32(r.f32())));
        }
        values.push(nodes);
      }
      push('PhysicalProperties', (i) => values[i]);
      return out;
    }
    case 0x1a: { // Color3uint8
      const rr = r.bytes(n);
      const gg = r.bytes(n);
      const bb = r.bytes(n);
      push('Color3uint8', (i) => [textNode(String(((0xff << 24) | (rr[i] << 16) | (gg[i] << 8) | bb[i]) >>> 0))]);
      return out;
    }
    case 0x1b: { // Int64
      const values = r.interleavedI64(n);
      push('int64', (i) => [textNode(values[i].toString())]);
      return out;
    }
    case 0x1c: { // SharedString / NetAssetRef / Tags
      const indices = r.interleavedU32(n);
      const isNet = NET_ASSET_REF_PROPS.has(propName);
      const isTags = propName === 'Tags';
      const tag = isNet ? 'NetAssetRef' : isTags ? 'BinaryString' : 'SharedString';
      push(tag, (i) => {
        const entry = ctx.sharedStrings[indices[i]];
        if (!entry) throw new AppError('VALIDATION_ERROR', `SharedString index ${indices[i]} out of range in ${className}.${propName}`);
        ctx.referencedShared.set(indices[i], entry);
        if (isTags) return entry.data.length > 0 ? [textNode(entry.data.toString('base64'))] : [];
        return [textNode(entry.md5.toString('base64'))];
      });
      return out;
    }
    case 0x1e: { // OptionalCoordinateFrame
      const marker = r.u8();
      if (marker !== 0x10) throw new AppError('VALIDATION_ERROR', `Expected CFrame marker 0x10 in ${className}.${propName}`);
      const rotations: number[][] = [];
      for (let i = 0; i < n; i++) {
        const id = r.u8();
        if (id === 0) {
          const m: number[] = [];
          for (let k = 0; k < 9; k++) m.push(r.f32());
          rotations.push(m);
        } else if (BASIC_ROTATIONS[id]) {
          rotations.push(BASIC_ROTATIONS[id]);
        } else {
          throw new AppError('VALIDATION_ERROR', `Unknown CFrame rotation id 0x${id.toString(16)} in ${className}.${propName}`);
        }
      }
      const px = r.interleavedRobloxF32(n);
      const py = r.interleavedRobloxF32(n);
      const pz = r.interleavedRobloxF32(n);
      const boolMarker = r.u8();
      if (boolMarker !== 0x02) throw new AppError('VALIDATION_ERROR', `Expected Bool marker 0x02 in ${className}.${propName}`);
      const present = r.bytes(n);
      push('OptionalCoordinateFrame', (i) => {
        if (present[i] === 0) return [];
        const m = rotations[i];
        return [el('CFrame', [
          childEl('X', fmt32(px[i])), childEl('Y', fmt32(py[i])), childEl('Z', fmt32(pz[i])),
          childEl('R00', fmt32(m[0])), childEl('R01', fmt32(m[1])), childEl('R02', fmt32(m[2])),
          childEl('R10', fmt32(m[3])), childEl('R11', fmt32(m[4])), childEl('R12', fmt32(m[5])),
          childEl('R20', fmt32(m[6])), childEl('R21', fmt32(m[7])), childEl('R22', fmt32(m[8])),
        ])];
      });
      return out;
    }
    case 0x1f: { // UniqueId
      const rows = r.interleaved(n, 16);
      push('UniqueId', (i) => {
        const b = rows[i];
        const index = b.readUInt32BE(0);
        const time = b.readUInt32BE(4);
        const rawRandom = BigInt.asUintN(64, b.readBigUInt64BE(8));
        // Canonical random = raw.rotate_right(1); Display writes it as 16 lowercase hex chars.
        const rotated = (rawRandom >> 1n) | ((rawRandom & 1n) << 63n);
        return [textNode(rotated.toString(16).padStart(16, '0') + time.toString(16).padStart(8, '0') + index.toString(16).padStart(8, '0'))];
      });
      return out;
    }
    case 0x20: { // Font
      const values: XmlElement[] = [];
      for (let i = 0; i < n; i++) {
        const family = r.string();
        const weight = r.u16();
        const style = r.u8();
        const cached = r.string();
        const children: XmlElement[] = [contentEl('Family', family), childEl('Weight', weight), childEl('Style', style === 1 ? 'Italic' : 'Normal')];
        if (cached.length > 0) children.push(contentEl('CachedFaceId', cached));
        values.push(el('Font', children));
      }
      for (const v of values) out.push({ tag: 'Font', children: v.children });
      return out;
    }
    case 0x21: { // SecurityCapabilities (interleaved transformed i64)
      const values = r.interleavedI64(n);
      push('SecurityCapabilities', (i) => [textNode((BigInt.asUintN(64, values[i])).toString())]);
      return out;
    }
    case 0x22: { // Content
      const types = r.interleavedI32(n);
      const uriCount = r.u32();
      const uris: string[] = [];
      for (let i = 0; i < uriCount; i++) uris.push(r.string());
      const objectCount = r.u32();
      const objects = r.referentArray(objectCount);
      const externalCount = r.u32();
      r.bytes(externalCount * 4);
      let uriIdx = uriCount - 1;
      let objIdx = objectCount - 1;
      push('Content', () => {
        const ty = types[out.length % n];
        if (ty === 0) return [el('null')];
        if (ty === 1) {
          const uri = uris[uriIdx--] ?? '';
          return [el(uri.length > 0 ? 'url' : 'null', uri.length > 0 ? [textNode(uri)] : [])];
        }
        if (ty === 2) {
          const ref = objects[objIdx--];
          if (ref >= 0 && ctx.references.has(ref)) {
            ctx.warnings.push(`Content object reference in ${className}.${propName} cannot be represented in XML; wrote <null>`);
          }
          return [el('null')];
        }
        throw new AppError('VALIDATION_ERROR', `Unknown Content source type ${ty} in ${className}.${propName}`);
      });
      return out;
    }
    case 0x23: { // AssetContentMap
      const values: string[] = [];
      for (let i = 0; i < n; i++) {
        const flags = r.u8();
        if ((flags & 1) !== 0) r.string(); // bundle asset id (not representable in XML)
        const entries: Array<{ key: string; data: string }> = [];
        if ((flags & 2) !== 0) {
          const count = Number(r.bytes(8).readBigInt64LE(0));
          for (let j = 0; j < count; j++) {
            const key = r.string();
            const data = r.stringBytes().toString('base64');
            entries.push({ key, data });
          }
        }
        values.push(JSON.stringify(entries));
      }
      push('AssetContentMap', (i) => [textNode(values[i])]);
      return out;
    }
    default:
      throw new AppError('UNSUPPORTED_FORMAT', `Unsupported binary property type 0x${typeId.toString(16)} in ${className}.${propName}`);
  }
}

/** Wraps an XML model export's root instances in a synthetic Workspace service. */
export function wrapXmlModelInWorkspace(buffer: Buffer): Buffer {
  const root = parseXml(buffer.toString('utf8').replace(/^\uFEFF/, ''));
  const items = root.children.filter((child) => child.kind === 'element' && child.name === 'Item');
  const used = new Set<string>();
  const visit = (nodes: XmlNode[]) => {
    for (const node of nodes) {
      if (node.kind !== 'element') continue;
      if (node.name === 'Item') {
        const ref = node.attributes.find((a) => a.name === 'referent')?.value;
        if (ref) used.add(ref);
      }
      visit(node.children);
    }
  };
  visit(items);
  let referent = 'TURKSTUDIO_WORKSPACE';
  while (used.has(referent)) referent += '_';
  root.children = root.children.filter((child) => !(child.kind === 'element' && child.name === 'Item'));
  root.children.push(el('Item', [
    el('Properties', [propElement('string', 'Name', [textNode('Workspace')])]),
    ...items,
  ], [
    { name: 'class', value: 'Workspace' },
    { name: 'referent', value: referent },
  ]));
  return Buffer.from(serializeXml(root), 'utf8');
}

export interface ParsedBinaryPlace {
  xml: XmlElement;
  instanceCount: number;
  classNames: string[];
  warnings: string[];
}

/**
 * Convert a Roblox binary .rbxl / .rbxm buffer into an editable version="4" XML tree.
 * For model files (.rbxm), root instances are wrapped in a Workspace service so
 * they can be imported, edited and published like a place.
 */
export function parseBinaryPlace(buffer: Buffer, isModel = false): ParsedBinaryPlace {
  if (buffer.length < 32 || !buffer.subarray(0, RBXL_MAGIC.length).equals(RBXL_MAGIC)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid Roblox binary file header');
  }
  const header = new Reader(buffer);
  header.bytes(14);
  const version = header.u16();
  if (version !== 0) throw new AppError('UNSUPPORTED_FORMAT', `Unsupported binary Roblox format version ${version}`);
  const declaredClasses = header.i32();
  const declaredInstances = header.i32();
  header.bytes(8);

  const sharedStrings: SharedStringEntry[] = [];
  const referencedShared = new Map<number, SharedStringEntry>();
  const instances = new Map<number, BinaryInstance>();
  const byClass = new Map<number, BinaryInstance[]>();
  const roots: number[] = [];
  const warnings: string[] = [];
  const meta: Array<{ key: string; value: string }> = [];
  let ended = false;

  while (header.remaining > 0) {
    const chunkName = header.bytes(4).toString('ascii').replace(/\0.*$/, '');
    const compressedLength = header.u32();
    const uncompressedLength = header.u32();
    header.u32(); // reserved
    const body = header.bytes(compressedLength || uncompressedLength);
    const data = chunkName === 'END' ? body : decompressChunk(body, compressedLength, uncompressedLength);

    if (chunkName === 'META') {
      const r = new Reader(data);
      const count = r.u32();
      for (let i = 0; i < count; i++) meta.push({ key: r.string(), value: r.string() });
    } else if (chunkName === 'SSTR') {
      const r = new Reader(data);
      const sstrVersion = r.u32();
      if (sstrVersion !== 0) throw new AppError('UNSUPPORTED_FORMAT', `Unsupported SSTR version ${sstrVersion}`);
      const count = r.u32();
      for (let i = 0; i < count; i++) {
        const md5 = r.bytes(16);
        sharedStrings.push({ md5, data: r.stringBytes() });
      }
    } else if (chunkName === 'INST') {
      const r = new Reader(data);
      const classId = r.u32();
      const className = r.string();
      const objectFormat = r.u8();
      const count = r.u32();
      const refs = r.referentArray(count);
      if (objectFormat === 1) r.bytes(count); // service markers
      const list: BinaryInstance[] = [];
      for (const ref of refs) {
        if (instances.has(ref)) throw new AppError('VALIDATION_ERROR', `Duplicate instance referent ${ref}`);
        const properties: XmlElement = el('Properties');
        const element: XmlElement = el('Item', [properties], [
          { name: 'class', value: className },
          { name: 'referent', value: String(ref) },
        ]);
        const inst: BinaryInstance = { ref, className, classId, element, properties, children: [] };
        instances.set(ref, inst);
        list.push(inst);
      }
      byClass.set(classId, list);
    } else if (chunkName === 'PROP') {
      const r = new Reader(data);
      const classId = r.u32();
      const propName = r.string();
      const typeId = r.u8();
      const list = byClass.get(classId);
      if (!list) throw new AppError('VALIDATION_ERROR', `PROP chunk references unknown class id ${classId}`);
      const decoded = decodePropValues({
        className: list[0]?.className ?? '',
        propName,
        typeId,
        count: list.length,
        reader: r,
        sharedStrings,
        referencedShared,
        references: new Map(),
        warnings,
      });
      for (let i = 0; i < list.length; i++) {
        const entry = decoded[i];
        list[i].properties.children.push(propElement(entry.tag, propName, entry.children));
      }
    } else if (chunkName === 'PRNT') {
      const r = new Reader(data);
      const prntVersion = r.u8();
      if (prntVersion !== 0) throw new AppError('UNSUPPORTED_FORMAT', `Unsupported PRNT version ${prntVersion}`);
      const count = r.u32();
      const children = r.referentArray(count);
      const parents = r.referentArray(count);
      for (let i = 0; i < count; i++) {
        const child = instances.get(children[i]);
        if (!child) {
          warnings.push(`PRNT child referent ${children[i]} has no INST entry`);
          continue;
        }
        const parentRef = parents[i];
        if (parentRef === -1) {
          roots.push(child.ref);
        } else {
          const parent = instances.get(parentRef);
          if (parent) parent.children.push(child.ref);
          else warnings.push(`PRNT parent referent ${parentRef} has no INST entry`);
        }
      }
    } else if (chunkName === 'END') {
      ended = true;
      if (!data.subarray(0, 9).equals(Buffer.from('</roblox>'))) {
        warnings.push('END chunk does not contain the expected </roblox> magic');
      }
    } else if (chunkName === 'SIGN') {
      // Signed Luau bytecode is ignored by Roblox Studio; never execute it.
      warnings.push('Ignored SIGN chunk (signed Luau bytecode is not supported)');
    } else {
      warnings.push(`Ignored unknown chunk ${chunkName}`);
    }
  }

  if (!ended) warnings.push('Binary file ended without an END chunk');
  if (byClass.size !== declaredClasses) warnings.push(`Header declared ${declaredClasses} classes, found ${byClass.size}`);
  if (instances.size !== declaredInstances) warnings.push(`Header declared ${declaredInstances} instances, found ${instances.size}`);

  const xml: XmlElement = el('roblox', [], [
    { name: 'xmlns:xmime', value: 'http://www.w3.org/2005/05/xmlmime' },
    { name: 'xmlns:xsi', value: 'http://www.w3.org/2001/XMLSchema-instance' },
    { name: 'xsi:noNamespaceSchemaLocation', value: 'http://www.roblox.com/roblox.xsd' },
    { name: 'version', value: '4' },
  ]);
  for (const m of meta) {
    xml.children.push(el('Meta', m.value.length > 0 ? [textNode(m.value)] : [], [{ name: 'name', value: m.key }]));
  }
  xml.children.push(el('External', [textNode('null')]));
  xml.children.push(el('External', [textNode('nil')]));

  // Ensure every instance has a Name property so the editor tree is navigable.
  for (const inst of instances.values()) {
    if (!inst.properties.children.some((c) => c.kind === 'element' && c.attributes.some((a) => a.name === 'name' && a.value === 'Name'))) {
      inst.properties.children.unshift(propElement('string', 'Name', [textNode(inst.className)]));
    }
    // Roblox Studio writes properties alphabetically; keep that convention.
    inst.properties.children.sort((a, b) => {
      if (a.kind !== 'element' || b.kind !== 'element') return 0;
      const an = a.attributes.find((x) => x.name === 'name')?.value ?? '';
      const bn = b.attributes.find((x) => x.name === 'name')?.value ?? '';
      return an < bn ? -1 : an > bn ? 1 : 0;
    });
  }

  const emit = (ref: number, parent: XmlElement) => {
    const inst = instances.get(ref);
    if (!inst) return;
    // Roblox binary places include internal abstract `Instance` placeholder roots
    // (e.g. FilteredSelection); Studio's XML exports omit them and Open Cloud rejects them.
    if (parent === xml && inst.className === 'Instance' && inst.children.length === 0) return;
    parent.children.push(inst.element);
    for (const child of inst.children) emit(child, inst.element);
  };

  if (isModel) {
    // Model files (.rbxm) are inserted under Workspace when opened as a place.
    // Keep every original referent stable so Ref properties remain valid; allocate
    // the synthetic Workspace a fresh ID that cannot collide with any model instance.
    let workspaceRef = 0;
    while (instances.has(workspaceRef)) workspaceRef++;
    const workspace: XmlElement = el('Item', [
      el('Properties', [propElement('string', 'Name', [textNode('Workspace')])]),
    ], [
      { name: 'class', value: 'Workspace' },
      { name: 'referent', value: String(workspaceRef) },
    ]);
    for (const ref of roots) emit(ref, workspace);
    xml.children.push(workspace);
  } else {
    for (const ref of roots) emit(ref, xml);
  }

  if (referencedShared.size > 0) {
    const sharedRoot = el('SharedStrings');
    for (const [index, entry] of referencedShared) {
      const md5 = entry.md5.length === 16 ? entry.md5 : createHash('md5').update(entry.data).digest();
      sharedRoot.children.push(el('SharedString', entry.data.length > 0 ? [textNode(entry.data.toString('base64'))] : [], [
        { name: 'md5', value: md5.toString('base64') },
      ]));
    }
    xml.children.push(sharedRoot);
  }

  return {
    xml,
    instanceCount: instances.size,
    classNames: [...new Set([...instances.values()].map((i) => i.className))],
    warnings,
  };
}
