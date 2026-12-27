import { TRANSPORT_MODES, type AccommodationPair, type TransportMode } from '@carnet-de-route/shared';
import { AlertTriangle, ExternalLink, Pencil, Route } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { DataRepository } from '../../data/repository.js';

interface AccommodationLegCardProps {
  repository: DataRepository;
  tripId: string;
  pair: AccommodationPair;
}

const MODE_LABELS: Record<TransportMode, string> = {
  car: 'Voiture',
  train: 'Train',
  flight: 'Avion',
  ferry: 'Ferry',
  bus: 'Bus',
  walk: 'À pied',
};

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

export function AccommodationLegCard({ repository, tripId, pair }: AccommodationLegCardProps) {
  const [editing, setEditing] = useState(false);
  const [travelDate, setTravelDate] = useState(pair.effectiveTravelDate);
  const [mode, setMode] = useState<TransportMode>(pair.leg?.transport_mode ?? 'car');
  const [distanceKm, setDistanceKm] = useState(
    pair.leg?.distance_km !== null && pair.leg?.distance_km !== undefined
      ? String(pair.leg.distance_km)
      : '',
  );
  const [durationMinutes, setDurationMinutes] = useState(
    pair.leg?.duration_minutes !== null && pair.leg?.duration_minutes !== undefined
      ? String(pair.leg.duration_minutes)
      : '',
  );
  const [notes, setNotes] = useState(pair.leg?.notes ?? '');

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const parsedDist = distanceKm.trim() === '' ? null : Number(distanceKm.replace(',', '.'));
    const parsedDur = durationMinutes.trim() === '' ? null : Math.round(Number(durationMinutes));

    await repository.saveAccommodationLeg({
      id: pair.leg?.id,
      trip_id: tripId,
      from_accommodation_id: pair.from.id,
      to_accommodation_id: pair.to.id,
      travel_date: travelDate,
      transport_mode: mode,
      distance_km: parsedDist !== null && Number.isFinite(parsedDist) ? parsedDist : null,
      duration_minutes: parsedDur !== null && Number.isFinite(parsedDur) ? parsedDur : null,
      maps_directions_url: pair.leg?.maps_directions_url ?? null,
      notes: notes.trim() || null,
    });
    setEditing(false);
  };

  return (
    <article className="card entry-card leg-card">
      <div className="entry-card__head">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="badge badge--accent">
              <Route size={13} />
              Trajet hébergements
            </span>
            {pair.gapNights > 0 && (
              <span className="badge badge--warn">
                <AlertTriangle size={13} />
                {pair.gapNights} nuit(s) intermédiaire(s) sans hébergement
              </span>
            )}
          </div>
          <h4 style={{ margin: '6px 0 2px' }}>
            {pair.from.name} → {pair.to.name}
          </h4>
          {pair.status === 'filled' && pair.leg ? (
            <div style={{ fontWeight: 700, color: 'var(--primary)' }}>
              {pair.leg.distance_km} km · {formatDuration(pair.leg.duration_minutes ?? 0)} ·{' '}
              {MODE_LABELS[pair.leg.transport_mode]}
            </div>
          ) : (
            <div style={{ color: 'var(--warning)', fontWeight: 600, fontSize: '0.9rem' }}>
              Distance et durée à renseigner
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn--sm"
          onClick={() => {
            setTravelDate(pair.effectiveTravelDate);
            setMode(pair.leg?.transport_mode ?? 'car');
            setDistanceKm(
              pair.leg?.distance_km !== null && pair.leg?.distance_km !== undefined
                ? String(pair.leg.distance_km)
                : '',
            );
            setDurationMinutes(
              pair.leg?.duration_minutes !== null && pair.leg?.duration_minutes !== undefined
                ? String(pair.leg.duration_minutes)
                : '',
            );
            setNotes(pair.leg?.notes ?? '');
            setEditing((v) => !v);
          }}
        >
          <Pencil size={14} />
          {pair.status === 'filled' ? 'Modifier' : 'Saisir'}
        </button>
      </div>

      {pair.leg?.notes && (
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
          {pair.leg.notes}
        </p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <a
          className="btn btn--sm"
          href={pair.directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={14} />
          Ouvrir l&apos;itinéraire dans Google Maps
        </a>
      </div>

      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          style={{
            marginTop: 8,
            paddingTop: 10,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div className="grid-2">
            <div className="field">
              <label className="field__label" htmlFor={`leg-km-${pair.from.id}`}>
                Distance (km)
              </label>
              <input
                id={`leg-km-${pair.from.id}`}
                type="number"
                step="0.1"
                min="0"
                className="input"
                placeholder="Ex. 195"
                value={distanceKm}
                onChange={(e) => setDistanceKm(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`leg-min-${pair.from.id}`}>
                Durée (minutes)
              </label>
              <input
                id={`leg-min-${pair.from.id}`}
                type="number"
                step="1"
                min="0"
                className="input"
                placeholder="Ex. 135"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`leg-mode-${pair.from.id}`}>
                Mode de transport
              </label>
              <select
                id={`leg-mode-${pair.from.id}`}
                className="select"
                value={mode}
                onChange={(e) => setMode(e.target.value as TransportMode)}
              >
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`leg-date-${pair.from.id}`}>
                Date du trajet
              </label>
              <input
                id={`leg-date-${pair.from.id}`}
                type="date"
                className="input"
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor={`leg-notes-${pair.from.id}`}>
              Notes trajet
            </label>
            <input
              id={`leg-notes-${pair.from.id}`}
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn btn--primary btn--sm">
              Enregistrer le trajet
            </button>
            <button type="button" className="btn btn--sm" onClick={() => setEditing(false)}>
              Annuler
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
