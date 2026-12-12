import { useEffect, useState, useSyncExternalStore } from 'react';
import type { IDBPDatabase } from 'idb';
import { Studio, newLayer, validateDimensions } from './domain/studio';
import { encodePng } from './domain/png';
import { parseProjectFile, toProjectFile } from './domain/serialize';
import { buildSamples } from './domain/samples';
import type { Doc } from './domain/types';
import { MAX_DIM, MIN_DIM } from './domain/types';
import {
  countProjects,
  deleteProject,
  listProjects,
  loadProject,
  openDatabase,
  resetToSamples,
  saveProject,
  type ProjectSummary,
} from './persistence/db';
import { CanvasView, type PaintSettings } from './ui/CanvasView';
import { Toolbar } from './ui/Toolbar';
import { LayersPanel } from './ui/LayersPanel';
import { Library } from './ui/Library';
import { downloadBlob, fileStem } from './ui/download';
import { ZOOM_MAX, ZOOM_MIN, type Tool } from './ui/tools';

function blankDoc(width: number, height: number): Doc {
  const layer = newLayer('Layer 1', width, height);
  return { width, height, layers: [layer], activeLayerId: layer.id };
}

/** Picks a zoom that roughly fits the canvas in the workspace, in 25% steps. */
function fitZoom(width: number, height: number): number {
  const z = Math.min((window.innerWidth - 520) / width, (window.innerHeight - 200) / height);
  return Math.min(4, Math.max(0.5, Math.floor(z * 4) / 4));
}

