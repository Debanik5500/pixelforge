import { History, type HistoryEntry, type LayerSnapshot } from './history';
import {
  clipFor,
  compositeLayers,
  diffBounds,
  drawShape,
  extractRect,
  paintRect,
  strokeSegment,
  writeRect,
  type Clip,
  type ShapeSpec,
} from './raster';
import {
  MAX_DIM,
  MIN_DIM,
  type Doc,
  type Layer,
  type RGBA,
  type Rect,
} from './types';

export const HISTORY_LIMIT = 50;

export interface Point {
  x: number;
  y: number;
}

export interface Brush {
  size: number;
  color: RGBA;
  erase: boolean;
}

/** One pointer gesture on one layer. `base` is the layer before the gesture. */
export interface Edit {
  layerId: string;
  base: Uint8ClampedArray;
}

export function validateDimensions(width: number, height: number) {
  for (const [name, v] of [['width', width], ['height', height]] as const) {
    if (!Number.isInteger(v) || v < MIN_DIM || v > MAX_DIM) {
      throw new RangeError(`${name} must be a whole number from ${MIN_DIM} to ${MAX_DIM}`);
    }
  }
}

export function newLayer(name: string, width: number, height: number, pixels?: Uint8ClampedArray): Layer {
  return {
    id: globalThis.crypto.randomUUID(),
    name,
    visible: true,
    opacity: 1,
    pixels: pixels ?? new Uint8ClampedArray(width * height * 4),
  };
}

/** Editing model for one document. All mutations go through this class so history stays consistent. */
export class Studio {
  private doc: Doc;
  readonly history = new History(HISTORY_LIMIT);
  private selectionRect: Rect | null = null;
  private version = 0;
  private listeners = new Set<() => void>();

  constructor(doc: Doc) {
    this.doc = doc;
  }

  getDoc(): Doc {
    return this.doc;
  }

  /** Arrow form so it can be passed to useSyncExternalStore unbound. */
  getVersion = (): number => this.version;

