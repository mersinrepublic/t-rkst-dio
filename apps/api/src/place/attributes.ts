/**
 * Roblox AttributesSerialize binary codec (documented in rojo-rbx/rbx-dom/docs/attributes.md).
 * Supports the common attribute value types used by Studio; unsupported types are
 * preserved as raw base64 when other attribute/property edits occur.
 */

export type AttributeValue =
  | { type: 'string'; value: string }
  | { type: 'bool'; value: boolean }
  | { type: 'int32'; value: number }
  | { type: 'float32'; value: number }
  | { type: 'float64'; value: number }
  | { type: 'vector2'; value: [number, number] }
  | { type: 'vector3'; value: [number, number, number] }
  | { type: 'color3'; value: [number, number, number] }
  | { type: 'udim'; value: [number, number] }
  | { type: 'udim2'; value: [number, number, number, number] }
  | { type: 'brickColor'; value: number }
  | { type: 'numberRange'; value: [number, number] }
  | { type: 'raw'; base64: string; typeId: number };

export interface DecodedAttributes {
  attributes: Record<string, AttributeValue>;
  supported: boolean;
  reason?: string;
}

const TYPE = {
  String: 0x02,
  Bool: 0x03,
  Int32: 0x04,
  Float32: 0x05,
  Float64: 0x06,
  UDim: 0x09,
  UDim2: 0x0a,
  BrickColor: 0x0e,
  Color3: 0x0f,
  Vector2: 0x10,
  Vector3: 0x11,
  CFrame: 0x14,
  EnumItem: 0x15,
  NumberSequence: 0x17,
  ColorSequence: 0x19,
  NumberRange: 0x1b,
  Rect: 0x1c,
  Font: 0x21,
} as const;

const SUPPORTED_TYPES = new Set<number>(
  (Object.values(TYPE) as number[]).filter((t) =>
    !([TYPE.CFrame, TYPE.EnumItem, TYPE.NumberSequence, TYPE.ColorSequence, TYPE.Rect, TYPE.Font] as number[]).includes(t),
  ),
);

class Reader {
  constructor(private buf: Buffer) {}
  pos = 0;
  u8(): number {
    if (this.pos + 1 > this.buf.length) throw new Error('Unexpected end of attribute blob');
    return this.buf.readUInt8(this.pos++);
  }
  u16(): number { const v = this.buf.readUInt16LE(this.pos); this.pos += 2; return v; }
  u32(): number { const v = this.buf.readUInt32LE(this.pos); this.pos += 4; return v; }
  i32(): number { const v = this.buf.readInt32LE(this.pos); this.pos += 4; return v; }
  f32(): number { const v = this.buf.readFloatLE(this.pos); this.pos += 4; return v; }
  f64(): number { const v = this.buf.readDoubleLE(this.pos); this.pos += 8; return v; }
  str(): string {
    const len = this.u32();
    if (this.pos + len > this.buf.length) throw new Error('Invalid attribute string length');
    const s = this.buf.subarray(this.pos, this.pos + len).toString('utf8');
    this.pos += len;
    return s;
  }
  vec2(): [number, number] { return [this.f32(), this.f32()]; }
  vec3(): [number, number, number] { return [this.f32(), this.f32(), this.f32()]; }
  color3(): [number, number, number] { return this.vec3(); }
  udim(): [number, number] { return [this.f32(), this.i32()]; }
  get remaining(): number { return this.buf.length - this.pos; }
  tailBase64(): string { return this.buf.subarray(this.pos).toString('base64'); }
}

