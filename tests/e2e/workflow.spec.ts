import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { encodePng } from '../../src/domain/png';

const CANVAS_SIZE = 64;
const SCREENSHOT_DIR = new URL('../../docs/screenshots/', import.meta.url).pathname;

/** Converts a document pixel coordinate to a viewport point on the drawing canvas. */
async function toScreen(canvas: Locator, x: number, y: number) {
  const box = await canvas.boundingBox();
  if (!box) throw new Error('drawing canvas is not visible');
  return { x: box.x + (x * box.width) / CANVAS_SIZE, y: box.y + (y * box.height) / CANVAS_SIZE };
}

/** Drags a straight stroke in document coordinates. */
async function dragStroke(page: Page, from: [number, number], to: [number, number]) {
  const canvas = page.getByTestId('drawing-canvas');
  const a = await toScreen(canvas, from[0], from[1]);
  const b = await toScreen(canvas, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
}

/** Exports the current composite as PNG and returns decoded RGBA pixels. */
async function exportPixels(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export PNG' }).click(),
  ]);
  const png = PNG.sync.read(readFileSync(await download.path()));
  const pixel = (x: number, y: number) => Array.from(png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 4));
  return { width: png.width, height: png.height, data: Buffer.from(png.data), pixel };
}

test.beforeEach(async ({ page }) => {
  // Confirm dialogs (replace canvas / reset samples) are part of the workflow under test.
  page.on('dialog', (d) => d.accept());
});

test('paint, layer opacity, erase, undo, save, reload, reopen and export PNG', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('library-item')).toHaveCount(3);

  // New 64x64 canvas.
  await page.getByLabel('New canvas width').fill(String(CANVAS_SIZE));
  await page.getByLabel('New canvas height').fill(String(CANVAS_SIZE));
  await page.getByRole('button', { name: 'New canvas' }).click();
  await expect(page.getByText('64×64px · 1 layers')).toBeVisible();

  // Red brush stroke on layer 1.
  await page.getByLabel('Brush size').fill('8');
  await page.getByRole('button', { name: 'Colour #e4572e' }).click();
  await dragStroke(page, [10, 10], [50, 10]);

  // Second layer with a blue stroke, at 50% opacity.
  await page.getByRole('button', { name: '+ Layer' }).click();
  await page.getByRole('button', { name: 'Colour #2e86ab' }).click();
  await dragStroke(page, [10, 40], [50, 40]);
  await page.getByLabel('Opacity of Layer 2').fill('50');
  await expect(page.getByLabel('Opacity of Layer 2')).toHaveValue('50');

  await page.screenshot({ path: `${SCREENSHOT_DIR}/workflow-layers.png` });

  // Erase part of the blue stroke, then undo the erase with the keyboard.
  await page.getByRole('button', { name: 'Eraser' }).click();
  await dragStroke(page, [20, 40], [30, 40]);
  let png = await exportPixels(page);
  expect(png.pixel(25, 40)).toEqual([0, 0, 0, 0]);

  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  png = await exportPixels(page);
  expect(png.pixel(25, 40)).toEqual([46, 134, 171, 128]);

  // Erase a different span so the final state contains a hole.
  await dragStroke(page, [30, 40], [36, 40]);

  // Save under a name.
  await page.getByLabel('Project name').fill('Test Art');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(4);
  await expect(page.getByTestId('library-item').filter({ hasText: 'Test Art' })).toBeVisible();

  // Pre-reload export: red stroke opaque, blue at 50%, erased hole transparent.
  const before = await exportPixels(page);
  expect(before.width).toBe(CANVAS_SIZE);
  expect(before.pixel(30, 10)).toEqual([228, 87, 46, 255]);
  expect(before.pixel(40, 40)).toEqual([46, 134, 171, 128]);
  expect(before.pixel(25, 40)).toEqual([46, 134, 171, 128]);
  expect(before.pixel(33, 40)).toEqual([0, 0, 0, 0]);

  // Reload the browser and reopen the saved project from IndexedDB.
  await page.reload();
  await expect(page.getByTestId('library-item')).toHaveCount(4);
  await page.getByTestId('library-item').filter({ hasText: 'Test Art' }).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('64×64px · 2 layers')).toBeVisible();
  await expect(page.getByLabel('Opacity of Layer 2')).toHaveValue('50');

  const after = await exportPixels(page);
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
  expect(Buffer.compare(after.data, before.data)).toBe(0);

  // Delete the saved copy.
  await page.getByRole('button', { name: 'Delete saved Test Art' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(3);
});

