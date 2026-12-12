import { openDB, type IDBPDatabase } from 'idb';
import type { Sample } from '../domain/samples';
import type { Doc, Layer } from '../domain/types';

export const DB_NAME = 'pixelforge';
export const PROJECT_STORE = 'projects';

/**
 * Versioned schema. Each entry upgrades the database from version index to index+1.
 * To change the schema, append a new migration; never edit an existing one.
 */
const MIGRATIONS: Array<(db: IDBPDatabase) => void> = [
  // v1: one record per saved project, keyed by id, indexed by last-saved time.
  (db) => {
    const store = db.createObjectStore(PROJECT_STORE, { keyPath: 'id' });
    store.createIndex('updatedAt', 'updatedAt');
  },
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export interface ProjectRecord {
  id: string;
  name: string;
  updatedAt: number;
  schemaVersion: number;
  width: number;
  height: number;
  activeLayerId: string;
  layers: Layer[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  width: number;
  height: number;
  layerCount: number;
}

export function openDatabase(name = DB_NAME): Promise<IDBPDatabase> {
  return openDB(name, SCHEMA_VERSION, {
    upgrade(db, oldVersion) {
      for (let v = oldVersion; v < MIGRATIONS.length; v++) MIGRATIONS[v](db);
    },
  });
}

export function toRecord(id: string, name: string, doc: Doc, now = Date.now()): ProjectRecord {
  return {
    id,
    name,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
    width: doc.width,
    height: doc.height,
    activeLayerId: doc.activeLayerId,
    layers: doc.layers.map((l) => ({ ...l, pixels: l.pixels.slice() })),
  };
}

export function fromRecord(rec: ProjectRecord): { name: string; doc: Doc } {
  return {
    name: rec.name,
    doc: {
      width: rec.width,
      height: rec.height,
      activeLayerId: rec.activeLayerId,
      layers: rec.layers.map((l) => ({ ...l, pixels: new Uint8ClampedArray(l.pixels) })),
    },
  };
}

function summarise(rec: ProjectRecord): ProjectSummary {
  return {
    id: rec.id,
    name: rec.name,
    updatedAt: rec.updatedAt,
    width: rec.width,
    height: rec.height,
    layerCount: rec.layers.length,
  };
}

export async function saveProject(db: IDBPDatabase, id: string, name: string, doc: Doc): Promise<ProjectSummary> {
  const rec = toRecord(id, name, doc);
  await db.put(PROJECT_STORE, rec);
  return summarise(rec);
}

export async function listProjects(db: IDBPDatabase): Promise<ProjectSummary[]> {
  const all: ProjectRecord[] = await db.getAll(PROJECT_STORE);
  return all.map(summarise).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadProject(db: IDBPDatabase, id: string): Promise<{ name: string; doc: Doc } | undefined> {
  const rec: ProjectRecord | undefined = await db.get(PROJECT_STORE, id);
  return rec ? fromRecord(rec) : undefined;
}

export async function deleteProject(db: IDBPDatabase, id: string): Promise<void> {
  await db.delete(PROJECT_STORE, id);
}

export async function countProjects(db: IDBPDatabase): Promise<number> {
  return db.count(PROJECT_STORE);
}

/** Clears all saved projects and writes the synthetic samples in one transaction. */
export async function resetToSamples(db: IDBPDatabase, samples: Sample[]): Promise<ProjectSummary[]> {
  const tx = db.transaction(PROJECT_STORE, 'readwrite');
  await tx.store.clear();
  const now = Date.now();
  const records = samples.map((s, i) => toRecord(s.slug, s.name, s.doc, now - i));
  for (const rec of records) await tx.store.put(rec);
  await tx.done;
  return records.map(summarise);
}
