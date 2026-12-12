import type { ShapeKind } from '../domain/raster';

export type Tool = 'brush' | 'eraser' | ShapeKind | 'select';

export const TOOLS: Array<{ id: Tool; label: string; key: string }> = [
  { id: 'brush', label: 'Brush', key: 'B' },
  { id: 'eraser', label: 'Eraser', key: 'E' },
  { id: 'rect', label: 'Rectangle', key: 'R' },
  { id: 'ellipse', label: 'Ellipse', key: 'O' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'select', label: 'Select', key: 'M' },
];

export const PALETTE = [
  '#101018',
  '#ffffff',
  '#e4572e',
  '#f3a712',
  '#f6ec5b',
  '#29bf12',
  '#0f7173',
  '#2e86ab',
  '#3a0ca3',
  '#c77dff',
  '#ff8fab',
  '#8d6e63',
];

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 16;
