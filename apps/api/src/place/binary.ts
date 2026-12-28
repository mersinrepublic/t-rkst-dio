import { createHash } from 'node:crypto';
import { AppError } from '../errors.js';
import { RBXL_MAGIC } from './binaryParser.js';

export { RBXL_MAGIC } from './binaryParser.js';
export const RBXLX_ROOT_MARKER = '<roblox';

export type PlaceFileFormat = 'rbxlx' | 'rbxl' | 'rbxmx' | 'rbxm';

export interface DetectedPlaceFile {
  format: PlaceFileFormat;
  size: number;
  sha256: string;
  buffer: Buffer;
}

/** Distinguishes place files (.rbxl/.rbxlx) from model files (.rbxm/.rbxmx) using the filename when available. */
export function detectPlaceFile(buffer: Buffer, maxBytes: number, filename?: string): DetectedPlaceFile {
  if (buffer.length === 0) throw new AppError('VALIDATION_ERROR', 'Empty place file');
  if (buffer.length > maxBytes) {
    throw new AppError('VALIDATION_ERROR', `Place file exceeds the Roblox Assets API limit of ${Math.round(maxBytes / 1024 / 1024)} MB`);
  }
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const name = (filename ?? '').toLowerCase();

  if (buffer.subarray(0, RBXL_MAGIC.length).equals(RBXL_MAGIC)) {
    const format: PlaceFileFormat = name.endsWith('.rbxm') ? 'rbxm' : 'rbxl';
    return { format, size: buffer.length, sha256, buffer };
  }
  const head = buffer.subarray(0, 256).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (head.startsWith(RBXLX_ROOT_MARKER) || head.startsWith('<?xml')) {
    const format: PlaceFileFormat = name.endsWith('.rbxmx') ? 'rbxmx' : 'rbxlx';
    return { format, size: buffer.length, sha256, buffer };
  }
  throw new AppError(
    'UNSUPPORTED_FORMAT',
    'Unrecognized file. TÜRK STÜDİO accepts genuine Roblox Studio exports: .rbxl, .rbxlx, .rbxm and .rbxmx. Binary files are decoded into an editable XML tree.',
    415,
  );
}
