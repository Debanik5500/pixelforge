import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { encodePng } from '../../src/domain/png';
import { compositeLayers, drawShape, clipFor } from '../../src/domain/raster';
import { buildSamples } from '../../src/domain/samples';
import { parseProjectFile } from '../../src/domain/serialize';
import { Studio, newLayer } from '../../src/domain/studio';

const root = join(import.meta.dirname, '..', '..');

describe('PNG export bytes', () => {
  it('decodes to exactly the composited pixel values', async () => {
    const w = 3;
    const h = 2;
    const base = newLayer('base', w, h);
    base.pixels.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0, 0, 0, 0, 0, 255, 255, 255, 128]);
    const top = { ...newLayer('top', w, h), opacity: 0.5 };
    drawShape(top.pixels, w, clipFor(w, h, null), { kind: 'rect', x0: 0, y0: 0, x1: 1, y1: 1, size: 1, fill: true }, [0, 0, 255, 255], false);
    const composite = compositeLayers({ width: w, height: h, layers: [base, top] });

    const bytes = await encodePng(w, h, composite);
    expect(Array.from(bytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const decoded = PNG.sync.read(Buffer.from(bytes));
    expect(decoded.width).toBe(w);
    expect(decoded.height).toBe(h);
    expect(new Uint8Array(decoded.data)).toEqual(new Uint8Array(composite));
    // Spot checks against hand-computed values: 50% blue over opaque red -> (128,0,128,255).
    expect(Array.from(decoded.data.subarray(0, 4))).toEqual([128, 0, 128, 255]);
  });

  it('rejects a buffer that does not match the dimensions', async () => {
    await expect(encodePng(2, 2, new Uint8ClampedArray(4))).rejects.toThrow(/does not match/);
  });
});

describe('example project files', () => {
  const files = readdirSync(join(root, 'examples')).filter((f) => f.endsWith('.pixelforge.json'));

  it('match the synthetic sample generator in composited output', () => {
    const samples = buildSamples();
    expect(files.length).toBe(samples.length);
    for (const sample of samples) {
      const text = readFileSync(join(root, 'examples', `${sample.slug}.pixelforge.json`), 'utf8');
      const loaded = parseProjectFile(text);
      expect(loaded.name).toBe(sample.name);
      expect(new Studio(loaded.doc).composite()).toEqual(new Studio(sample.doc).composite());
    }
  });

  it('contain layered, editable content with non-trivial pixels', () => {
    for (const f of files) {
      const loaded = parseProjectFile(readFileSync(join(root, 'examples', f), 'utf8'));
      expect(loaded.doc.layers.length).toBeGreaterThanOrEqual(3);
      const composite = compositeLayers(loaded.doc);
      let opaque = 0;
      for (let i = 3; i < composite.length; i += 4) if (composite[i] === 255) opaque++;
      expect(opaque).toBeGreaterThan(0);
    }
  });
});

