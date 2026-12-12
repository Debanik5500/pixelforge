# PixelForge architecture

## Layers of the code

```
src/domain/        pure TypeScript, no DOM except the PNG/CompressionStream and ImageData edges
  types.ts         Doc, Layer, Rect, RGBA; size limits
  raster.ts        pixel buffers: brush stamps, shapes, rect fill, compositing, diff, rect copy
  history.ts       bounded undo/redo stack with two entry kinds
  studio.ts        Studio: the only mutator of a document; owns history and selection
  serialize.ts     project file format v1, base64 pixel encoding, validation
  png.ts           hand-written PNG encoder (RGBA8, filter 0, zlib via CompressionStream)
  samples.ts       three original synthetic documents built with the raster functions
src/persistence/db.ts   IndexedDB via idb: versioned schema, record conversion, CRUD, reset
src/ui/                 React components. They call Studio and never touch pixels directly
  CanvasView.tsx        pointer gestures -> Studio.stroke / previewShape / endEdit
  Toolbar.tsx, LayersPanel.tsx, Library.tsx, tools.ts, download.ts
src/App.tsx             wiring: DB lifecycle, file actions, keyboard shortcuts, status
```

The UI subscribes to `Studio` through `useSyncExternalStore`. Every mutation bumps a version
counter and notifies listeners, so the canvas and panels redraw from the single source of truth.

## Data model

```ts
Doc   { width, height, layers: Layer[] /* index 0 = bottom */, activeLayerId }
Layer { id, name, visible, opacity /* 0..1 */, pixels: Uint8ClampedArray /* w*h*4, straight RGBA */ }
```

- Layer objects are immutable apart from `pixels`. Property changes create a new object with the
  same pixel buffer. Snapshots can therefore hold references instead of copies.
- Dimensions are integers from 1 to 2048. A document has 1 to 64 layers (file load enforces the
  same limit).

## Compositing

`compositeLayers` walks layers bottom to top. For each visible layer with opacity > 0 it applies
straight-alpha source-over:

```
sa = (src.a / 255) * opacity
oa = sa + da * (1 - sa)
c  = (src.c * sa + dst.c * da * (1 - sa)) / oa      (rounded)
a  = round(oa * 255)
```

Worked fixture (tested): opaque red under 50% blue gives (128, 0, 128, 255).

## Drawing semantics

- Brush and shapes write opaque colour. The eraser writes (0, 0, 0, 0), so erased pixels are fully
  zeroed.
- A stroke is a sequence of disc stamps, one about every pixel. A pixel is covered when its centre is
  within the radius of the stamp centre. The output is deterministic and has no anti-aliasing.
- The rectangle fill covers pixels whose centre lies in the rectangle. The ellipse fill covers
  pixels whose centre satisfies the ellipse equation. Outlines and lines are polylines of stamps.
- The selection is a clip. Every stamp and fill is intersected with the clip before writing.

## Undo / redo

Each pointer gesture starts with `beginEdit`, which copies the active layer (`base`). Previews during
a drag restore `base` and then redraw, so they never accumulate. On `endEdit`, `diffBounds` finds the
changed rectangle. The history entry stores only that rectangle, before and after. Gestures that
change nothing create no entry.

Structural changes (add, delete, move, visibility, opacity, name) store two `LayerSnapshot`s of layer
references. Consecutive changes with the same key (`opacity:<id>`, `name:<id>`) merge into one entry.

History is bounded to 50 entries. A new push clears the redo branch. Replacing the document (open,
new, import) clears history.

Known cost: `beginEdit` copies the layer (about 16 MB for a 2048² layer), and `endEdit` scans the whole
layer. This is acceptable for the whole-canvas MVP and is what a tile-backed design would replace.

## Persistence

### IndexedDB (database `pixelforge`)

| Schema version | Migration | Change |
|---|---|---|
| 1 | `MIGRATIONS[0]` | Create object store `projects` (keyPath `id`) with index `updatedAt` |

`SCHEMA_VERSION` equals the number of migrations. `openDatabase` runs each migration from the
stored version up to the current one. Migrations are append-only: an existing entry is never edited.

Record shape (`ProjectRecord`, schemaVersion 1): `id, name, updatedAt, schemaVersion, width, height,
activeLayerId, layers[{id, name, visible, opacity, pixels: Uint8ClampedArray}]`. Structured clone
stores the typed arrays directly.

`resetToSamples` clears the store and writes the three sample records in one transaction, with fixed
ids (`sunset-badge`, `geometric-poster`, `brush-study`). On first run, the app seeds the samples when the
store is empty.

### Project file (`.pixelforge.json`, formatVersion 1)

```json
{ "format": "pixelforge-project", "formatVersion": 1, "pixelEncoding": "rle-rgba8", "name": "...",
  "width": 512, "height": 512, "activeLayerId": "...",
  "layers": [{ "id", "name", "visible", "opacity", "pixels": "<base64 of RLE bytes>" }] }
```

Pixel encoding `rle-rgba8`: each run is 6 bytes, a big-endian uint16 (run length minus 1, so up to 65536
pixels) followed by r, g, b, a. It is lossless, synchronous, and small for flat-colour art. The sample
files are about 10–30 KB each. Worst case (noise) is 1.5× the raw size. Decoding rejects any run that
overshoots the canvas, and any total that does not equal w×h.

`parseProjectFile` checks, in order: JSON syntax, format tag, version, pixel encoding, name (1–120
characters), dimensions, layer count (1–64), each layer's id (unique), name, visible, opacity range,
base64 validity, RLE validity against w×h, and activeLayerId membership. Each failure throws `ProjectFileError`
with a message that names the layer or field. The UI shows that message.

## Export

- PNG: `compositeLayers` gives RGBA. `encodePng` writes the signature, IHDR (8-bit, colour type 6), one
  IDAT (zlib deflate of filter-0 scanlines, via `CompressionStream('deflate')`) and IEND, with CRC-32 on
  each chunk. The bytes are not passed through a canvas, so no premultiplication loss.
- Project: `toProjectFile`, downloaded as a Blob.

## Tests

| Layer | Files | What they check |
|---|---|---|
| Unit (Vitest) | `tests/unit/raster.test.ts`, `history.test.ts`, `studio.test.ts`, `serialize.test.ts` | Exact small pixel buffers, compositing fixture, bounded history, merge rules, undo/redo byte equality, selection clip, layer undo, project validation messages |
| Integration (Vitest) | `tests/integration/db.test.ts` | Real IndexedDB API via fake-indexeddb: schema creation, durable save and reopen, edit, delete, reset to samples |
| Integration (Vitest) | `tests/integration/export.test.ts` | PNG bytes decoded with pngjs equal the composite, with hand-computed spot checks; example files match the generator |
| Browser (Playwright, Chromium) | `tests/e2e/workflow.spec.ts` | Paint, opacity, erase, undo via keyboard, save, reload, reopen, export pixel comparison, delete; PNG import; invalid file message; sample open, project export, reset |

Screenshots from the e2e run are in `docs/screenshots/`.
