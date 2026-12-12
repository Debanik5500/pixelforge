import type { Studio } from '../domain/studio';

interface Props {
  studio: Studio;
}

/** Layers are listed top-first, the way artists expect. The array stores bottom-first. */
export function LayersPanel({ studio }: Props) {
  const doc = studio.getDoc();
  const top = doc.layers.length - 1;
  return (
    <section className="panel" aria-label="Layers">
      <div className="panel-head">
        <h2>Layers</h2>
        <button type="button" onClick={() => studio.addLayer()} title="Add layer above the active one">
          + Layer
        </button>
      </div>
      <ul className="layer-list">
        {[...doc.layers].reverse().map((layer, displayIdx) => {
          const idx = top - displayIdx;
          const active = layer.id === doc.activeLayerId;
          return (
            <li key={layer.id} className={active ? 'layer active' : 'layer'} data-testid="layer-row">
              <div className="layer-top">
                <input
                  type="checkbox"
                  aria-label={`Show ${layer.name}`}
                  checked={layer.visible}
                  onChange={(e) => studio.updateLayer(layer.id, { visible: e.target.checked })}
                />
                <input
                  type="text"
                  className="layer-name"
                  aria-label={`Name of layer ${idx + 1}`}
                  value={layer.name}
                  maxLength={60}
                  onFocus={() => studio.setActiveLayer(layer.id)}
                  onChange={(e) => studio.updateLayer(layer.id, { name: e.target.value }, `name:${layer.id}`)}
                />
              </div>
              <div className="layer-controls">
                <label className="inline">
                  Opacity
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(layer.opacity * 100)}
                    aria-label={`Opacity of ${layer.name}`}
                    onChange={(e) =>
                      studio.updateLayer(layer.id, { opacity: Number(e.target.value) / 100 }, `opacity:${layer.id}`)
                    }
                  />
                  <output>{Math.round(layer.opacity * 100)}%</output>
                </label>
                <button
                  type="button"
                  aria-label={`Make ${layer.name} active`}
                  onClick={() => studio.setActiveLayer(layer.id)}
                  disabled={active}
                >
                  Activate
                </button>
                <button
                  type="button"
                  aria-label={`Move ${layer.name} up`}
                  onClick={() => studio.moveLayer(layer.id, 1)}
                  disabled={idx === top}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${layer.name} down`}
                  onClick={() => studio.moveLayer(layer.id, -1)}
                  disabled={idx === 0}
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${layer.name}`}
                  onClick={() => studio.deleteLayer(layer.id)}
                  disabled={doc.layers.length <= 1}
                >
                  Delete
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
