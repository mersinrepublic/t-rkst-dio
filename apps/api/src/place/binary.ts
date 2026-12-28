import { createHash } from 'node:crypto';
import { AppError } from '../errors.js';

/** Official Roblox binary place file magic header (33 bytes). */
export const RBXL_MAGIC = Buffer.from('<roblox!\x89\xff\r\n\x1a\n', 'latin1');
export const RBXLX_ROOT_MARKER = '<roblox';

export type PlaceFileFormat = 'rbxlx' | 'rbxl';

export interface DetectedPlaceFile {
  format: PlaceFileFormat;
  size: number;
  sha256: string;
  buffer: Buffer;
}

export function detectPlaceFile(buffer: Buffer, maxBytes: number): DetectedPlaceFile {
  if (buffer.length === 0) throw new AppError('VALIDATION_ERROR', 'Empty place file');
  if (buffer.length > maxBytes) {
    throw new AppError('VALIDATION_ERROR', `Place file exceeds the Roblox Assets API limit of ${Math.round(maxBytes / 1024 / 1024)} MB`);
  }
  const sha256 = createHash('sha256').update(buffer).digest('hex');

  if (buffer.subarray(0, RBXL_MAGIC.length).equals(RBXL_MAGIC)) {
    return { format: 'rbxl', size: buffer.length, sha256, buffer };
  }
  const head = buffer.subarray(0, 256).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (head.startsWith(RBXLX_ROOT_MARKER) || head.startsWith('<?xml')) {
    return { format: 'rbxlx', size: buffer.length, sha256, buffer };
  }
  throw new AppError(
    'UNSUPPORTED_FORMAT',
    'Unrecognized file. TÜRK STÜDİO accepts genuine .rbxlx (XML) and .rbxl (binary) place files exported from Roblox Studio. Binary .rbxl files support unmodified passthrough publishing only; import .rbxlx to edit instances.',
    415,
  );
}

