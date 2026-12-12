import { validateDimensions } from './studio';
import type { Doc, Layer } from './types';

export const PROJECT_FORMAT = 'pixelforge-project';
export const PROJECT_FORMAT_VERSION = 1;
export const PIXEL_ENCODING = 'rle-rgba8';
export const MAX_LAYERS = 64;
const MAX_RUN = 65536;

export class ProjectFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectFileError';
  }
}

export interface LoadedProject {
  name: string;
  doc: Doc;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(text: string): Uint8Array | null {
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * Lossless run-length encoding of RGBA pixels. Each run is 6 bytes:
 * uint16 big-endian (run length - 1), then r, g, b, a. Synchronous, and it shrinks
 * the flat colour areas that synthetic and hand-drawn art mostly consists of.
 */
export function encodeRle(px: Uint8ClampedArray): Uint8Array {
  const n = px.length >> 2;
  const out = new Uint8Array(n * 6);
  const same = (i: number, j: number) =>
    px[i * 4] === px[j * 4] && px[i * 4 + 1] === px[j * 4 + 1] && px[i * 4 + 2] === px[j * 4 + 2] && px[i * 4 + 3] === px[j * 4 + 3];
  let o = 0;
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && j - i < MAX_RUN && same(i, j)) j++;
    const len = j - i - 1;
    out[o++] = len >> 8;
    out[o++] = len & 255;
    out.set(px.subarray(i * 4, i * 4 + 4), o);
    o += 4;
    i = j;
  }
  return out.slice(0, o);
}

/** Returns null when the data is malformed or does not cover exactly `pixelCount` pixels. */
export function decodeRle(bytes: Uint8Array, pixelCount: number): Uint8ClampedArray | null {
  if (bytes.length % 6 !== 0) return null;
  const out = new Uint8ClampedArray(pixelCount * 4);
  let pixel = 0;
  for (let r = 0; r < bytes.length; r += 6) {
    const count = ((bytes[r] << 8) | bytes[r + 1]) + 1;
    if (pixel + count > pixelCount) return null;
    for (let k = 0; k < count; k++) out.set(bytes.subarray(r + 2, r + 6), (pixel + k) * 4);
    pixel += count;
  }
  return pixel === pixelCount ? out : null;
}

/** Serialises a document to the portable JSON project file (pixels as base64 of RLE RGBA). */
export function toProjectFile(name: string, doc: Doc): string {
  return JSON.stringify({
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_FORMAT_VERSION,
    pixelEncoding: PIXEL_ENCODING,
    name,
    width: doc.width,
    height: doc.height,
    activeLayerId: doc.activeLayerId,
    layers: doc.layers.map((l) => ({
      id: l.id,
      name: l.name,
      visible: l.visible,
      opacity: l.opacity,
      pixels: bytesToBase64(encodeRle(l.pixels)),
    })),
  });
}

/** Parses and validates a project file. Throws ProjectFileError with a user-facing message. */
export function parseProjectFile(text: string): LoadedProject {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new ProjectFileError(`File is not valid JSON (${(e as Error).message})`);
  }
  if (!data || typeof data !== 'object' || data.format !== PROJECT_FORMAT) {
    throw new ProjectFileError('Not a PixelForge project file (missing "format": "pixelforge-project")');
  }
  if (data.formatVersion !== PROJECT_FORMAT_VERSION) {
    throw new ProjectFileError(
      `Unsupported project format version ${String(data.formatVersion)}; this app reads version ${PROJECT_FORMAT_VERSION}`,
    );
  }
  if (data.pixelEncoding !== PIXEL_ENCODING) {
    throw new ProjectFileError(`Unsupported pixel encoding ${String(data.pixelEncoding)}; expected ${PIXEL_ENCODING}`);
  }
  const name = data.name;
  if (typeof name !== 'string' || name.trim().length === 0 || name.length > 120) {
    throw new ProjectFileError('Project name must be text between 1 and 120 characters');
  }
  try {
    validateDimensions(data.width, data.height);
  } catch (e) {
    throw new ProjectFileError(`Invalid canvas size: ${(e as Error).message}`);
  }
  const { width, height } = data as { width: number; height: number };
  if (!Array.isArray(data.layers) || data.layers.length < 1 || data.layers.length > MAX_LAYERS) {
    throw new ProjectFileError(`Project must contain between 1 and ${MAX_LAYERS} layers`);
  }

  const ids = new Set<string>();
  const layers: Layer[] = data.layers.map((raw: any, index: number) => {
    const label = `layer ${index + 1}`;
    if (!raw || typeof raw !== 'object') throw new ProjectFileError(`Invalid ${label}: expected an object`);
    if (typeof raw.id !== 'string' || raw.id.length === 0) throw new ProjectFileError(`Invalid ${label}: missing id`);
    if (ids.has(raw.id)) throw new ProjectFileError(`Duplicate layer id "${raw.id}"`);
    ids.add(raw.id);
    if (typeof raw.name !== 'string') throw new ProjectFileError(`Invalid ${label}: name must be text`);
    if (typeof raw.visible !== 'boolean') throw new ProjectFileError(`Layer "${raw.name}": visible must be true or false`);
    if (typeof raw.opacity !== 'number' || !(raw.opacity >= 0 && raw.opacity <= 1)) {
      throw new ProjectFileError(`Layer "${raw.name}": opacity must be between 0 and 1`);
    }
    if (typeof raw.pixels !== 'string') throw new ProjectFileError(`Layer "${raw.name}": pixel data is missing`);
    const bytes = base64ToBytes(raw.pixels);
    if (!bytes) throw new ProjectFileError(`Layer "${raw.name}": pixel data is not valid base64`);
    const pixels = decodeRle(bytes, width * height);
    if (!pixels) {
      throw new ProjectFileError(`Layer "${raw.name}": pixel data is corrupt or does not match the ${width}×${height} canvas`);
    }
    return { id: raw.id, name: raw.name, visible: raw.visible, opacity: raw.opacity, pixels };
  });

  if (typeof data.activeLayerId !== 'string' || !ids.has(data.activeLayerId)) {
    throw new ProjectFileError('activeLayerId does not match any layer');
  }
  return {
    name: name.trim(),
    doc: { width, height, layers, activeLayerId: data.activeLayerId },
  };
}