test('imports a local PNG as a new layer and exports it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await page.getByLabel('New canvas width').fill(String(CANVAS_SIZE));
  await page.getByLabel('New canvas height').fill(String(CANVAS_SIZE));
  await page.getByRole('button', { name: 'New canvas' }).click();

  // A generated 4x4 solid green PNG, built with the app's own encoder.
  const rgba = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < rgba.length; i += 4) rgba.set([0, 200, 0, 255], i);
  const bytes = await encodePng(4, 4, rgba);
  await page.getByLabel('Import image as layer').setInputFiles({ name: 'green.png', mimeType: 'image/png', buffer: Buffer.from(bytes) });
  await expect(page.getByText('64×64px · 2 layers')).toBeVisible();

  const png = await exportPixels(page);
  expect(png.pixel(32, 32)).toEqual([0, 200, 0, 255]);
  expect(png.pixel(0, 0)).toEqual([0, 0, 0, 0]);
});

test('rejects an invalid project file with a clear message', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await page.getByLabel('Open project file').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'something-else' })),
  });
  await expect(page.getByTestId('status')).toContainText('Not a PixelForge project file');
});

test('opens a sample, exports the project file, and resets samples', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('library-item').filter({ hasText: 'Sunset Badge' }).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('512×512px · 5 layers')).toBeVisible();
  await page.screenshot({ path: `${SCREENSHOT_DIR}/sample-sunset-badge.png` });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export project' }).click(),
  ]);
  const saved = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(saved.format).toBe('pixelforge-project');
  expect(saved.layers).toHaveLength(5);
  expect(saved.width).toBe(512);

  await page.getByTestId('library-item').filter({ hasText: 'Brush Study' }).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('480×320px · 3 layers')).toBeVisible();
  await page.screenshot({ path: `${SCREENSHOT_DIR}/sample-brush-study.png` });

  // Reset replaces the saved projects with the three samples.
  await page.getByRole('button', { name: 'Reset to samples' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(3);
});

test('draws filled rectangles, clears a selection with Delete and deselects with Escape', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await page.getByLabel('New canvas width').fill(String(CANVAS_SIZE));
  await page.getByLabel('New canvas height').fill(String(CANVAS_SIZE));
  await page.getByRole('button', { name: 'New canvas' }).click();
  await expect(page.getByText('64×64px · 1 layers')).toBeVisible();

  // Two filled blue rectangles, one on each side of the canvas.
  await page.getByRole('button', { name: 'Colour #2e86ab' }).click();
  await page.getByTitle('Rectangle (R)').click();
  await page.getByLabel('Fill shape').check();
  await dragStroke(page, [4, 50], [24, 60]);
  await dragStroke(page, [40, 50], [56, 60]);

  // Marquee over the left rectangle only, then Delete clears inside the selection.
  await page.getByTitle('Select (M)').click();
  await dragStroke(page, [0, 44], [30, 64]);
  await expect(page.getByTestId('selection')).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('status')).toContainText('Cleared the selection');

  let png = await exportPixels(page);
  expect(png.pixel(10, 55)).toEqual([0, 0, 0, 0]);
  expect(png.pixel(48, 55)).toEqual([46, 134, 171, 255]);

  // Escape removes the selection; the right rectangle is untouched by a later Delete.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('selection')).toHaveCount(0);
  await page.keyboard.press('Delete');
  png = await exportPixels(page);
  expect(png.pixel(48, 55)).toEqual([46, 134, 171, 255]);
});

test('redo re-applies an undone stroke with exactly the same pixels', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await page.getByLabel('New canvas width').fill(String(CANVAS_SIZE));
  await page.getByLabel('New canvas height').fill(String(CANVAS_SIZE));
  await page.getByRole('button', { name: 'New canvas' }).click();
  await page.getByLabel('Brush size').fill('8');
  await page.getByRole('button', { name: 'Colour #e4572e' }).click();
  await dragStroke(page, [10, 10], [50, 10]);
  const painted = await exportPixels(page);
  expect(painted.pixel(30, 10)).toEqual([228, 87, 46, 255]);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
  expect((await exportPixels(page)).pixel(30, 10)).toEqual([0, 0, 0, 0]);

  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeDisabled();
  const redone = await exportPixels(page);
  expect(Buffer.compare(redone.data, painted.data)).toBe(0);
});

