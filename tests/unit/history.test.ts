import { describe, expect, it } from 'vitest';
import { History, type StructureEntry } from '../../src/domain/history';

const entry = (n: number): StructureEntry => ({
  kind: 'structure',
  before: { layers: [], activeLayerId: `before-${n}` },
  after: { layers: [], activeLayerId: `after-${n}` },
});

describe('History', () => {
  it('drops the oldest entries beyond its limit', () => {
    const h = new History(3);
    for (let i = 0; i < 5; i++) h.push(entry(i));
    expect(h.undoCount).toBe(3);
    expect(h.popUndo()).toMatchObject({ before: { activeLayerId: 'before-4' } });
  });

  it('clears the redo branch on a new push', () => {
    const h = new History(10);
    h.push(entry(1));
    h.popUndo();
    expect(h.redoCount).toBe(1);
    h.push(entry(2));
    expect(h.redoCount).toBe(0);
  });

  it('merges only the newest entry with the same key', () => {
    const h = new History(10);
    h.push({ ...entry(1), key: 'opacity:a' });
    expect(h.tryMerge('opacity:b', { layers: [], activeLayerId: 'x' })).toBe(false);
    expect(h.tryMerge('opacity:a', { layers: [], activeLayerId: 'merged' })).toBe(true);
    expect(h.popUndo()).toMatchObject({ after: { activeLayerId: 'merged' } });
  });
});
