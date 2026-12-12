/** RGBA colour, 0-255 per channel. Stored straight (non-premultiplied). */
export type RGBA = readonly [number, number, number, number];

/** Integer rectangle in document pixels: x/y top-left, w/h size. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  /** 0..1 */
  opacity: number;
  /** width * height * 4 bytes, row-major RGBA. */
  pixels: Uint8ClampedArray;
}

export interface Doc {
  width: number;
  height: number;
  /** Index 0 is the bottom layer. */
  layers: Layer[];
  activeLayerId: string;
}

export const MIN_DIM = 1;
export const MAX_DIM = 2048;