export function decodeAttributes(base64: string): DecodedAttributes {
  if (!base64) return { attributes: {}, supported: true };
  try {
    const reader = new Reader(Buffer.from(base64, 'base64'));
    const count = reader.u32();
    if (count > 10000) throw new Error('Suspicious attribute count');
    const attributes: Record<string, AttributeValue> = {};
    for (let i = 0; i < count; i++) {
      const key = reader.str();
      const typeId = reader.u8();
      let value: AttributeValue;
      switch (typeId) {
        case TYPE.String: value = { type: 'string', value: reader.str() }; break;
        case TYPE.Bool: value = { type: 'bool', value: reader.u8() !== 0 }; break;
        case TYPE.Int32: value = { type: 'int32', value: reader.i32() }; break;
        case TYPE.Float32: value = { type: 'float32', value: reader.f32() }; break;
        case TYPE.Float64: value = { type: 'float64', value: reader.f64() }; break;
        case TYPE.UDim: value = { type: 'udim', value: reader.udim() }; break;
        case TYPE.UDim2: value = { type: 'udim2', value: [...reader.udim(), ...reader.udim()] as [number, number, number, number] }; break;
        case TYPE.BrickColor: value = { type: 'brickColor', value: reader.u32() }; break;
        case TYPE.Color3: value = { type: 'color3', value: reader.color3() }; break;
        case TYPE.Vector2: value = { type: 'vector2', value: reader.vec2() }; break;
        case TYPE.Vector3: value = { type: 'vector3', value: reader.vec3() }; break;
        case TYPE.NumberRange: value = { type: 'numberRange', value: reader.vec2() }; break;
        default:
          return {
            attributes,
            supported: false,
            reason: `Attribute "${key}" uses binary type 0x${typeId.toString(16).padStart(2, '0')} which TÜRK STÜDİO cannot decode or rewrite losslessly. Edit it in Roblox Studio.`,
          };
      }
      attributes[key] = value;
    }
    return { attributes, supported: true };
  } catch (err) {
    return { attributes: {}, supported: false, reason: `Could not decode AttributesSerialize: ${err instanceof Error ? err.message : String(err)}` };
  }
}

export function encodeAttributes(attributes: Record<string, AttributeValue>): string {
  const parts: Buffer[] = [];
  const names = Object.keys(attributes).sort();
  if (names.length === 0) return '';
  const header = Buffer.alloc(4);
  header.writeUInt32LE(names.length, 0);
  parts.push(header);
  for (const key of names) {
    const nameBuf = Buffer.from(key, 'utf8');
    const len = Buffer.alloc(4);
    len.writeUInt32LE(nameBuf.length, 0);
    parts.push(len, nameBuf);
    const entry = attributes[key];
    switch (entry.type) {
      case 'string': {
        const val = Buffer.from(entry.value, 'utf8');
        const l = Buffer.alloc(4); l.writeUInt32LE(val.length, 0);
        parts.push(Buffer.from([TYPE.String]), l, val);
        break;
      }
      case 'bool': parts.push(Buffer.from([TYPE.Bool, entry.value ? 1 : 0])); break;
      case 'int32': { const b = Buffer.alloc(4); b.writeInt32LE(entry.value, 0); parts.push(Buffer.from([TYPE.Int32]), b); break; }
      case 'float32': { const b = Buffer.alloc(4); b.writeFloatLE(entry.value, 0); parts.push(Buffer.from([TYPE.Float32]), b); break; }
      case 'float64': { const b = Buffer.alloc(8); b.writeDoubleLE(entry.value, 0); parts.push(Buffer.from([TYPE.Float64]), b); break; }
      case 'udim': {
        const b = Buffer.alloc(8); b.writeFloatLE(entry.value[0], 0); b.writeInt32LE(Math.trunc(entry.value[1]), 4);
        parts.push(Buffer.from([TYPE.UDim]), b); break;
      }
      case 'udim2': {
        const b = Buffer.alloc(16);
        b.writeFloatLE(entry.value[0], 0); b.writeInt32LE(Math.trunc(entry.value[1]), 4);
        b.writeFloatLE(entry.value[2], 8); b.writeInt32LE(Math.trunc(entry.value[3]), 12);
        parts.push(Buffer.from([TYPE.UDim2]), b); break;
      }
      case 'brickColor': { const b = Buffer.alloc(4); b.writeUInt32LE(entry.value >>> 0, 0); parts.push(Buffer.from([TYPE.BrickColor]), b); break; }
      case 'color3':
      case 'vector2':
      case 'vector3':
      case 'numberRange': {
        const nums = entry.value;
        const b = Buffer.alloc(nums.length * 4);
        nums.forEach((v, idx) => b.writeFloatLE(v, idx * 4));
        const id = entry.type === 'color3' ? TYPE.Color3
          : entry.type === 'vector2' ? TYPE.Vector2
          : entry.type === 'numberRange' ? TYPE.NumberRange
          : TYPE.Vector3;
        parts.push(Buffer.from([id]), b);
        break;
      }
      case 'raw':
        throw new Error('Raw attribute entries must be decoded before re-encoding');
    }
  }
  return Buffer.concat(parts).toString('base64');
}

export function isAttributeTypeSupported(typeId: number): boolean {
  return SUPPORTED_TYPES.has(typeId);
}
