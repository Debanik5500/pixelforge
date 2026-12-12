import type { Layer, Rect } from './types';

/** Pixel change inside one layer, limited to the changed rect. */
export interface PixelEntry {
  kind: 'pixels';
  layerId: string;
  rect: Rect;
  before: Uint8ClampedArray;
  after: Uint8ClampedArray;
}

/**
 * Layer-structure change (add, delete, reorder, opacity, visibility, active layer).
 * Layer objects are treated as immutable apart from their pixel buffers, so
 * snapshots hold references only. Pixel buffers are restored by PixelEntry.
 */
export interface StructureEntry {
  kind: 'structure';
  before: LayerSnapshot;
  after: LayerSnapshot;
  /** Consecutive entries with the same key (e.g. slider drags) can be merged. */
  key?: string;
}

export interface LayerSnapshot {
  layers: Layer[];
  activeLayerId: string;
}

export type HistoryEntry = PixelEntry | StructureEntry;

/** Bounded undo/redo stack. Pushing a new entry discards the redo branch. */
export class History {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];

  constructor(readonly limit = 50) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('History limit must be a positive integer');
  }

  push(entry: HistoryEntry) {
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Folds a new snapshot into the newest undo entry when it has the same key. */
  tryMerge(key: string, after: LayerSnapshot): boolean {
    const top = this.undoStack[this.undoStack.length - 1];
    if (!top || top.kind !== 'structure' || top.key !== key) return false;
    top.after = after;
    this.redoStack = [];
    return true;
  }

  popUndo(): HistoryEntry | undefined {
    const e = this.undoStack.pop();
    if (e) this.redoStack.push(e);
    return e;
  }

  popRedo(): HistoryEntry | undefined {
    const e = this.redoStack.pop();
    if (e) this.undoStack.push(e);
    return e;
  }

  get undoCount() {
    return this.undoStack.length;
  }

  get redoCount() {
    return this.redoStack.length;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }
}
