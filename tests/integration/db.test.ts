import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  SCHEMA_VERSION,
  countProjects,
  deleteProject,
  listProjects,
  loadProject,
  openDatabase,
  resetToSamples,
  saveProject,
} from '../../src/persistence/db';
import { buildSamples } from '../../src/domain/samples';
import { Studio, newLayer } from '../../src/domain/studio';
import type { Doc } from '../../src/domain/types';

function freshName() {
  return `pixelforge-test-${randomUUID()}`;
}

function paintedDoc(): Doc {
  const layer = newLayer('Ink', 4, 4);
  layer.pixels.set([200, 30, 30, 255], 0);
  return { width: 4, height: 4, layers: [layer], activeLayerId: layer.id };
}

describe('IndexedDB persistence', () => {
  it('creates the versioned schema on first open', async () => {
    const name = freshName();
    const db = await openDatabase(name);
    expect(db.version).toBe(SCHEMA_VERSION);
    expect(db.objectStoreNames.contains('projects')).toBe(true);
    db.close();
  });

  it('saves, reopens, edits and deletes a project durably', async () => {
    const name = freshName();
    const id = randomUUID();
    let db = await openDatabase(name);
    const doc = paintedDoc();
    await saveProject(db, id, 'Ink test', doc);
    db.close();

    // Reopen the same database to prove the data is on disk, not in memory.
    db = await openDatabase(name);
    const loaded = await loadProject(db, id);
    expect(loaded?.name).toBe('Ink test');
    expect(loaded?.doc.layers[0].pixels).toEqual(doc.layers[0].pixels);

    const edited = paintedDoc();
    edited.layers[0].pixels.set([0, 0, 0, 255], 4);
    await saveProject(db, id, 'Ink test v2', edited);
    expect((await listProjects(db)).map((p) => p.name)).toEqual(['Ink test v2']);
    expect((await loadProject(db, id))?.doc.layers[0].pixels[4]).toBe(0);

    await deleteProject(db, id);
    expect(await loadProject(db, id)).toBeUndefined();
    expect(await countProjects(db)).toBe(0);
    db.close();
  });

  it('reset replaces everything with the samples', async () => {
    const db = await openDatabase(freshName());
    await saveProject(db, 'user-project', 'Mine', paintedDoc());
    const summaries = await resetToSamples(db, buildSamples());
    expect(summaries.map((s) => s.id).sort()).toEqual(['brush-study', 'geometric-poster', 'sunset-badge']);
    expect(await loadProject(db, 'user-project')).toBeUndefined();
    const sunset = await loadProject(db, 'sunset-badge');
    expect(sunset?.doc.layers.length).toBe(5);
    expect(new Studio(sunset!.doc).composite()).toEqual(new Studio(buildSamples()[0].doc).composite());
    db.close();
  });
});
