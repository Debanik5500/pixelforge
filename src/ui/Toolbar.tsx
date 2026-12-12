import { PALETTE, TOOLS, ZOOM_MAX, ZOOM_MIN, type Tool } from './tools';
import type { PaintSettings } from './CanvasView';

interface Props {
  settings: PaintSettings;
  onSettings: (patch: Partial<PaintSettings>) => void;
  onTool: (tool: Tool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoom: (zoom: number) => void;
}

export function Toolbar({ settings, onSettings, onTool, canUndo, canRedo, onUndo, onRedo, zoom, onZoom }: Props) {
  const isShape = settings.tool === 'rect' || settings.tool === 'ellipse';
  return (
    <div className="toolbar" role="toolbar" aria-label="Drawing tools">
      <div className="group" aria-label="Tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={settings.tool === t.id ? 'tool active' : 'tool'}
            aria-pressed={settings.tool === t.id}
            title={`${t.label} (${t.key})`}
            onClick={() => onTool(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="group">
        <label className="inline">
          Size
          <input
            type="range"
            min={1}
            max={200}
            value={settings.size}
            aria-label="Brush size"
            onChange={(e) => onSettings({ size: Number(e.target.value) })}
          />
          <output>{settings.size}px</output>
        </label>
        {(isShape || settings.tool === 'line') && (
          <label className="inline">
            <input
              type="checkbox"
              checked={settings.fill}
              disabled={settings.tool === 'line'}
              onChange={(e) => onSettings({ fill: e.target.checked })}
            />
            Fill shape
          </label>
        )}
      </div>

      <div className="group swatches" aria-label="Colours">
        {PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            className={settings.color === c ? 'swatch active' : 'swatch'}
            style={{ background: c }}
            aria-label={`Colour ${c}`}
            aria-pressed={settings.color === c}
            onClick={() => onSettings({ color: c })}
          />
        ))}
        <input
          type="color"
          aria-label="Custom colour"
          value={settings.color}
          onChange={(e) => onSettings({ color: e.target.value })}
        />
      </div>

      <div className="group">
        <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
          Redo
        </button>
      </div>

      <div className="group">
        <button type="button" onClick={() => onZoom(zoom / 1.25)} disabled={zoom <= ZOOM_MIN} aria-label="Zoom out">
          −
        </button>
        <output aria-label="Zoom level">{Math.round(zoom * 100)}%</output>
        <button type="button" onClick={() => onZoom(zoom * 1.25)} disabled={zoom >= ZOOM_MAX} aria-label="Zoom in">
          +
        </button>
      </div>
    </div>
  );
}
