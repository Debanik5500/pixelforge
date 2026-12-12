import { describe, expect, it } from 'vitest';
import {
  clipFor,
  compositeLayers,
  createPixels,
  diffBounds,
  drawShape,
  hexToRgba,
  paintRect,
  stampDisc,
} from '../../src/domain/raster';
import type { Doc } from '../../src/domain/types';

const RED: [number, number, number, number] = [255, 0, 0, 255];
const BLUE: [number, number, number, number] = [0, 0, 255, 255];

function setPixels(px: Uint8ClampedArray, w: number, cells: Array<[number, number]>, color: number[]) {
  for (const [x, y] of cells) px.set(color, (y * w + x) * 4);
  return px;
}

describe('paintRect', () => {
  it('fills exactly the requested block', () => {
    const w = 4;
    const h = 3;
    const px = createPixels(w, h);
    paintRect(px, w, clipFor(w, h, null), { x: 1, y: 1, w: 2, h: 2 }, [10, 20, 30, 255], false);
    const expected = setPixels(createPixels(w, h), w, [[1, 1], [2, 1], [1, 2], [2, 2]], [10, 20, 30, 255]);
    expect(px).toEqual(expected);
  });

  it('erase sets alpha to zero only inside the clip', () => {
    const w = 3;
    const h = 1;
    const px = setPixels(createPixels(w, h), w, [[0, 0], [1, 0], [2, 0]], RED);
    paintRect(px, w, clipFor(w, h, { x: 1, y: 0, w: 2, h: 1 }), { x: 0, y: 0, w: 3, h: 1 }, [0, 0, 0, 0], true);
    expect(Array.from(px)).toEqual([255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('stampDisc', () => {
  it('covers the centre pixel and its four neighbours for a radius-1 dot', () => {
    const w = 5;
    const h = 5;
    const px = createPixels(w, h);
    stampDisc(px, w, clipFor(w, h, null), 2.5, 2.5, 1, RED, false);
    const expected = setPixels(createPixels(w, h), w, [[2, 2], [1, 2], [3, 2], [2, 1], [2, 3]], RED);
    expect(px).toEqual(expected);
  });
});

describe('drawShape', () => {
  it('fills a rectangle by pixel centres', () => {
    const w = 5;
    const h = 5;
    const px = createPixels(w, h);
    drawShape(px, w, clipFor(w, h, null), { kind: 'rect', x0: 1, y0: 1, x1: 3, y1: 3, size: 1, fill: true }, BLUE, false);
    const expected = setPixels(createPixels(w, h), w, [[1, 1], [2, 1], [1, 2], [2, 2]], BLUE);
    expect(px).toEqual(expected);
  });

  it('fills an ellipse by pixel centres (3x3 block inside a 3-wide ellipse)', () => {
    const w = 5;
    const h = 5;
    const px = createPixels(w, h);
    drawShape(px, w, clipFor(w, h, null), { kind: 'ellipse', x0: 1, y0: 1, x1: 4, y1: 4, size: 1, fill: true }, BLUE, false);
    // Centre (2.5, 2.5), radii 1.5: the corners of the 3x3 block are inside (0.89 <= 1); the ring outside is not.
    const cells: Array<[number, number]> = [];
    for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) cells.push([x, y]);
    expect(px).toEqual(setPixels(createPixels(w, h), w, cells, BLUE));
  });

  it('strokes a line segment: pixels on the segment are painted, pixels away from it are not', () => {
    const w = 5;
    const h = 5;
    const px = createPixels(w, h);
    drawShape(px, w, clipFor(w, h, null), { kind: 'line', x0: 0.5, y0: 2.5, x1: 4.5, y1: 2.5, size: 1, fill: false }, RED, false);
    const alpha = (x: number, y: number) => px[(y * w + x) * 4 + 3];
    expect(alpha(2, 2)).toBe(255);
    expect(alpha(0, 2)).toBe(255);
    expect(alpha(2, 0)).toBe(0);
    expect(alpha(2, 4)).toBe(0);
  });
});

describe('compositeLayers', () => {
  const doc = (layers: Doc['layers']): Doc => ({ width: 1, height: 1, layers, activeLayerId: layers[0].id });

  it('blends a 50% blue layer over opaque red into (128,0,128)', () => {
    const out = compositeLayers(
      doc([
        { id: 'a', name: 'bottom', visible: true, opacity: 1, pixels: new Uint8ClampedArray(RED) },
        { id: 'b', name: 'top', visible: true, opacity: 0.5, pixels: new Uint8ClampedArray(BLUE) },
      ]),
    );
    expect(Array.from(out)).toEqual([128, 0, 128, 255]);
  });

  it('skips hidden layers and transparent pixels', () => {
    const out = compositeLayers(
      doc([
        { id: 'a', name: 'bottom', visible: true, opacity: 1, pixels: new Uint8ClampedArray(RED) },
        { id: 'b', name: 'hidden', visible: false, opacity: 1, pixels: new Uint8ClampedArray(BLUE) },
        { id: 'c', name: 'clear', visible: true, opacity: 1, pixels: new Uint8ClampedArray([0, 0, 255, 0]) },
      ]),
    );
    expect(Array.from(out)).toEqual(RED);
  });
});

describe('diffBounds and hexToRgba', () => {
  it('returns the smallest rect containing all changed pixels', () => {
    const w = 4;
    const h = 4;
    const a = createPixels(w, h);
    const b = setPixels(setPixels(createPixels(w, h), w, [[1, 2]], RED), w, [[3, 2]], RED);
    expect(diffBounds(a, b, w, h)).toEqual({ x: 1, y: 2, w: 3, h: 1 });
    expect(diffBounds(a, a, w, h)).toBeNull();
  });

  it('parses #rrggbb and rejects anything else', () => {
    expect(hexToRgba('#102030')).toEqual([16, 32, 48, 255]);
    expect(() => hexToRgba('red')).toThrow(/Invalid colour/);
  });
});
