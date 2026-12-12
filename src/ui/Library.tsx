import type { ProjectSummary } from '../persistence/db';

interface Props {
  projects: ProjectSummary[];
  currentId: string | null;
  available: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onReset: () => void;
}

export function Library({ projects, currentId, available, onOpen, onDelete, onReset }: Props) {
  return (
    <section className="panel" aria-label="Saved projects">
      <div className="panel-head">
        <h2>Saved in this browser</h2>
        <button type="button" onClick={onReset} disabled={!available} title="Replace saved projects with the samples">
          Reset to samples
        </button>
      </div>
      {!available && <p className="muted">Local storage is unavailable; Save and Open are disabled.</p>}
      {available && projects.length === 0 && <p className="muted">No saved projects yet.</p>}
      <ul className="library" data-testid="library">
        {projects.map((p) => (
          <li key={p.id} className={p.id === currentId ? 'current' : ''} data-testid="library-item">
            <div className="lib-meta">
              <strong>{p.name}</strong>
              <span className="muted">
                {p.width}×{p.height} · {p.layerCount} layers
              </span>
            </div>
            <button type="button" onClick={() => onOpen(p.id)}>
              Open
            </button>
            <button type="button" onClick={() => onDelete(p.id)} aria-label={`Delete saved ${p.name}`}>
              Delete
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
