import {
  BUDGET_CATEGORIES,
  computeTripTotals,
  deriveAccommodationPairs,
  groupRoadbookByDay,
  type BudgetCategory,
} from '@carnet-de-route/shared';
import {
  BedDouble,
  CalendarDays,
  FileText,
  MapPin,
  Navigation,
  Wallet,
} from 'lucide-react';
import type { TripBundle } from '../../data/repository.js';
import { InteractiveTripMap } from '../map/InteractiveTripMap.js';

interface TripDashboardTabProps {
  bundle: TripBundle;
  onOpenRoadbookDay: (dayDate: string) => void;
  onNavigateTab: (tab: 'roadbook' | 'bookings' | 'map' | 'budget') => void;
}

const CATEGORY_LABELS: Record<BudgetCategory, string> = {
  accommodation: 'Hébergements',
  transport: 'Transports',
  rental: 'Locations',
  food: 'Repas',
  activity: 'Activités',
  other: 'Divers',
};

const CATEGORY_COLORS: Record<BudgetCategory, string> = {
  accommodation: '#0f4c5c',
  transport: '#c8551f',
  rental: '#b45309',
  food: '#1f7a4c',
  activity: '#2563eb',
  other: '#63707c',
};

function formatEur(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

export function TripDashboardTab({
  bundle,
  onOpenRoadbookDay,
  onNavigateTab,
}: TripDashboardTabProps) {
  const grouped = groupRoadbookByDay(
    bundle.trip,
    bundle.accommodations,
    bundle.accommodationLegs,
    bundle.bookings,
    bundle.places,
  );
  const pairs = deriveAccommodationPairs(bundle.accommodations, bundle.accommodationLegs);
  const totals = computeTripTotals(bundle.accommodationLegs, bundle.budgetItems, {
    accommodations: bundle.accommodations,
    bookings: bundle.bookings,
    places: bundle.places,
  });

  const activeAccommodations = bundle.accommodations.filter((a) => a.status !== 'cancelled');
  const confirmedAccommodations = activeAccommodations.filter((a) => a.status === 'confirmed');
  const activeBookings = bundle.bookings.filter((b) => b.status !== 'cancelled');

  const maxCatCents = Math.max(
    1,
    ...BUDGET_CATEGORIES.map((c) =>
      Math.max(totals.byCategory[c].plannedEurCents, totals.byCategory[c].actualEurCents),
    ),
  );

  const budgetPct =
    totals.plannedEurCents > 0
      ? Math.min(100, Math.round((totals.actualEurCents / totals.plannedEurCents) * 100))
      : totals.actualEurCents > 0
        ? 100
        : 0;

  return (
    <div className="dashboard-grid">
      <section className="dashboard-kpis">
        <button
          type="button"
          className="card kpi-card"
          onClick={() => onNavigateTab('budget')}
        >
          <div className="kpi-card__label">
            <Wallet size={15} />
            Budget réel / prévu
          </div>
          <div className="kpi-card__value">{formatEur(totals.actualEurCents)}</div>
          <div className="kpi-card__sub">sur {formatEur(totals.plannedEurCents)} prévus ({budgetPct} %)</div>
          <div className="kpi-progress">
            <div className="kpi-progress__fill" style={{ width: `${budgetPct}%` }} />
          </div>
        </button>

        <button
          type="button"
          className="card kpi-card"
          onClick={() => onNavigateTab('roadbook')}
        >
          <div className="kpi-card__label">
            <Navigation size={15} />
            Trajets cumulés
          </div>
          <div className="kpi-card__value">{totals.totalDistanceKm} km</div>
          <div className="kpi-card__sub">
            {formatDuration(totals.totalDurationMinutes)} ·{' '}
            {pairs.filter((p) => p.status === 'filled').length}/{pairs.length} trajets saisis
          </div>
        </button>

        <button
          type="button"
          className="card kpi-card"
          onClick={() => onNavigateTab('bookings')}
        >
          <div className="kpi-card__label">
            <BedDouble size={15} />
            Hébergements & Résas
          </div>
          <div className="kpi-card__value">
            {confirmedAccommodations.length}/{activeAccommodations.length}
          </div>
          <div className="kpi-card__sub">
            hébergements confirmés · {activeBookings.length} transport(s)/loc.
          </div>
        </button>

        <button
          type="button"
          className="card kpi-card"
          onClick={() => onNavigateTab('bookings')}
        >
          <div className="kpi-card__label">
            <FileText size={15} />
            Documents & Idées
          </div>
          <div className="kpi-card__value">{bundle.attachments.length} PDF/img</div>
          <div className="kpi-card__sub">{grouped.unscheduledIdeas.length} idée(s) à placer</div>
        </button>
      </section>

      <div className="dashboard-main">
        <section className="card">
          <div className="dashboard-card__head">
            <h3 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <CalendarDays size={16} />
              Itinéraire jour par jour ({grouped.days.length} jours)
            </h3>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => onNavigateTab('roadbook')}
            >
              Ouvrir le Roadbook
            </button>
          </div>
          <div className="day-strip">
            {grouped.days.map((day, idx) => (
              <button
                key={day.date}
                type="button"
                className="day-strip__card"
                onClick={() => onOpenRoadbookDay(day.date)}
              >
                <span className="day-strip__num">J{idx + 1}</span>
                <span className="day-strip__date">{day.date.slice(5)}</span>
                <span className="day-strip__city">
                  <MapPin size={11} />
                  {day.city ?? 'Ville à définir'}
                </span>
                <span className="day-strip__count">{day.entries.length} élém.</span>
              </button>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="dashboard-card__head">
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Répartition du budget (€)</h3>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => onNavigateTab('budget')}
            >
              Détail budget
            </button>
          </div>
          <div className="budget-bars">
            {BUDGET_CATEGORIES.map((cat) => {
              const row = totals.byCategory[cat];
              const plannedW = Math.round((row.plannedEurCents / maxCatCents) * 100);
              const actualW = Math.round((row.actualEurCents / maxCatCents) * 100);
              return (
                <div key={cat} className="budget-bars__row">
                  <div className="budget-bars__meta">
                    <span>{CATEGORY_LABELS[cat]}</span>
                    <strong>
                      {formatEur(row.actualEurCents)}
                      {row.plannedEurCents > 0 ? ` / ${formatEur(row.plannedEurCents)}` : ''}
                    </strong>
                  </div>
                  <div className="budget-bars__track">
                    {plannedW > 0 && (
                      <div className="budget-bars__planned" style={{ width: `${plannedW}%` }} />
                    )}
                    {actualW > 0 && (
                      <div
                        className="budget-bars__actual"
                        style={{ width: `${actualW}%`, background: CATEGORY_COLORS[cat] }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="dashboard-card__head">
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Carte d&apos;ensemble du voyage</h3>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={() => onNavigateTab('map')}
          >
            Recherche POI & plein écran
          </button>
        </div>
        <InteractiveTripMap
          bundle={bundle}
          height={290}
          ariaLabel="Mini-carte du tableau de bord"
        />
      </section>
    </div>
  );
}
