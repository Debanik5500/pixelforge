import type { Doc, RGBA, Rect } from './types';

/** Half-open pixel bounds [x0, x1) x [y0, y1) that drawing may touch. */
export interface Clip {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type ShapeKind = 'rect' | 'ellipse' | 'line';

export interface ShapeSpec {
  kind: ShapeKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Stroke width in document pixels (outline and line shapes). */
  size: number;
  fill: boolean;
}

export function createPixels(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4);
}

export function hexToRgba(hex: string): RGBA {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) throw new Error(`Invalid colour "${hex}": expected #rrggbb`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

export function rgbaToHex([r, g, b]: RGBA): string {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Clip for drawing: the selection (if any) intersected with the canvas. */
export function clipFor(width: number, height: number, selection: Rect | null): Clip {
  if (!selection) return { x0: 0, y0: 0, x1: width, y1: height };
  return {
    x0: Math.max(0, selection.x),
    y0: Math.max(0, selection.y),
    x1: Math.min(width, selection.x + selection.w),
    y1: Math.min(height, selection.y + selection.h),
  };
}

function writePixel(px: Uint8ClampedArray, w: number, x: number, y: number, color: RGBA, erase: boolean) {
  const i = (y * w + x) * 4;
  if (erase) {
    px[i] = 0;
    px[i + 1] = 0;
    px[i + 2] = 0;
    px[i + 3] = 0;
  } else {
    px[i] = color[0];
    px[i + 1] = color[1];
    px[i + 2] = color[2];
    px[i + 3] = 255;
  }
}

/** Hard-edged round brush stamp. A pixel is covered when its centre lies inside the disc. */
export function stampDisc(
  px: Uint8ClampedArray,
  w: number,
  clip: Clip,
  cx: number,
  cy: number,
  radius: number,
  color: RGBA,
  erase: boolean,
) {
  const r2 = radius * radius;
  const xs = Math.max(clip.x0, Math.floor(cx - radius));
  const xe = Math.min(clip.x1 - 1, Math.ceil(cx + radius));
  const ys = Math.max(clip.y0, Math.floor(cy - radius));
  const ye = Math.min(clip.y1 - 1, Math.ceil(cy + radius));
  for (let y = ys; y <= ye; y++) {
    for (let x = xs; x <= xe; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) writePixel(px, w, x, y, color, erase);
    }
  }
}

/** Stamps discs every ~1 px along the segment so fast pointer moves leave no gaps. */
export function strokeSegment(
  px: Uint8ClampedArray,
  w: number,
  clip: Clip,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size: number,
  color: RGBA,
  erase: boolean,
) {
  const radius = Math.max(0.5, size / 2);
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    stampDisc(px, w, clip, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, color, erase);
  }
}

/** Fills every pixel whose centre lies inside the rect (document coordinates). */
export function paintRect(
  px: Uint8ClampedArray,
  w: number,
  clip: Clip,
  rect: Rect,
  color: RGBA,
  erase: boolean,
) {
  const xs = Math.max(clip.x0, rect.x);
  const xe = Math.min(clip.x1, rect.x + rect.w);
  const ys = Math.max(clip.y0, rect.y);
  const ye = Math.min(clip.y1, rect.y + rect.h);
  for (let y = ys; y < ye; y++) {
    for (let x = xs; x < xe; x++) writePixel(px, w, x, y, color, erase);
  }
}

export function drawShape(
  px: Uint8ClampedArray,
  w: number,
  clip: Clip,
  s: ShapeSpec,
  color: RGBA,
  erase: boolean,
) {
  const minX = Math.min(s.x0, s.x1);
  const maxX = Math.max(s.x0, s.x1);
  const minY = Math.min(s.y0, s.y1);
  const maxY = Math.max(s.y0, s.y1);

  if (s.kind === 'line') {
    strokeSegment(px, w, clip, s.x0, s.y0, s.x1, s.y1, s.size, color, erase);
    return;
  }

  if (s.kind === 'rect') {
    if (s.fill) {
      // Centre-inside test: pixel x is covered when minX <= x + 0.5 <= maxX.
      const rect = {
        x: Math.ceil(minX - 0.5),
        y: Math.ceil(minY - 0.5),
        w: Math.floor(maxX - 0.5) - Math.ceil(minX - 0.5) + 1,
        h: Math.floor(maxY - 0.5) - Math.ceil(minY - 0.5) + 1,
      };
      if (rect.w > 0 && rect.h > 0) paintRect(px, w, clip, rect, color, erase);
      return;
    }
    const corners = [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ];
    polyline(px, w, clip, corners, s.size, color, erase);
    return;
  }

  // ellipse
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = (maxX - minX) / 2;
  const ry = (maxY - minY) / 2;
  if (rx <= 0 || ry <= 0) return;
  if (s.fill) {
    const xs = Math.max(clip.x0, Math.floor(minX));
    const xe = Math.min(clip.x1 - 1, Math.ceil(maxX));
    const ys = Math.max(clip.y0, Math.floor(minY));
    const ye = Math.min(clip.y1 - 1, Math.ceil(maxY));
    for (let y = ys; y <= ye; y++) {
      for (let x = xs; x <= xe; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) writePixel(px, w, x, y, color, erase);
      }
    }
    return;
  }
  // Perimeter sampled at roughly 1 px spacing (Ramanujan perimeter estimate).
  const perim = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(16, Math.ceil(perim));
  const pts: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  polyline(px, w, clip, pts, s.size, color, erase);
}

function polyline(
  px: Uint8ClampedArray,
  w: number,
  clip: Clip,
  pts: number[][],
  size: number,
  color: RGBA,
  erase: boolean,
) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    strokeSegment(px, w, clip, a[0], a[1], b[0], b[1], size, color, erase);
  }
}

/** Composites visible layers bottom-to-top with straight-alpha "source over". */
export function compositeLayers(doc: Pick<Doc, 'width' | 'height' | 'layers'>): Uint8ClampedArray {
  const out = createPixels(doc.width, doc.height);
  for (const layer of doc.layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    const src = layer.pixels;
    for (let i = 0; i < out.length; i += 4) {
      const sa = (src[i + 3] / 255) * layer.opacity;
      if (sa === 0) continue;
      const da = out[i + 3] / 255;
      const oa = sa + da * (1 - sa);
      for (let c = 0; c < 3; c++) {
        out[i + c] = Math.round((src[i + c] * sa + out[i + c] * da * (1 - sa)) / oa);
      }
      out[i + 3] = Math.round(oa * 255);
    }
  }
  return out;
}

/** Copies the pixels of a rect out of a full-width buffer. */
export function extractRect(px: Uint8ClampedArray, w: number, r: Rect): Uint8ClampedArray {
  const out = new Uint8ClampedArray(r.w * r.h * 4);
  for (let y = 0; y < r.h; y++) {
    const srcStart = ((r.y + y) * w + r.x) * 4;
    out.set(px.subarray(srcStart, srcStart + r.w * 4), y * r.w * 4);
  }
  return out;
}

/** Writes a rect-sized buffer (from extractRect) back into a full-width buffer. */
export function writeRect(px: Uint8ClampedArray, w: number, r: Rect, data: Uint8ClampedArray) {
  for (let y = 0; y < r.h; y++) {
    const dstStart = ((r.y + y) * w + r.x) * 4;
    px.set(data.subarray(y * r.w * 4, (y + 1) * r.w * 4), dstStart);
  }
}

/** Smallest rect containing every pixel that differs between two equal-size buffers. */
export function diffBounds(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number): Rect | null {
  const a32 = new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4);
  const b32 = new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (a32[row + x] !== b32[row + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}