test('zoom buttons rescale the canvas, space-drag pans the viewport and never paints', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await page.getByLabel('New canvas width').fill(String(CANVAS_SIZE));
  await page.getByLabel('New canvas height').fill(String(CANVAS_SIZE));
  await page.getByRole('button', { name: 'New canvas' }).click();
  await page.getByLabel('Brush size').fill('8');
  await page.getByRole('button', { name: 'Colour #e4572e' }).click();
  await dragStroke(page, [10, 10], [50, 10]);
  const before = await exportPixels(page);

  const canvas = page.getByTestId('drawing-canvas');
  const widthBefore = (await canvas.boundingBox())!.width;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const widthIn = (await canvas.boundingBox())!.width;
  expect(widthIn).toBeGreaterThan(widthBefore);
  // Zoom in to the maximum (1600%) so the 64px canvas overflows the viewport on both axes.
  const zoomIn = page.getByRole('button', { name: 'Zoom in' });
  while (await zoomIn.isEnabled()) await zoomIn.click();
  expect(await page.getByLabel('Zoom level').textContent()).toBe('1600%');

  const viewport = page.getByTestId('viewport');
  const overflows = await viewport.evaluate((v) => v.scrollWidth > v.clientWidth && v.scrollHeight > v.clientHeight);
  expect(overflows).toBe(true);
  const scrollBefore = await viewport.evaluate((v) => [v.scrollLeft, v.scrollTop]);

  // Hold Space and drag the viewport: it scrolls opposite to the pointer.
  const box = (await viewport.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.keyboard.down(' ');
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 60, cy - 40, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up(' ');
  const scrollAfter = await viewport.evaluate((v) => [v.scrollLeft, v.scrollTop]);
  expect(scrollAfter[0]).toBeGreaterThan(scrollBefore[0]);
  expect(scrollAfter[1]).toBeGreaterThan(scrollBefore[1]);

  // Panning must not paint: the composite is byte-identical.
  const after = await exportPixels(page);
  expect(Buffer.compare(after.data, before.data)).toBe(0);

  // Zoom out shrinks the canvas again.
  const widthAtMax = (await canvas.boundingBox())!.width;
  await page.getByRole('button', { name: 'Zoom out' }).click();
  expect((await canvas.boundingBox())!.width).toBeLessThan(widthAtMax);
});

test('draws a filled ellipse and a line, then undoes only the line', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('library-item')).toHaveCount(3);
  await page.getByLabel('New canvas width').fill(String(CANVAS_SIZE));
  await page.getByLabel('New canvas height').fill(String(CANVAS_SIZE));
  await page.getByRole('button', { name: 'New canvas' }).click();
  await page.getByLabel('Brush size').fill('8');

  // Filled blue ellipse centred at (16,16) with radius 12.
  await page.getByRole('button', { name: 'Colour #2e86ab' }).click();
  await page.getByTitle('Ellipse (O)').click();
  await page.getByLabel('Fill shape').check();
  await dragStroke(page, [4, 4], [28, 28]);

  // Red line along y=50 from x=36 to x=60, width 8.
  await page.getByRole('button', { name: 'Colour #e4572e' }).click();
  await page.getByTitle('Line (L)').click();
  await dragStroke(page, [36, 50], [60, 50]);

  let png = await exportPixels(page);
  expect(png.pixel(16, 16)).toEqual([46, 134, 171, 255]);
  expect(png.pixel(4, 4)).toEqual([0, 0, 0, 0]);
  expect(png.pixel(48, 50)).toEqual([228, 87, 46, 255]);
  expect(png.pixel(48, 40)).toEqual([0, 0, 0, 0]);

  // Undo removes the line only; the ellipse stays.
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  png = await exportPixels(page);
  expect(png.pixel(48, 50)).toEqual([0, 0, 0, 0]);
  expect(png.pixel(16, 16)).toEqual([46, 134, 171, 255]);
});