  getSelection(): Rect | null {
    return this.selectionRect;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private notify() {
    this.version++;
    for (const l of this.listeners) l();
  }

  get width() {
    return this.doc.width;
  }

  get height() {
    return this.doc.height;
  }

  activeLayer(): Layer {
    const layer = this.doc.layers.find((l) => l.id === this.doc.activeLayerId);
    if (!layer) throw new Error('Active layer is missing');
    return layer;
  }

  private layerById(id: string): Layer {
    const layer = this.doc.layers.find((l) => l.id === id);
    if (!layer) throw new Error(`Layer ${id} not found`);
    return layer;
  }

  private clip(): Clip {
    return clipFor(this.doc.width, this.doc.height, this.selectionRect);
  }

  /** Replaces the whole document (new, open, import). Clears history and selection. */
  replaceDoc(doc: Doc) {
    this.doc = doc;
    this.history.clear();
    this.selectionRect = null;
    this.notify();
  }

  /** Selections are view state, not undoable history. */
  setSelection(rect: Rect | null) {
    if (rect) {
      const x0 = Math.max(0, Math.floor(rect.x));
      const y0 = Math.max(0, Math.floor(rect.y));
      const x1 = Math.min(this.doc.width, Math.ceil(rect.x + rect.w));
      const y1 = Math.min(this.doc.height, Math.ceil(rect.y + rect.h));
      rect = x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
    }
    this.selectionRect = rect;
    this.notify();
  }

  // ---- Pixel gestures -------------------------------------------------------

  beginEdit(): Edit {
    const layer = this.activeLayer();
    return { layerId: layer.id, base: layer.pixels.slice() };
  }

  /** Draws one stroke segment into the layer (brush or eraser). */
  stroke(edit: Edit, from: Point, to: Point, brush: Brush) {
    const layer = this.layerById(edit.layerId);
    strokeSegment(layer.pixels, this.doc.width, this.clip(), from.x, from.y, to.x, to.y, brush.size, brush.color, brush.erase);
    this.notify();
  }

  /** Redraws a shape from the gesture's base pixels, so dragging previews stay exact. */
  previewShape(edit: Edit, spec: ShapeSpec, color: RGBA) {
    const layer = this.layerById(edit.layerId);
    layer.pixels.set(edit.base);
    drawShape(layer.pixels, this.doc.width, this.clip(), spec, color, false);
    this.notify();
  }

  /** Records the gesture as one undo step, sized to the changed rect. Returns false when nothing changed. */
  endEdit(edit: Edit): boolean {
    const layer = this.layerById(edit.layerId);
    const w = this.doc.width;
    const rect = diffBounds(edit.base, layer.pixels, w, this.doc.height);
    if (!rect) {
      this.notify();
      return false;
    }
    this.history.push({
      kind: 'pixels',
      layerId: layer.id,
      rect,
      before: extractRect(edit.base, w, rect),
      after: extractRect(layer.pixels, w, rect),
    });
    this.notify();
    return true;
  }

  cancelEdit(edit: Edit) {
    this.layerById(edit.layerId).pixels.set(edit.base);
    this.notify();
  }

  /** Clears the selected area of the active layer. */
  clearSelection(): boolean {
    if (!this.selectionRect) return false;
    const edit = this.beginEdit();
    const layer = this.layerById(edit.layerId);
    paintRect(layer.pixels, this.doc.width, this.clip(), this.selectionRect, [0, 0, 0, 0], true);
    return this.endEdit(edit);
  }

  // ---- Layer structure ------------------------------------------------------

  private snapshot(): LayerSnapshot {
    return { layers: [...this.doc.layers], activeLayerId: this.doc.activeLayerId };
  }

  private commitStructure(before: LayerSnapshot, key?: string) {
    this.history.push({ kind: 'structure', before, after: this.snapshot(), key });
    this.notify();
  }

  addLayer(pixels?: Uint8ClampedArray, name?: string): string {
    const before = this.snapshot();
    const layer = newLayer(name ?? `Layer ${this.doc.layers.length + 1}`, this.doc.width, this.doc.height, pixels);
    const idx = this.doc.layers.findIndex((l) => l.id === this.doc.activeLayerId);
    const layers = [...this.doc.layers];
    layers.splice(idx + 1, 0, layer);
    this.doc = { ...this.doc, layers, activeLayerId: layer.id };
    this.commitStructure(before);
    return layer.id;
  }

  deleteLayer(id: string) {
    if (this.doc.layers.length <= 1) throw new Error('A document needs at least one layer');
    const before = this.snapshot();
    const idx = this.doc.layers.findIndex((l) => l.id === id);
    if (idx < 0) throw new Error(`Layer ${id} not found`);
    const layers = this.doc.layers.filter((l) => l.id !== id);
    const neighbour = layers[Math.min(idx, layers.length - 1)] ?? layers[0];
    const activeLayerId = this.doc.activeLayerId === id ? neighbour.id : this.doc.activeLayerId;
    this.doc = { ...this.doc, layers, activeLayerId };
    this.commitStructure(before);
  }

  /** delta -1 moves the layer down (toward the bottom of the stack), +1 up. */
  moveLayer(id: string, delta: -1 | 1) {
    const idx = this.doc.layers.findIndex((l) => l.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= this.doc.layers.length) return;
    const before = this.snapshot();
    const layers = [...this.doc.layers];
    [layers[idx], layers[target]] = [layers[target], layers[idx]];
    this.doc = { ...this.doc, layers };
    this.commitStructure(before);
  }

  /**
   * Changes name, visibility or opacity. Pass a key (e.g. `opacity:<id>`) so
   * slider drags collapse into one undo step.
   */
  updateLayer(id: string, patch: Partial<Pick<Layer, 'name' | 'visible' | 'opacity'>>, key?: string) {
    if (patch.opacity !== undefined && !(patch.opacity >= 0 && patch.opacity <= 1)) {
      throw new RangeError('opacity must be between 0 and 1');
    }
    const before = this.snapshot();
    const layers = this.doc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l));
    this.doc = { ...this.doc, layers };
    const after = this.snapshot();
    if (key && this.history.tryMerge(key, after)) {
      this.notify();
      return;
    }
    this.history.push({ kind: 'structure', before, after, key });
    this.notify();
  }

  setActiveLayer(id: string) {
    this.layerById(id);
    this.doc = { ...this.doc, activeLayerId: id };
    this.notify();
  }

  // ---- History --------------------------------------------------------------

  undo(): boolean {
    const entry = this.history.popUndo();
    if (!entry) return false;
    this.applyEntry(entry, 'before');
    this.notify();
    return true;
  }

  redo(): boolean {
    const entry = this.history.popRedo();
    if (!entry) return false;
    this.applyEntry(entry, 'after');
    this.notify();
    return true;
  }

  private applyEntry(entry: HistoryEntry, which: 'before' | 'after') {
    if (entry.kind === 'pixels') {
      const layer = this.doc.layers.find((l) => l.id === entry.layerId);
      if (layer) writeRect(layer.pixels, this.doc.width, entry.rect, which === 'before' ? entry.before : entry.after);
      return;
    }
    const snap = entry[which];
    this.doc = { ...this.doc, layers: [...snap.layers], activeLayerId: snap.activeLayerId };
  }

  // ---- Output ---------------------------------------------------------------

  composite(): Uint8ClampedArray {
    return compositeLayers(this.doc);
  }
}