const TOOL_KEYS: Record<string, Tool> = { b: 'brush', e: 'eraser', r: 'rect', o: 'ellipse', l: 'line', m: 'select' };

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function App() {
  const [studio] = useState(() => new Studio(blankDoc(512, 512)));
  const version = useSyncExternalStore(studio.subscribe, studio.getVersion);
  const doc = studio.getDoc();

  const [db, setDb] = useState<IDBPDatabase | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [docName, setDocName] = useState('Untitled');
  const [newSize, setNewSize] = useState({ width: 512, height: 512 });
  const [settings, setSettings] = useState<PaintSettings>({ tool: 'brush', size: 12, color: '#101018', fill: false });
  const [zoom, setZoom] = useState(() => fitZoom(512, 512));
  const [spaceDown, setSpaceDown] = useState(false);
  const [status, setStatus] = useState('');
  const [storageError, setStorageError] = useState<string | null>(null);

  const refresh = async (database: IDBPDatabase | null = db) => {
    if (database) setProjects(await listProjects(database));
  };

  // Open the local database. The first run seeds the synthetic samples.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const database = await openDatabase();
        if ((await countProjects(database)) === 0) await resetToSamples(database, buildSamples());
        if (cancelled) return;
        setDb(database);
        setProjects(await listProjects(database));
      } catch (e) {
        if (!cancelled) setStorageError(`Local storage is unavailable: ${errorText(e)}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.matches('input:not([type=range]):not([type=checkbox]):not([type=color])') || t.isContentEditable);
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && !isTyping(e.target)) {
        if (key === 'z' && !e.shiftKey) { e.preventDefault(); studio.undo(); }
        else if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); studio.redo(); }
        else if (key === 'a') { e.preventDefault(); studio.setSelection({ x: 0, y: 0, w: studio.width, h: studio.height }); }
        else if (key === 'd') { e.preventDefault(); studio.setSelection(null); }
        return;
      }
      if (mod || isTyping(e.target)) return;
      if (e.key === ' ') {
        e.preventDefault();
        setSpaceDown(true);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (studio.clearSelection()) setStatus('Cleared the selection');
      } else if (e.key === 'Escape') {
        studio.setSelection(null);
      } else if (TOOL_KEYS[key]) {
        setSettings((s) => ({ ...s, tool: TOOL_KEYS[key] }));
      } else if (e.key === '[' || e.key === ']') {
        setSettings((s) => ({ ...s, size: Math.min(200, Math.max(1, s.size + (e.key === ']' ? 2 : -2))) }));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpaceDown(false);
    };
    const onBlur = () => setSpaceDown(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [studio]);

  const guard = async (fn: () => Promise<void> | void) => {
    try {
      await fn();
    } catch (e) {
      setStatus(`Error: ${errorText(e)}`);
    }
  };

  const confirmReplace = () =>
    studio.history.undoCount === 0 || window.confirm('Replace the current canvas? Unsaved changes will be lost.');

  const openDoc = (d: Doc, name: string, id: string | null) => {
    studio.replaceDoc(d);
    setDocName(name);
    setCurrentId(id);
    setZoom(fitZoom(d.width, d.height));
  };

  const save = () =>
    guard(async () => {
      if (!db) throw new Error('Local storage is unavailable');
      const id = currentId ?? globalThis.crypto.randomUUID();
      const name = docName.trim() || 'Untitled';
      await saveProject(db, id, name, studio.getDoc());
      setCurrentId(id);
      setDocName(name);
      await refresh();
      setStatus(`Saved "${name}" in this browser`);
    });

  const open = (id: string) =>
    guard(async () => {
      if (!db) throw new Error('Local storage is unavailable');
      if (!confirmReplace()) return;
      const found = await loadProject(db, id);
      if (!found) {
        await refresh();
        throw new Error('That project no longer exists');
      }
      openDoc(found.doc, found.name, id);
      setStatus(`Opened "${found.name}"`);
    });

  const remove = (id: string) =>
    guard(async () => {
      if (!db) return;
      await deleteProject(db, id);
      if (id === currentId) setCurrentId(null);
      await refresh();
      setStatus('Deleted the saved project');
    });

  const reset = () =>
    guard(async () => {
      if (!db) return;
      if (!window.confirm('Replace all saved projects with the samples?')) return;
      await resetToSamples(db, buildSamples());
      setCurrentId(null);
      await refresh();
      setStatus('Saved projects were reset to the samples');
    });

  const createNew = () =>
    guard(() => {
      const { width, height } = newSize;
      validateDimensions(width, height);
      if (!confirmReplace()) return;
      openDoc(blankDoc(width, height), 'Untitled', null);
      setStatus(`New ${width}×${height} canvas`);
    });

  const importProject = (file: File) =>
    guard(async () => {
      const parsed = parseProjectFile(await file.text());
      if (!confirmReplace()) return;
      openDoc(parsed.doc, parsed.name, null);
      setStatus(`Opened ${file.name}`);
    });

  const importImage = (file: File) =>
    guard(async () => {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = studio.width;
      canvas.height = studio.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      // Fit inside the canvas without upscaling, centred.
      const scale = Math.min(1, studio.width / bitmap.width, studio.height / bitmap.height);
      const w = Math.round(bitmap.width * scale);
      const h = Math.round(bitmap.height * scale);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(bitmap, Math.round((studio.width - w) / 2), Math.round((studio.height - h) / 2), w, h);
      bitmap.close();
      const pixels = ctx.getImageData(0, 0, studio.width, studio.height).data;
      studio.addLayer(pixels, `Image: ${file.name}`.slice(0, 60));
      setStatus(`Imported ${file.name} as a new layer`);
    });

  const exportJson = () =>
    guard(() => {
      const name = docName.trim() || 'Untitled';
      downloadBlob(`${fileStem(name)}.pixelforge.json`, new Blob([toProjectFile(name, studio.getDoc())], { type: 'application/json' }));
      setStatus('Downloaded the project file');
    });

  const exportPng = () =>
    guard(async () => {
      const name = docName.trim() || 'Untitled';
      const bytes = await encodePng(studio.width, studio.height, studio.composite());
      downloadBlob(`${fileStem(name)}.png`, new Blob([bytes as BlobPart], { type: 'image/png' }));
      setStatus('Downloaded the PNG');
    });

  const sel = studio.getSelection();
  const activeName = studio.activeLayer().name;

  return (
    <div className="app">
      <header className="topbar">
        <h1>PixelForge</h1>
        <div className="file-bar">
          <input
            type="text"
            aria-label="Project name"
            value={docName}
            maxLength={120}
            onChange={(e) => setDocName(e.target.value)}
          />
          <button type="button" onClick={save} disabled={!db}>
            Save
          </button>
          <label className="file-button">
            Open file
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Open project file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importProject(f);
                e.target.value = '';
              }}
            />
          </label>
          <label className="file-button">
            Import image
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              aria-label="Import image as layer"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importImage(f);
                e.target.value = '';
              }}
            />
          </label>
          <button type="button" onClick={exportJson}>
            Export project
          </button>
          <button type="button" onClick={exportPng}>
            Export PNG
          </button>
        </div>
        <div className="new-bar">
          <label className="inline">
            W
            <input
              type="number"
              min={MIN_DIM}
              max={MAX_DIM}
              value={newSize.width}
              aria-label="New canvas width"
              onChange={(e) => setNewSize((s) => ({ ...s, width: Number(e.target.value) }))}
            />
          </label>
          <label className="inline">
            H
            <input
              type="number"
              min={MIN_DIM}
              max={MAX_DIM}
              value={newSize.height}
              aria-label="New canvas height"
              onChange={(e) => setNewSize((s) => ({ ...s, height: Number(e.target.value) }))}
            />
          </label>
          <button type="button" onClick={createNew}>
            New canvas
          </button>
        </div>
      </header>

      {storageError && (
        <p className="banner error" role="alert">
          {storageError}
        </p>
      )}

      <Toolbar
        settings={settings}
        onSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
        onTool={(tool) => setSettings((s) => ({ ...s, tool }))}
        canUndo={studio.history.undoCount > 0}
        canRedo={studio.history.redoCount > 0}
        onUndo={() => studio.undo()}
        onRedo={() => studio.redo()}
        zoom={zoom}
        onZoom={(z) => setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)))}
      />

      <div className="workspace">
        <main className="canvas-area">
          <CanvasView
            studio={studio}
            version={version}
            settings={settings}
            zoom={zoom}
            spaceDown={spaceDown}
            onStatus={setStatus}
          />
        </main>
        <aside className="sidebar">
          <LayersPanel studio={studio} />
          <Library
            projects={projects}
            currentId={currentId}
            available={!!db}
            onOpen={open}
            onDelete={remove}
            onReset={reset}
          />
        </aside>
      </div>

      <footer className="statusbar">
        <span role="status" aria-live="polite" data-testid="status">
          {status}
        </span>
        <span className="muted">
          {doc.width}×{doc.height}px · {doc.layers.length} layers · active “{activeName}” · {studio.history.undoCount} undo
          steps · selection {sel ? `${sel.w}×${sel.h}` : 'none'}
        </span>
      </footer>
    </div>
  );
}

