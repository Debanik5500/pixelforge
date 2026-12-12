import { describe, expect, it } from 'vitest';
import { Studio, newLayer, HISTORY_LIMIT, type Brush } from '../../src/domain/studio';
import type { Doc } from '../../src/domain/types';

const RED: [number, number, number, number] = [255, 0, 0, 255];
const CLEAR = [0, 0, 0, 0];
const brush: Brush = { size: 1, color: RED, erase: false };

function pixel(s: Studio, x: number, y: number): number[] {
  const i = (y * s.width + x) * 4;
  return Array.from(s.activeLayer().pixels.subarray(i, i + 4));
}

function makeStudio(w = 4, h = 4) {
  const layer = newLayer('Layer 1', w, h);
  const doc: Doc = { width: w, height: h, layers: [layer], activeLayerId: layer.id };
  return new Studio(doc);
}

/** Draws a horizontal stroke across row y, as one undoable gesture. */
function strokeRow(s: Studio, y: number) {
  const edit = s.beginEdit();
  s.stroke(edit, { x: 0.5, y: y + 0.5 }, { x: s.width - 0.5, y: y + 0.5 }, brush);
  return s.endEdit(edit);
}

describe('Studio pixel edits', () => {
  it('records a stroke as one undo step that restores exact bytes', () => {
    const s = makeStudio();
    const before = s.activeLayer().pixels.slice();
    expect(strokeRow(s, 0)).toBe(true);
    const painted = s.activeLayer().pixels.slice();
    expect(Array.from(painted.subarray(0, 16))).toEqual([...RED, ...RED, ...RED, ...RED]);

    expect(s.undo()).toBe(true);
    expect(s.activeLayer().pixels).toEqual(before);
    expect(s.redo()).toBe(true);
    expect(s.activeLayer().pixels).toEqual(painted);
  });

  it('does not record a gesture that changed nothing', () => {
    const s = makeStudio();
    const edit = s.beginEdit();
    expect(s.endEdit(edit)).toBe(false);
    expect(s.history.undoCount).toBe(0);
  });

  it('confines painting to the selection', () => {
    const s = makeStudio();
    s.setSelection({ x: 0, y: 0, w: 2, h: 4 });
    strokeRow(s, 1);
    expect(pixel(s, 0, 1)).toEqual(RED);
    expect(pixel(s, 1, 1)).toEqual(RED);
    expect(pixel(s, 2, 1)).toEqual(CLEAR);
    expect(pixel(s, 3, 1)).toEqual(CLEAR);
  });

  it('clearSelection erases only the selected area and can be undone', () => {
    const s = makeStudio();
    strokeRow(s, 0);
    const full = s.activeLayer().pixels.slice();
    s.setSelection({ x: 1, y: 0, w: 2, h: 1 });
    expect(s.clearSelection()).toBe(true);
    expect(pixel(s, 0, 0)).toEqual(RED);
    expect(pixel(s, 1, 0)).toEqual(CLEAR);
    expect(pixel(s, 2, 0)).toEqual(CLEAR);
    expect(pixel(s, 3, 0)).toEqual(RED);
    s.undo();
    expect(s.activeLayer().pixels).toEqual(full);
  });

  it('shape previews are replaced, not stacked, on each move', () => {
    const s = makeStudio(6, 6);
    const edit = s.beginEdit();
    const spec = { kind: 'rect' as const, x0: 0, y0: 0, x1: 2, y1: 2, size: 1, fill: true };
    s.previewShape(edit, spec, RED);
    s.previewShape(edit, { ...spec, x1: 4, y1: 4 }, RED);
    s.endEdit(edit);
    const px = s.activeLayer().pixels;
    let painted = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] === 255) painted++;
    expect(painted).toBe(4 * 4);
  });
});

describe('Studio layers and history', () => {
  it('undoes and redoes layer addition and deletion', () => {
    const s = makeStudio();
    s.addLayer();
    expect(s.getDoc().layers).toHaveLength(2);
    s.undo();
    expect(s.getDoc().layers).toHaveLength(1);
    s.redo();
    expect(s.getDoc().layers).toHaveLength(2);
    s.deleteLayer(s.getDoc().layers[0].id);
    expect(s.getDoc().layers).toHaveLength(1);
    s.undo();
    expect(s.getDoc().layers).toHaveLength(2);
  });

  it('keeps at least one layer', () => {
    const s = makeStudio();
    expect(() => s.deleteLayer(s.activeLayer().id)).toThrow(/at least one layer/);
  });

  it('merges opacity slider drags into one undo step', () => {
    const s = makeStudio();
    const id = s.activeLayer().id;
    s.updateLayer(id, { opacity: 0.9 }, `opacity:${id}`);
    s.updateLayer(id, { opacity: 0.5 }, `opacity:${id}`);
    s.updateLayer(id, { opacity: 0.2 }, `opacity:${id}`);
    expect(s.history.undoCount).toBe(1);
    s.undo();
    expect(s.activeLayer().opacity).toBe(1);
    s.redo();
    expect(s.activeLayer().opacity).toBe(0.2);
  });

  it('rejects opacity outside 0..1', () => {
    const s = makeStudio();
    expect(() => s.updateLayer(s.activeLayer().id, { opacity: 1.5 })).toThrow(RangeError);
  });

  it('bounds undo history', () => {
    const s = makeStudio();
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) s.updateLayer(s.activeLayer().id, { visible: i % 2 === 0 });
    expect(s.history.undoCount).toBe(HISTORY_LIMIT);
  });
});
