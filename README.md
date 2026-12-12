# PixelForge

PixelForge is an offline, CPU-only illustration studio that runs in the browser. You paint on
layered whole-canvas raster images with brushes, an eraser, basic shapes and rectangular
selections, then save to IndexedDB, export a portable project file, or export a PNG.

It is a personal project and an MVP. Everything runs locally: no accounts, no network calls at
runtime, no remote assets, no WebGL.

## Features implemented

- **Painting:** round hard-edged brush and eraser with size 1–200 px, a 12-colour palette and a
  custom colour picker. Strokes are stamped every pixel along the path, so fast moves leave no gaps.
- **Shapes:** rectangle, ellipse and line, outlined at brush width or filled.
- **Selection:** rectangle select (drag), select all (Ctrl+A), deselect (Ctrl+D or Esc or click
  with the Select tool). Painting, erasing and shapes are clipped to the selection; Delete clears it.
- **Layers:** add, delete (at least one must remain), rename, show/hide, reorder, per-layer opacity
  0–100%, and choosing the active layer.
- **Undo / redo:** Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y, with the toolbar buttons. History is bounded to
  the last 50 steps. Opacity slider drags are merged into a single step.
- **Zoom and pan:** zoom in and out from 25% to 1600%; pan with the scrollbars, middle-button drag,
  or Space+drag.
- **Local library:** Save stores the document in IndexedDB. Open, Delete and Reset to samples work
  from the sidebar. Saved work survives reloads.
- **Project files:** Export project writes a `.pixelforge.json` file. Open file loads one and rejects
  invalid files with a specific message (wrong format, unsupported version, bad dimensions, bad
  pixel data, and similar).
- **Image import:** Import image adds a PNG, JPEG, GIF or WebP as a new layer, fitted and centred
  without upscaling.
- **PNG export:** composites visible layers with their opacity and writes an 8-bit RGBA PNG
  encoded by hand, so the exported pixels are exactly the composited values.
- **Examples:** three original synthetic illustrations (Sunset Badge, Geometric Poster, Brush
  Study), seeded on first run and available as files in `examples/`.

## Commands

Requires Node 22 or newer and npm.

```bash
npm ci                    # install exact versions from package-lock.json
npm run dev               # dev server on http://localhost:5203
npm run build             # type-check and production build into dist/
npm run preview           # serve dist/ on http://localhost:5203
npm test                  # Vitest unit and integration tests
npm run test:e2e          # builds, starts preview on 5203, runs Playwright (Chromium)
npm run test:all          # both of the above
npx playwright install chromium   # one-time browser download for the e2e tests
npm run seed              # regenerate examples/*.pixelforge.json from the sample code
```

**Reset:** inside the app, *Reset to samples* (sidebar) replaces every saved project with the
three samples. The database is also reset by deleting the browser's site data for
`localhost:5203`. The e2e tests use a fresh browser profile on every run.

## Verification

Checked by the suites in `tests/` (`npm test` and `npm run test:e2e`):

- **Browser (Playwright, Chromium):** paint, layer opacity (50% pixel value), erase, Ctrl+Z undo,
  Ctrl+Shift+Z redo (exact bytes restored), save, reload, reopen, PNG export pixels; PNG import as a
  layer; filled ellipse, line, undo of the line only; rectangle, fill, marquee selection, Delete clears selection, Escape deselects; zoom buttons
  rescale the canvas, Space+drag pans the viewport without painting; invalid project file message;
  samples open, project export and reset.
- **Unit and integration (Vitest):** RLE and project-file validation, history limits, stroke and
  clear-selection undo, raster blend and fill pixels (including ellipse and line), IndexedDB save,
  reopen, edit and delete, and PNG export decoded back to the composited values.

Covered by code only, not by an automated test yet: Ctrl+Y redo, Ctrl+D deselect, middle-button
pan, JPEG/GIF/WebP import, and reordering layers.

## Offline note

Runtime needs no network. Dependencies are bundled by Vite and the app loads no fonts, scripts or
images from elsewhere. Running `npm ci` requires network access once, to fetch packages.

## Limitations

- Whole-canvas storage. Each layer is a full-size RGBA buffer, so memory grows with canvas size.
  Canvas size is limited to 2048×2048 px and up to 64 layers per project.
- Brushes are hard-edged and opaque. No pressure, smoothing, spacing or stamp shapes.
- Shapes are rasterised on commit and are not editable afterwards.
- Selections are rectangles only. There is no move-selection, lasso or magic wand.
- Image import goes through the browser's canvas, so semi-transparent pixels in imported images can
  lose a little precision.
- No autosave or crash recovery. Save explicitly; unsaved work is lost if the tab closes.
- Undo history is in memory and is not stored with saved projects.
- Opening a file or sample replaces the current canvas. A confirm prompt appears only when there is
  undo history.
- All work runs on the main thread. No Web Worker is used, and no tiled or background rendering exists.

## FEATURES_AND_LIMITS

**Implemented in this MVP:** everything in *Features implemented* above.

**Reserved for future milestones (not implemented, and not blocked by this code):**

- **M1 — Tile-based paint engine:** tile-backed storage, seamless tile rasterisation, pressure,
  smoothing, stamp brushes, symmetry, changed-tile history and tile-level autosave.
- **M2 — Non-destructive compositing:** layer folders, blend modes, masks, clipping groups,
  adjustment layers, feathered selections, gradients, transforms and compositing inspection.
- **M3 — Multi-artboard linked artwork:** several artboards, a reusable artwork library, linked
  instances with overrides, dependency graph with cycle rejection and grouped undo.
- **M4 — Large-document reliability and export:** zoom-dependent preview quality, background tile
  processing with cancellation, memory budgets with eviction, checkpoints, interrupted-save
  recovery, batch export and a performance inspector.

## Project layout

See `ARCHITECTURE.md` for the data model, schema versions and domain logic.

## License

MIT. See `LICENSE`.
