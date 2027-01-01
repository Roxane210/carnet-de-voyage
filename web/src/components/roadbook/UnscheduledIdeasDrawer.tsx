import type { PlaceActivity, RoadbookDay } from '@carnet-de-route/shared';
import { ChevronDown, ChevronRight, Lightbulb, Pencil } from 'lucide-react';
import { PLACE_CATEGORY_LABELS } from '../../utils/format.js';

interface UnscheduledIdeasDrawerProps {
  ideas: PlaceActivity[];
  days: RoadbookDay[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onMoveToDay: (idea: PlaceActivity, date: string) => void;
  onEditIdea: (idea: PlaceActivity) => void;
}

export function UnscheduledIdeasDrawer({
  ideas,
  days,
  isOpen,
  onToggleOpen,
  onMoveToDay,
  onEditIdea,
}: UnscheduledIdeasDrawerProps) {
  if (ideas.length === 0) {
    return null;
  }

  return (
    <section className="card backlog-drawer" style={{ marginBottom: 14 }}>
      <button
        type="button"
        className="backlog-drawer__toggle"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          <Lightbulb size={16} />
          Idées non planifiées ({ideas.length})
        </span>
        <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
          {isOpen ? 'Replier' : 'Déplier pour placer sur un jour'}
        </span>
      </button>

      {isOpen && (
        <div className="timeline-list" style={{ marginTop: 10 }}>
          {ideas.map((idea) => (
            <div key={idea.id} className="backlog-item">
              <div>
                <span className="badge">{PLACE_CATEGORY_LABELS[idea.category]}</span>{' '}
                <strong>{idea.title}</strong>
                {idea.description && (
                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                    {idea.description}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  aria-label={`Planifier ${idea.title} sur un jour`}
                  className="select select--compact"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      onMoveToDay(idea, e.target.value);
                    }
                  }}
                >
                  <option value="">Placer sur…</option>
                  {days.map((d, idx) => (
                    <option key={d.date} value={d.date}>
                      Jour {idx + 1} ({d.date}
                      {d.city ? ` · ${d.city}` : ''})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn--sm"
                  aria-label={`Modifier ${idea.title}`}
                  onClick={() => onEditIdea(idea)}
                >
                  <Pencil size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
