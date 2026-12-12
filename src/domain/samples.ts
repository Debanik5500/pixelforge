import { clipFor, createPixels, drawShape, paintRect, strokeSegment, type Clip } from './raster';
import type { Doc, Layer, RGBA } from './types';

/**
 * Original synthetic illustrations, generated in code with the same raster
 * functions the editor uses. Layer ids are fixed so regenerated example files
 * stay stable.
 */

type Painter = (px: Uint8ClampedArray, w: number, clip: Clip) => void;

function layer(id: string, name: string, w: number, h: number, paint: Painter, opacity = 1): Layer {
  const pixels = createPixels(w, h);
  paint(pixels, w, clipFor(w, h, null));
  return { id, name, visible: true, opacity, pixels };
}

function lerp(a: number, b: number, t: number) {
  return Math.round(a + (b - a) * t);
}

function sunsetBadge(): Doc {
  const w = 512;
  const h = 512;
  const sky = layer('sunset-sky', 'Sky', w, h, (px, pw, clip) => {
    for (let y = 0; y < h; y++) {
      const t = y / (h - 1);
      const c: RGBA = [lerp(255, 120, t), lerp(190, 70, t), lerp(120, 160, t), 255];
      paintRect(px, pw, clip, { x: 0, y, w, h: 1 }, c, false);
    }
  });
  const sun = layer('sunset-sun', 'Sun', w, h, (px, pw, clip) => {
    drawShape(px, pw, clip, { kind: 'ellipse', x0: 146, y0: 190, x1: 366, y1: 410, size: 1, fill: true }, [255, 235, 140, 255], false);
  });
  const rays = layer('sunset-rays', 'Rays', w, h, (px, pw, clip) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x0 = 256 + Math.cos(a) * 128;
      const y0 = 300 + Math.sin(a) * 128;
      const x1 = 256 + Math.cos(a) * 188;
      const y1 = 300 + Math.sin(a) * 188;
      strokeSegment(px, pw, clip, x0, y0, x1, y1, 8, [255, 240, 200, 255], false);
    }
  }, 0.9);
  const hills = layer('sunset-hills', 'Hills', w, h, (px, pw, clip) => {
    drawShape(px, pw, clip, { kind: 'ellipse', x0: 16, y0: 330, x1: 496, y1: 590, size: 1, fill: true }, [40, 60, 90, 255], false);
    drawShape(px, pw, clip, { kind: 'ellipse', x0: -100, y0: 380, x1: 320, y1: 620, size: 1, fill: true }, [30, 45, 75, 255], false);
  });
  const ring = layer('sunset-ring', 'Ring', w, h, (px, pw, clip) => {
    drawShape(px, pw, clip, { kind: 'ellipse', x0: 56, y0: 56, x1: 456, y1: 456, size: 14, fill: false }, [255, 255, 255, 255], false);
  }, 0.6);
  return {
    width: w,
    height: h,
    layers: [sky, sun, rays, hills, ring],
    activeLayerId: 'sunset-rays',
  };
}

function geometricPoster(): Doc {
  const w = 640;
  const h = 480;
  const paper = layer('poster-paper', 'Paper', w, h, (px, pw, clip) => {
    paintRect(px, pw, clip, { x: 0, y: 0, w, h }, [245, 240, 230, 255], false);
  });
  const blocks = layer('poster-blocks', 'Blocks', w, h, (px, pw, clip) => {
    paintRect(px, pw, clip, { x: 40, y: 40, w: 260, h: 220 }, [30, 110, 180, 255], false);
    paintRect(px, pw, clip, { x: 260, y: 180, w: 340, h: 260 }, [230, 90, 70, 255], false);
  }, 0.85);
  const disc = layer('poster-disc', 'Disc', w, h, (px, pw, clip) => {
    drawShape(px, pw, clip, { kind: 'ellipse', x0: 300, y0: 40, x1: 540, y1: 280, size: 1, fill: true }, [250, 200, 40, 255], false);
  });
  const frame = layer('poster-frame', 'Frame', w, h, (px, pw, clip) => {
    drawShape(px, pw, clip, { kind: 'rect', x0: 20, y0: 20, x1: 620, y1: 460, size: 8, fill: false }, [20, 20, 30, 255], false);
  });
  const lines = layer('poster-lines', 'Diagonals', w, h, (px, pw, clip) => {
    drawShape(px, pw, clip, { kind: 'line', x0: 40, y0: 460, x1: 600, y1: 300, size: 5, fill: false }, [20, 20, 30, 255], false);
    drawShape(px, pw, clip, { kind: 'line', x0: 60, y0: 300, x1: 280, y1: 40, size: 5, fill: false }, [20, 20, 30, 255], false);
  }, 0.8);
  return {
    width: w,
    height: h,
    layers: [paper, blocks, disc, frame, lines],
    activeLayerId: 'poster-lines',
  };
}

function brushStudy(): Doc {
  const w = 480;
  const h = 320;
  const paper = layer('brush-paper', 'Paper', w, h, (px, pw, clip) => {
    paintRect(px, pw, clip, { x: 0, y: 0, w, h }, [250, 250, 246, 255], false);
  });
  const strokes = layer('brush-strokes', 'Wave strokes', w, h, (px, pw, clip) => {
    let prev: [number, number] | null = null;
    for (let x = 20; x <= 460; x += 2) {
      const y = 160 + Math.sin((x - 20) / 45) * 70;
      if (prev) strokeSegment(px, pw, clip, prev[0], prev[1], x, y, 4 + ((x - 20) / 440) * 14, [40, 90, 200, 255], false);
      prev = [x, y];
    }
    // A rectangular eraser pass through the strokes.
    paintRect(px, pw, clip, { x: 200, y: 200, w: 80, h: 60 }, [0, 0, 0, 0], true);
  });
  const dots = layer('brush-dots', 'Stamps', w, h, (px, pw, clip) => {
    for (const [x, y, size, color] of [
      [90, 90, 40, [240, 120, 60, 255]],
      [240, 70, 24, [60, 170, 120, 255]],
      [380, 90, 56, [230, 190, 60, 255]],
    ] as const) {
      strokeSegment(px, pw, clip, x, y, x + 0.5, y + 0.5, size, color, false);
    }
  }, 0.7);
  return {
    width: w,
    height: h,
    layers: [paper, strokes, dots],
    activeLayerId: 'brush-strokes',
  };
}

export interface Sample {
  /** Stable slug used for example file names and record ids. */
  slug: string;
  name: string;
  doc: Doc;
}

export function buildSamples(): Sample[] {
  return [
    { slug: 'sunset-badge', name: 'Sunset Badge', doc: sunsetBadge() },
    { slug: 'geometric-poster', name: 'Geometric Poster', doc: geometricPoster() },
    { slug: 'brush-study', name: 'Brush Study', doc: brushStudy() },
  ];
}
