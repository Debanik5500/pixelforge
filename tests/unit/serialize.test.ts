import { describe, expect, it } from 'vitest';
import { newLayer, Studio } from '../../src/domain/studio';
import { decodeRle, encodeRle, parseProjectFile, ProjectFileError, toProjectFile } from '../../src/domain/serialize';
import type { Doc } from '../../src/domain/types';

function sampleDoc(): Doc {
  const bottom = newLayer('Base', 2, 2);
  bottom.pixels.set([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 255, 1, 2, 3, 0]);
  const top = { ...newLayer('Top', 2, 2), opacity: 0.25, visible: false };
  return { width: 2, height: 2, layers: [bottom, top], activeLayerId: top.id };
}

function fileWith(patch: Record<string, unknown>): string {
  return JSON.stringify({ ...JSON.parse(toProjectFile('Demo', sampleDoc())), ...patch });
}

describe('project file format', () => {
  it('round-trips pixels, layer order, flags and the active layer', () => {
    const doc = sampleDoc();
    const loaded = parseProjectFile(toProjectFile('Demo', doc));
    expect(loaded.name).toBe('Demo');
    expect(loaded.doc.width).toBe(2);
    expect(loaded.doc.activeLayerId).toBe(doc.activeLayerId);
    expect(loaded.doc.layers.map((l) => l.id)).toEqual(doc.layers.map((l) => l.id));
    expect(loaded.doc.layers[0].pixels).toEqual(doc.layers[0].pixels);
    expect(loaded.doc.layers[1]).toMatchObject({ visible: false, opacity: 0.25 });
  });

  it('round-trips through the studio without changing composited pixels', () => {
    const studio = new Studio(sampleDoc());
    const before = studio.composite();
    const loaded = parseProjectFile(toProjectFile('Demo', studio.getDoc()));
    expect(new Studio(loaded.doc).composite()).toEqual(before);
  });

  it.each([
    ['not json at all', 'not valid JSON'],
    [JSON.stringify({ format: 'other' }), 'Not a PixelForge project file'],
    [fileWith({ formatVersion: 99 }), 'Unsupported project format version 99'],
    [fileWith({ width: 0 }), 'Invalid canvas size'],
    [fileWith({ layers: [] }), 'between 1 and 64 layers'],
    [fileWith({ activeLayerId: 'missing' }), 'activeLayerId does not match'],
    [fileWith({ width: 3 }), 'does not match the 3×2 canvas'],
  ])('rejects invalid input with a clear message (%#)', (text, message) => {
    expect(() => parseProjectFile(text)).toThrow(ProjectFileError);
    expect(() => parseProjectFile(text)).toThrow(message);
  });

  it('rejects an opacity outside 0..1 and bad pixel encoding', () => {
    const data = JSON.parse(toProjectFile('Demo', sampleDoc()));
    data.layers[0].opacity = 2;
    expect(() => parseProjectFile(JSON.stringify(data))).toThrow(/opacity must be between 0 and 1/);
    data.layers[0].opacity = 1;
    data.layers[0].pixels = '%%%%';
    expect(() => parseProjectFile(JSON.stringify(data))).toThrow(/not valid base64/);
  });
});

describe('RLE pixel encoding', () => {
  it('round-trips runs longer than one 16-bit run and compresses flat areas', () => {
    const w = 300;
    const h = 300;
    const px = new Uint8ClampedArray(w * h * 4);
    px.set([9, 8, 7, 255], 0); // one different pixel at the start
    const bytes = encodeRle(px);
    expect(bytes.length).toBeLessThan(40); // two long runs plus one short run
    expect(decodeRle(bytes, w * h)).toEqual(px);
  });

  it('rejects data that covers too many or too few pixels', () => {
    const bytes = encodeRle(new Uint8ClampedArray([1, 2, 3, 4, 1, 2, 3, 4]));
    expect(decodeRle(bytes, 3)).toBeNull();
    expect(decodeRle(bytes, 5)).toBeNull();
    expect(decodeRle(bytes.subarray(0, 5), 2)).toBeNull();
  });
});

