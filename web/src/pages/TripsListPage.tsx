import type { Trip } from '@carnet-de-route/shared';
import { Download, FolderDown, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { DataRepository, TripOfflinePdfState } from '../data/repository.js';

interface TripsListPageProps {
  repository: DataRepository;
  onSelectTrip: (tripId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function TripsListPage({ repository, onSelectTrip }: TripsListPageProps) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [pdfStates, setPdfStates] = useState<Record<string, TripOfflinePdfState>>({});
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('2026-08-01');
  const [endDate, setEndDate] = useState('2026-08-08');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    const list = await repository.listTrips();
    setTrips(list);
    const states: Record<string, TripOfflinePdfState> = {};
    for (const trip of list) {
      states[trip.id] = await repository.getTripOfflinePdfState(trip.id);
    }
    setPdfStates(states);
  }, [repository]);

  useEffect(() => {
    void loadTrips();
    return repository.subscribe(() => {
      void loadTrips();
    });
  }, [loadTrips, repository]);

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const created = await repository.saveTrip({
      title: title.trim(),
      start_date: startDate,
      end_date: endDate,
      notes: notes.trim() || null,
    });
    setTitle('');
    setNotes('');
    setCreating(false);
    onSelectTrip(created.id);
  };

  const handleExport = async (tripId: string) => {
    const result = await repository.exportTripZip(tripId);
    const url = URL.createObjectURL(result.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = result.filename;
    link.click();
    URL.revokeObjectURL(url);
    setFeedback(`Export généré : ${result.filename}`);
  };

  const today = new Date().toISOString().slice(0, 10);
  const upcomingOrCurrent = trips.filter((t) => t.end_date >= today);
  const past = trips.filter((t) => t.end_date < today);

  const renderTripCard = (trip: Trip) => {
    const pdfState = pdfStates[trip.id];
    return (
      <article key={trip.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <h3 style={{ margin: '0 0 4px' }}>{trip.title}</h3>
            <div style={{ fontSize: '0.9rem', color: 'var(--muted)' }}>
              Du {trip.start_date} au {trip.end_date}
            </div>
          </div>

          {pdfState?.status === 'ready' && (
            <span className="badge badge--ok">
              PDF prêts hors-ligne ({pdfState.cachedAttachments} · {formatBytes(pdfState.cachedBytes)})
            </span>
          )}
          {pdfState?.status === 'update_required' && (
            <span className="badge badge--warn">
              Mise à jour des PDF requise ({pdfState.missingAttachments} à télécharger)
            </span>
          )}
          {(!pdfState || pdfState.status === 'none') && (
            <span className="badge">Textes en local · 0 PDF</span>
          )}
        </div>

        {trip.notes && <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: '0.9rem' }}>{trip.notes}</p>}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn btn--primary" onClick={() => onSelectTrip(trip.id)}>
            Ouvrir le roadbook
          </button>

          {pdfState && pdfState.totalAttachments > 0 && pdfState.status !== 'ready' && (
            <button
              type="button"
              className="btn"
              onClick={() => void repository.prepareTripOffline(trip.id)}
            >
              <Download size={16} />
              Préparer les PDF hors-ligne
            </button>
          )}

          {pdfState && pdfState.cachedAttachments > 0 && (
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => void repository.freeTripOfflineStorage(trip.id)}
            >
              <Trash2 size={15} />
              Libérer l&apos;espace des PDF
            </button>
          )}

          <button type="button" className="btn btn--sm" onClick={() => void handleExport(trip.id)}>
            <FolderDown size={15} />
            Exporter ZIP
          </button>

          <button
            type="button"
            className="btn btn--sm btn--danger"
            onClick={() => {
              if (window.confirm(`Supprimer le voyage « ${trip.title} » ?`)) {
                void repository.deleteTrip(trip.id);
              }
            }}
          >
            Supprimer
          </button>
        </div>
      </article>
    );
  };

  return (
    <main className="page-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Mes Voyages</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '0.9rem' }}>
            Toutes les données texte restent consultables hors-ligne sur votre appareil.
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setCreating((v) => !v)}>
          <Plus size={18} />
          Nouveau voyage
        </button>
      </div>

      {feedback && (
        <div className="card" style={{ marginBottom: 12, borderColor: 'var(--success)', background: 'var(--success-soft)' }}>
          {feedback}
        </div>
      )}

      {creating && (
        <form className="card" style={{ marginBottom: 18 }} onSubmit={(e) => void handleCreateTrip(e)}>
          <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Créer un voyage</h2>
          <div className="field">
            <label className="field__label" htmlFor="trip-title">
              Nom du voyage
            </label>
            <input
              id="trip-title"
              className="input"
              required
              placeholder="Ex. Roadtrip Écosse 2027"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label className="field__label" htmlFor="trip-start">
                Date de début
              </label>
              <input
                id="trip-start"
                type="date"
                className="input"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="trip-end">
                Date de fin
              </label>
              <input
                id="trip-end"
                type="date"
                className="input"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="trip-notes">
              Notes générales
            </label>
            <textarea
              id="trip-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn btn--primary">
              Enregistrer
            </button>
            <button type="button" className="btn" onClick={() => setCreating(false)}>
              Annuler
            </button>
          </div>
        </form>
      )}

      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: '1.1rem', marginBottom: 10 }}>À venir & en cours ({upcomingOrCurrent.length})</h2>
        <div className="timeline-list">
          {upcomingOrCurrent.length === 0 ? (
            <div className="card" style={{ color: 'var(--muted)' }}>
              Aucun voyage prévu pour le moment.
            </div>
          ) : (
            upcomingOrCurrent.map(renderTripCard)
          )}
        </div>
      </section>

      {past.length > 0 && (
        <section>
          <h2 style={{ fontSize: '1.1rem', marginBottom: 10 }}>Voyages passés ({past.length})</h2>
          <div className="timeline-list">{past.map(renderTripCard)}</div>
        </section>
      )}
    </main>
  );
}
