import { AlertTriangle, X } from 'lucide-react';
import { useEffect } from 'react';
import type { SyncConflictItem } from '../data/repository.js';

interface ConflictResolverModalProps {
  conflicts: SyncConflictItem[];
  onResolve: (conflictId: string, choice: 'keep_local' | 'keep_server') => Promise<void>;
  onClose: () => void;
}

const IGNORED_DIFF_KEYS = new Set([
  'id',
  'trip_id',
  'version',
  'server_seq',
  'updated_at',
  'updated_by_device',
  'deleted_at',
]);

function formatValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'object') {
    const entries = Object.entries(val as Record<string, unknown>);
    if (entries.length === 0) return '—';
    return entries.map(([k, v]) => `${k}: ${String(v)}`).join(', ');
  }
  return String(val);
}

export function ConflictResolverModal({
  conflicts,
  onResolve,
  onClose,
}: ConflictResolverModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Arbitrage des conflits de synchronisation"
    >
      <div className="modal-panel" style={{ maxWidth: 820 }}>
        <div className="modal-panel__head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} color="var(--danger)" />
            <strong>Conflits de synchronisation ({conflicts.length})</strong>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            <X size={16} />
            Fermer
          </button>
        </div>

        <div className="timeline-list">
          {conflicts.map((conflict) => {
            const title = String(
              conflict.local_record.title ??
                conflict.local_record.name ??
                conflict.server_record.title ??
                conflict.server_record.name ??
                conflict.entity_id,
            );
            const isDeleteConflict = conflict.server_deleted || conflict.local_deleted;

            const allKeys = Array.from(
              new Set([
                ...Object.keys(conflict.local_record),
                ...Object.keys(conflict.server_record),
              ]),
            ).filter(
              (k) =>
                !IGNORED_DIFF_KEYS.has(k) &&
                JSON.stringify(conflict.local_record[k]) !==
                  JSON.stringify(conflict.server_record[k]),
            );

            return (
              <article key={conflict.id} className="card" style={{ borderColor: 'var(--danger)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <div>
                    <span className="badge badge--danger">{conflict.entity_type}</span>{' '}
                    <strong>{title}</strong>
                  </div>
                  <span className="badge">Modifié sur : {conflict.server_device}</span>
                </div>

                {isDeleteConflict ? (
                  <div
                    className="card"
                    style={{
                      background: 'var(--warning-soft)',
                      borderColor: 'var(--warning)',
                      marginBottom: 12,
                    }}
                  >
                    <strong>
                      {conflict.server_deleted
                        ? `Supprimé sur ${conflict.server_device} / Modifié localement`
                        : `Supprimé localement / Modifié sur ${conflict.server_device}`}
                    </strong>
                    <p style={{ margin: '6px 0 0', fontSize: '0.88rem' }}>
                      Choisissez si vous souhaitez restaurer cette fiche avec vos modifications ou
                      confirmer sa suppression.
                    </p>
                  </div>
                ) : (
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      fontSize: '0.88rem',
                      marginBottom: 12,
                    }}
                  >
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                        <th style={{ padding: '6px 4px' }}>Champ</th>
                        <th style={{ padding: '6px 4px' }}>Ma version</th>
                        <th style={{ padding: '6px 4px' }}>
                          Version NAS ({conflict.server_device})
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {allKeys.map((key) => (
                        <tr key={key} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '6px 4px', fontWeight: 600 }}>{key}</td>
                          <td style={{ padding: '6px 4px' }}>
                            {formatValue(conflict.local_record[key])}
                          </td>
                          <td style={{ padding: '6px 4px' }}>
                            {formatValue(conflict.server_record[key])}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => void onResolve(conflict.id, 'keep_local')}
                  >
                    {isDeleteConflict ? 'Restaurer et garder ma version' : 'Garder ma version'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => void onResolve(conflict.id, 'keep_server')}
                  >
                    {isDeleteConflict ? 'Confirmer la suppression' : 'Garder la version du NAS'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
