import { useEffect, useRef } from 'react';
import type { Studio, Edit, Point, Brush } from '../domain/studio';
import type { ShapeSpec } from '../domain/raster';
import { hexToRgba } from '../domain/raster';
import type { Tool } from './tools';

export interface PaintSettings {
  tool: Tool;
  size: number;
  color: string;
  fill: boolean;
}

interface Gesture {
  kind: 'paint' | 'shape' | 'select' | 'pan';
  edit?: Edit;
  brush?: Brush;
  shapeKind?: ShapeSpec['kind'];
  start: Point;
  last: Point;
  scrollStart?: { left: number; top: number };
}

interface Props {
  studio: Studio;
  /** Changes whenever the studio mutates, so the view redraws. */
  version: number;
  settings: PaintSettings;
  zoom: number;
  spaceDown: boolean;
  onStatus: (text: string) => void;
}

/** Draws the composite of visible layers and translates pointer input into studio edits. */
export function CanvasView({ studio, version, settings, zoom, spaceDown, onStatus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const doc = studio.getDoc();
  const selection = studio.getSelection();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = doc.width;
    canvas.height = doc.height;
    const pixels = studio.composite();
    ctx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, doc.width, doc.height), 0, 0);
  }, [studio, version, doc.width, doc.height]);

  const toDoc = (e: React.PointerEvent): Point => {
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * doc.width) / r.width,
      y: ((e.clientY - r.top) * doc.height) / r.height,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const viewport = viewportRef.current!;
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      gesture.current = {
        kind: 'pan',
        start: { x: e.clientX, y: e.clientY },
        last: { x: e.clientX, y: e.clientY },
        scrollStart: { left: viewport.scrollLeft, top: viewport.scrollTop },
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const p = toDoc(e);
    const { tool } = settings;
    if (tool === 'brush' || tool === 'eraser') {
      const brush: Brush = { size: settings.size, color: hexToRgba(settings.color), erase: tool === 'eraser' };
      const edit = studio.beginEdit();
      studio.stroke(edit, p, p, brush);
      gesture.current = { kind: 'paint', edit, brush, start: p, last: p };
    } else if (tool === 'select') {
      // A plain click clears the selection; dragging replaces it.
      studio.setSelection(null);
      gesture.current = { kind: 'select', start: p, last: p };
    } else {
      gesture.current = { kind: 'shape', shapeKind: tool, edit: studio.beginEdit(), start: p, last: p };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pan') {
      const v = viewportRef.current!;
      v.scrollLeft = g.scrollStart!.left - (e.clientX - g.start.x);
      v.scrollTop = g.scrollStart!.top - (e.clientY - g.start.y);
      return;
    }
    const p = toDoc(e);
    if (g.kind === 'paint') {
      studio.stroke(g.edit!, g.last, p, g.brush!);
      g.last = p;
    } else if (g.kind === 'shape') {
      const spec: ShapeSpec = {
        kind: g.shapeKind!,
        x0: g.start.x,
        y0: g.start.y,
        x1: p.x,
        y1: p.y,
        size: settings.size,
        fill: settings.fill,
      };
      studio.previewShape(g.edit!, spec, hexToRgba(settings.color));
      g.last = p;
    } else if (g.kind === 'select') {
      studio.setSelection({
        x: Math.min(g.start.x, p.x),
        y: Math.min(g.start.y, p.y),
        w: Math.abs(p.x - g.start.x),
        h: Math.abs(p.y - g.start.y),
      });
      g.last = p;
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (g.kind === 'paint' || g.kind === 'shape') {
      const changed = studio.endEdit(g.edit!);
      if (!changed && g.kind === 'shape') onStatus('Shape was empty and was not added');
    }
  };

  const cursor = spaceDown ? 'grab' : 'crosshair';

  return (
    <div className="viewport" ref={viewportRef} data-testid="viewport">
      <div className="stage-wrap" style={{ width: doc.width * zoom, height: doc.height * zoom }}>
        <canvas
          ref={canvasRef}
          className="stage"
          data-testid="drawing-canvas"
          style={{ width: doc.width * zoom, height: doc.height * zoom, cursor }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        />
        {selection && (
          <div
            className="selection-marquee"
            data-testid="selection"
            style={{
              left: selection.x * zoom,
              top: selection.y * zoom,
              width: selection.w * zoom,
              height: selection.h * zoom,
            }}
          />
        )}
      </div>
    </div>
  );
}
