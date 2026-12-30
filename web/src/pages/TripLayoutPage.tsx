import { computeTripTotals, deriveAccommodationPairs, type Attachment } from '@carnet-de-route/shared';
import {
  ArrowLeft,
  CalendarDays,
  FileText,
  LayoutDashboard,
  MapPinned,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AttachmentViewerModal } from '../components/bookings/AttachmentViewerModal.js';
import { BookingsDocumentsTab } from '../components/bookings/BookingsDocumentsTab.js';
import { BudgetTab } from '../components/budget/BudgetTab.js';
import { TripDashboardTab } from '../components/dashboard/TripDashboardTab.js';
import { MapAndPoiTab } from '../components/map/MapAndPoiTab.js';
import { RoadbookTab } from '../components/roadbook/RoadbookTab.js';
import type { DataRepository, TripBundle } from '../data/repository.js';

export type TripTabId = 'roadbook' | 'dashboard' | 'bookings' | 'map' | 'budget';

interface TripLayoutPageProps {
  repository: DataRepository;
  tripId: string;
  onBack: () => void;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

function formatEur(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

export function TripLayoutPage({ repository, tripId, onBack }: TripLayoutPageProps) {
  const [bundle, setBundle] = useState<TripBundle | null>(null);
  const [activeTab, setActiveTab] = useState<TripTabId>('roadbook');
  const [roadbookDayFilter, setRoadbookDayFilter] = useState<string | null>(null);
  const [viewingAttachment, setViewingAttachment] = useState<Attachment | null>(null);

  const loadBundle = useCallback(async () => {
    const loaded = await repository.getTripBundle(tripId);
    setBundle(loaded);
  }, [repository, tripId]);

  useEffect(() => {
    void loadBundle();
    return repository.subscribe(() => {
      void loadBundle();
    });
  }, [loadBundle, repository]);

  if (!bundle) {
    return (
      <main className="page-container">
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={16} />
          Retour aux voyages
        </button>
        <p style={{ marginTop: 16 }}>Voyage introuvable ou supprimé.</p>
      </main>
    );
  }

  const pairs = deriveAccommodationPairs(bundle.accommodations, bundle.accommodationLegs);
  const totals = computeTripTotals(bundle.accommodationLegs, bundle.budgetItems, {
    accommodations: bundle.accommodations,
    bookings: bundle.bookings,
    places: bundle.places,
  });

  return (
    <main className="page-container">
      <section className="trip-header card">
        <div className="trip-header__top">
          <button type="button" className="btn btn--sm" onClick={onBack}>
            <ArrowLeft size={16} />
            Voyages
          </button>
          <span className="badge badge--primary">
            {bundle.trip.start_date} → {bundle.trip.end_date}
          </span>
        </div>

        <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{bundle.trip.title}</h1>

        <div className="trip-header__kpis">
          <span className="badge badge--accent">
            Trajets hébergements : {totals.totalDistanceKm} km · {formatDuration(totals.totalDurationMinutes)} (
            {pairs.filter((p) => p.status === 'filled').length}/{pairs.length} renseignés)
          </span>
          <span className="badge">
            Budget : {formatEur(totals.actualEurCents)} / {formatEur(totals.plannedEurCents)} prévus
          </span>
          <span className="badge">Documents : {bundle.attachments.length}</span>
        </div>
      </section>

      <nav className="tab-bar tab-bar--5" aria-label="Sections du voyage">
        <button
          type="button"
          className={`tab-bar__item ${activeTab === 'dashboard' ? 'tab-bar__item--active' : ''}`}
          onClick={() => setActiveTab('dashboard')}
        >
          <LayoutDashboard size={18} />
          <span>Aperçu</span>
        </button>
        <button
          type="button"
          className={`tab-bar__item ${activeTab === 'roadbook' ? 'tab-bar__item--active' : ''}`}
          onClick={() => setActiveTab('roadbook')}
        >
          <CalendarDays size={18} />
          <span>Roadbook</span>
        </button>
        <button
          type="button"
          className={`tab-bar__item ${activeTab === 'bookings' ? 'tab-bar__item--active' : ''}`}
          onClick={() => setActiveTab('bookings')}
        >
          <FileText size={18} />
          <span>Réservations</span>
        </button>
        <button
          type="button"
          className={`tab-bar__item ${activeTab === 'map' ? 'tab-bar__item--active' : ''}`}
          onClick={() => setActiveTab('map')}
        >
          <MapPinned size={18} />
          <span>Carte & POI</span>
        </button>
        <button
          type="button"
          className={`tab-bar__item ${activeTab === 'budget' ? 'tab-bar__item--active' : ''}`}
          onClick={() => setActiveTab('budget')}
        >
          <Wallet size={18} />
          <span>Budget (€)</span>
        </button>
      </nav>

      {activeTab === 'dashboard' && (
        <TripDashboardTab
          bundle={bundle}
          onOpenRoadbookDay={(dayDate) => {
            setRoadbookDayFilter(dayDate);
            setActiveTab('roadbook');
          }}
          onNavigateTab={(tab) => setActiveTab(tab)}
        />
      )}

      {activeTab === 'roadbook' && (
        <RoadbookTab
          repository={repository}
          bundle={bundle}
          initialDayFilter={roadbookDayFilter}
          onOpenAttachment={(att) => setViewingAttachment(att)}
        />
      )}

      {activeTab === 'bookings' && (
        <BookingsDocumentsTab
          repository={repository}
          bundle={bundle}
          onOpenAttachment={(att) => setViewingAttachment(att)}
        />
      )}

      {activeTab === 'map' && <MapAndPoiTab repository={repository} bundle={bundle} />}

      {activeTab === 'budget' && <BudgetTab repository={repository} bundle={bundle} />}

      {viewingAttachment && (
        <AttachmentViewerModal
          repository={repository}
          attachment={viewingAttachment}
          onClose={() => setViewingAttachment(null)}
        />
      )}
    </main>
  );
}
