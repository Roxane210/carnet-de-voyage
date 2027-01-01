import {
  buildGoogleMapsPlaceUrl,
  groupRoadbookByDay,
  type Attachment,
  type Booking,
  type BudgetItem,
  type PlaceActivity,
} from '@carnet-de-route/shared';
import {
  ArrowDown,
  ArrowUp,
  BedDouble,
  Car,
  Euro,
  ExternalLink,
  FileText,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plane,
  Plus,
  Train,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DataRepository, TripBundle } from '../../data/repository.js';
import {
  ACC_TYPE_SHORT_LABELS,
  PLACE_CATEGORY_LABELS,
  formatEur,
} from '../../utils/format.js';
import { describeCostTarget, type CostEntityTarget } from '../../utils/linked-budget.js';
import {
  buildWeatherLocationSignature,
  loadCachedWeatherForDays,
  refreshWeatherForDays,
  type DayWeatherSummary,
} from '../../utils/weather.js';
import { AttachmentUploadButton } from '../bookings/AttachmentUploadButton.js';
import { ReservationCostModal } from '../bookings/ReservationCostModal.js';
import { InteractiveTripMap } from '../map/InteractiveTripMap.js';
import { AccommodationLegCard } from './AccommodationLegCard.js';
import { ItemFormDrawer, type DrawerTarget } from './ItemFormDrawer.js';
import { RoadbookDayHeader } from './RoadbookDayHeader.js';
import { UnscheduledIdeasDrawer } from './UnscheduledIdeasDrawer.js';

interface RoadbookTabProps {
  repository: DataRepository;
  bundle: TripBundle;
  initialDayFilter?: string | null;
  onOpenAttachment?: (attachment: Attachment) => void;
}

function isPunctualKind(kind: string): boolean {
  return (
    kind === 'booking' ||
    kind === 'booking_start' ||
    kind === 'booking_end' ||
    kind === 'accommodation_checkin' ||
    kind === 'accommodation_checkout' ||
    kind === 'place'
  );
}

function bookingIcon(type: Booking['type']) {
  switch (type) {
    case 'flight':
      return <Plane size={15} />;
    case 'train':
      return <Train size={15} />;
    case 'car_rental':
    case 'other_rental':
      return <Car size={15} />;
    case 'ticket':
      return <FileText size={15} />;
  }
}

export function RoadbookTab({
  repository,
  bundle,
  initialDayFilter = null,
  onOpenAttachment,
}: RoadbookTabProps) {
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget | null>(null);
  const [costTarget, setCostTarget] = useState<CostEntityTarget | null>(null);
  const [dayFilter, setDayFilter] = useState<string | null>(initialDayFilter);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [mobileShowMap, setMobileShowMap] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false,
  );
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const scrollTimerRef = useRef<number | null>(null);

  // Édition rapide de la ville par défaut d'un jour
  const [editingCityDate, setEditingCityDate] = useState<string | null>(null);
  const [draftCity, setDraftCity] = useState('');

  // Prévisions météo Open-Meteo mises en cache localement (IndexedDB, non bloquant)
  const [weatherByDate, setWeatherByDate] = useState<Map<string, DayWeatherSummary>>(
    () => new Map(),
  );
  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator !== 'undefined' ? navigator.onLine : true),
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    setDayFilter(initialDayFilter);
  }, [initialDayFilter]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(min-width: 1024px)');
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    setIsDesktop(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(
    () => () => {
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
    },
    [],
  );

  const grouped = useMemo(
    () =>
      groupRoadbookByDay(
        bundle.trip,
        bundle.accommodations,
        bundle.accommodationLegs,
        bundle.bookings,
        bundle.places,
      ),
    [
      bundle.trip,
      bundle.accommodations,
      bundle.accommodationLegs,
      bundle.bookings,
      bundle.places,
    ],
  );

  const visibleDays = dayFilter
    ? grouped.days.filter((d) => d.date === dayFilter)
    : grouped.days;

  const weatherInputs = useMemo(
    () => grouped.days.map((d) => ({ date: d.date, city: d.city })),
    [grouped.days],
  );

  const weatherLocationSignature = useMemo(
    () =>
      buildWeatherLocationSignature(weatherInputs, {
        accommodations: bundle.accommodations,
        bookings: bundle.bookings,
        places: bundle.places,
      }),
    [bundle.accommodations, bundle.bookings, bundle.places, weatherInputs],
  );

  const weatherInputsRef = useRef(weatherInputs);
  weatherInputsRef.current = weatherInputs;
  const bundleLocsRef = useRef({
    accommodations: bundle.accommodations,
    bookings: bundle.bookings,
    places: bundle.places,
  });
  bundleLocsRef.current = {
    accommodations: bundle.accommodations,
    bookings: bundle.bookings,
    places: bundle.places,
  };

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    void (async () => {
      try {
        const cached = await loadCachedWeatherForDays(
          weatherInputsRef.current,
          bundleLocsRef.current,
          { isOnline },
        );
        if (!cancelled) {
          setWeatherByDate(cached);
        }
        const refreshed = await refreshWeatherForDays(
          weatherInputsRef.current,
          bundleLocsRef.current,
          {
            isOnline,
            preloadedCache: cached,
            signal: controller.signal,
          },
        );
        if (!cancelled) {
          setWeatherByDate(refreshed);
        }
      } catch {
        // Tolérance totale : une erreur météo/IndexedDB ne bloque jamais le Roadbook
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [bundle.trip.id, isOnline, weatherLocationSignature]);

  const { markerNumbers, stepNumbersByDay } = useMemo(() => {
    const firstByEntity = new Map<string, number>();
    const perDay = new Map<string, Map<number, number>>();
    let seq = 0;
    for (const day of visibleDays) {
      const dayMap = new Map<number, number>();
      for (let idx = 0; idx < day.entries.length; idx += 1) {
        const entry = day.entries[idx]!;
        if (!isPunctualKind(entry.kind)) continue;
        seq += 1;
        dayMap.set(idx, seq);
        const entityId =
          entry.kind === 'place'
            ? entry.place.id
            : entry.kind === 'accommodation_checkin' || entry.kind === 'accommodation_checkout'
              ? entry.accommodation.id
              : entry.kind === 'booking' ||
                  entry.kind === 'booking_start' ||
                  entry.kind === 'booking_end'
                ? entry.booking.id
                : null;
        if (entityId && !firstByEntity.has(entityId)) {
          firstByEntity.set(entityId, seq);
        }
      }
      perDay.set(day.date, dayMap);
    }
    return { markerNumbers: firstByEntity, stepNumbersByDay: perDay };
  }, [visibleDays]);

  const attachmentsByEntity = useMemo(() => {
    const map = new Map<string, Attachment[]>();
    for (const att of bundle.attachments) {
      if (att.deleted_at !== null) continue;
      const list = map.get(att.entity_id);
      if (list) list.push(att);
      else map.set(att.entity_id, [att]);
    }
    return map;
  }, [bundle.attachments]);

  const budgetsByEntity = useMemo(() => {
    const map = new Map<string, BudgetItem[]>();
    for (const item of bundle.budgetItems) {
      if (item.deleted_at !== null || !item.linked_entity_id) continue;
      const list = map.get(item.linked_entity_id);
      if (list) list.push(item);
      else map.set(item.linked_entity_id, [item]);
    }
    return map;
  }, [bundle.budgetItems]);

  const findLinkedBudget = (entityId: string) => budgetsByEntity.get(entityId)?.[0] ?? null;

  const attachmentsFor = (entityId: string) => attachmentsByEntity.get(entityId) ?? [];

  const handleSaveManualDayCity = async (date: string) => {
    const nextCities = { ...(bundle.trip.day_cities ?? {}) };
    const cleaned = draftCity.trim();
    if (cleaned) {
      nextCities[date] = cleaned;
    } else {
      delete nextCities[date];
    }
    await repository.saveTrip({
      id: bundle.trip.id,
      title: bundle.trip.title,
      start_date: bundle.trip.start_date,
      end_date: bundle.trip.end_date,
      notes: bundle.trip.notes,
      day_cities: nextCities,
    });
    setEditingCityDate(null);
  };

  const handleSelectMarkerFromMap = (entityId: string) => {
    setSelectedEntityId(entityId);
    setMobileShowMap(false);
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      const escaped =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(entityId)
          : entityId.replaceAll('"', '\\"');
      const el = document.querySelector(`[data-entity-id="${escaped}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleReorderPlace = async (
    dayPlaces: PlaceActivity[],
    index: number,
    direction: -1 | 1,
  ) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= dayPlaces.length) return;
    const reordered = dayPlaces.slice();
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(targetIndex, 0, moved);
    for (let i = 0; i < reordered.length; i += 1) {
      const item = reordered[i]!;
      if (item.sort_order !== i) {
        await repository.savePlaceActivity({ ...item, sort_order: i });
      }
    }
  };

  const handleMovePlaceToDay = async (place: PlaceActivity, nextDate: string) => {
    await repository.savePlaceActivity({
      ...place,
      day_date: nextDate || null,
      status: nextDate ? (place.status === 'idea' ? 'planned' : place.status) : 'idea',
    });
  };

  const renderCardQuickActions = (costEntity: CostEntityTarget) => {
    const info = describeCostTarget(costEntity);
    const atts = attachmentsFor(info.entityId);
    const linkedBudget = findLinkedBudget(info.entityId);
    const amountCents = linkedBudget
      ? linkedBudget.actual_eur_cents || linkedBudget.planned_eur_cents
      : 0;

    return (
      <div
        className="entry-card__actions"
        onClick={(e) => e.stopPropagation()}
      >
        {atts.map((att) => (
          <button
            key={att.id}
            type="button"
            className="chip-btn chip-btn--pdf"
            onClick={() => onOpenAttachment?.(att)}
          >
            <FileText size={13} />
            {att.filename}
          </button>
        ))}

        <AttachmentUploadButton
          label="+ PDF / Photo"
          ariaLabel={`Joindre PDF ou photo à ${info.title}`}
          onValidFile={async (upload) => {
            setUploadError(null);
            await repository.addAttachment(bundle.trip.id, costEntity.entityType, info.entityId, upload);
          }}
          onError={(msg) => setUploadError(msg)}
        />

        <button
          type="button"
          className={`chip-btn ${amountCents > 0 ? 'chip-btn--cost' : ''}`}
          aria-label={
            amountCents > 0
              ? `Modifier le coût de ${info.title} (${formatEur(amountCents)})`
              : `Ajouter un coût pour ${info.title}`
          }
          onClick={() => setCostTarget(costEntity)}
        >
          {amountCents === 0 && <Euro size={13} />}
          {amountCents > 0 ? formatEur(amountCents) : '+ Coût (€)'}
        </button>
      </div>
    );
  };

  const activeLinkedBudget = drawerTarget?.item ? findLinkedBudget(drawerTarget.item.id) : null;

  return (
    <div>
      {/* Barre d'actions + pilules de filtrage par jour */}
      <div className="roadbook-toolbar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="btn btn--brand btn--sm"
            onClick={() =>
              setDrawerTarget({
                kind: 'accommodation',
                defaultDate: dayFilter ?? bundle.trip.start_date,
                defaultCity: dayFilter
                  ? grouped.days.find((d) => d.date === dayFilter)?.city ?? null
                  : null,
                nextSortOrder: bundle.accommodations.length,
              })
            }
          >
            <Plus size={15} />
            Hébergement
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() =>
              setDrawerTarget({
                kind: 'booking',
                defaultDate: dayFilter ?? bundle.trip.start_date,
              })
            }
          >
            <Plus size={15} />
            Transport / Location
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() =>
              setDrawerTarget({
                kind: 'place',
                defaultDate: dayFilter ?? bundle.trip.start_date,
                defaultCategory: 'show',
                allowKindSwitch: true,
                nextSortOrder: bundle.accommodations.length,
              })
            }
          >
            <Plus size={15} />
            Spectacle / Visite
          </button>
          <button
            type="button"
            className="btn btn--sm btn--map-toggle mobile-map-toggle"
            onClick={() => setMobileShowMap((v) => !v)}
          >
            <MapIcon size={15} />
            {mobileShowMap ? 'Voir la liste' : 'Voir la carte'}
          </button>
        </div>

        <div className="day-pills" role="tablist" aria-label="Filtrer par jour">
          <button
            type="button"
            role="tab"
            aria-selected={dayFilter === null}
            className={`day-pill ${dayFilter === null ? 'day-pill--active' : ''}`}
            onClick={() => setDayFilter(null)}
          >
            Tout le voyage
          </button>
          {grouped.days.map((d, i) => (
            <button
              key={d.date}
              type="button"
              role="tab"
              aria-selected={dayFilter === d.date}
              className={`day-pill ${dayFilter === d.date ? 'day-pill--active' : ''}`}
              onClick={() => setDayFilter(d.date)}
            >
              <span>J{i + 1}</span>
              {d.city && <span className="day-pill__city">· {d.city}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Barre d'erreur upload PDF/Photo éventuelle */}
      {uploadError && (
        <div
          role="alert"
          className="card"
          style={{
            marginBottom: 12,
            borderColor: 'var(--danger)',
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontWeight: 600,
          }}
        >
          {uploadError}
        </div>
      )}

      {/* Bloc repliable « Idées non planifiées » */}
      <UnscheduledIdeasDrawer
        ideas={grouped.unscheduledIdeas}
        days={grouped.days}
        isOpen={backlogOpen}
        onToggleOpen={() => setBacklogOpen((o) => !o)}
        onMoveToDay={(idea, nextDate) => void handleMovePlaceToDay(idea, nextDate)}
        onEditIdea={(idea) =>
          setDrawerTarget({
            kind: 'place',
            item: idea,
            defaultDate: null,
          })
        }
      />

      {/* Split-screen : Roadbook à gauche + Carte synchronisée à droite sur PC/Tablette */}
      <div className={`split-workspace ${mobileShowMap ? 'split-workspace--map-mobile' : ''}`}>
        <div className="split-workspace__list">
          {visibleDays.map((day) => {
            const globalDayIdx = grouped.days.findIndex((d) => d.date === day.date);
            const dayPlaces = day.entries
              .filter((e): e is Extract<typeof e, { kind: 'place' }> => e.kind === 'place')
              .map((e) => e.place);
            const dayStepNumbers = stepNumbersByDay.get(day.date);

            return (
              <section key={day.date} className="day-section">
                <RoadbookDayHeader
                  dayIndex={globalDayIdx}
                  date={day.date}
                  city={day.city}
                  citySource={day.citySource}
                  weather={weatherByDate.get(day.date)}
                  isEditingCity={editingCityDate === day.date}
                  draftCity={draftCity}
                  onDraftCityChange={setDraftCity}
                  onSaveCity={() => void handleSaveManualDayCity(day.date)}
                  onCancelEditCity={() => setEditingCityDate(null)}
                  onClickCity={() => {
                    if (day.citySource === 'accommodation') {
                      const coveringAcc = bundle.accommodations.find(
                        (a) =>
                          a.deleted_at === null &&
                          a.status !== 'cancelled' &&
                          a.city?.trim() &&
                          ((a.check_in_date <= day.date && day.date < a.check_out_date) ||
                            a.check_out_date === day.date),
                      );
                      if (coveringAcc) {
                        setDrawerTarget({
                          kind: 'accommodation',
                          item: coveringAcc,
                          defaultDate: coveringAcc.check_in_date,
                          nextSortOrder: coveringAcc.sort_order,
                        });
                        return;
                      }
                    }
                    setDraftCity(bundle.trip.day_cities?.[day.date] ?? day.city ?? '');
                    setEditingCityDate(day.date);
                  }}
                  onAddStep={() =>
                    setDrawerTarget({
                      kind: 'place',
                      defaultDate: day.date,
                      defaultCity: day.city,
                      nextSortOrder: bundle.accommodations.length,
                      allowKindSwitch: true,
                    })
                  }
                />

                <div className="timeline-list">
                  {day.entries.length === 0 ? (
                    <div className="card" style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
                      Aucune étape enregistrée pour cette journée.
                    </div>
                  ) : (
                    day.entries.map((entry, entryIdx) => {
                      if (entry.kind === 'accommodation_leg') {
                        return (
                          <AccommodationLegCard
                            key={`leg-${entry.pair.from.id}-${entry.pair.to.id}`}
                            repository={repository}
                            tripId={bundle.trip.id}
                            pair={entry.pair}
                          />
                        );
                      }

                      if (entry.kind === 'accommodation_stay') {
                        const acc = entry.accommodation;
                        return (
                          <article
                            key={`stay-${acc.id}-${day.date}`}
                            data-entity-id={acc.id}
                            className={`card entry-card entry-card--ongoing ${selectedEntityId === acc.id ? 'entry-card--selected' : ''} ${acc.status === 'planned' ? 'card--proposed' : ''}`}
                            onClick={() => setSelectedEntityId(acc.id)}
                          >
                            <div className="entry-card__head">
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span className="badge badge--ok">
                                  <BedDouble size={13} />
                                  Séjour en cours · Nuit {entry.nightIndex}/{entry.nightsCount}
                                </span>
                                <strong>{acc.name}</strong>
                                {acc.city && <span className="badge">{acc.city}</span>}
                                {acc.status === 'planned' && (
                                  <span className="badge badge--warn">À confirmer</span>
                                )}
                              </div>
                              <button
                                type="button"
                                className="btn btn--sm"
                                aria-label={`Modifier ${acc.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDrawerTarget({
                                    kind: 'accommodation',
                                    item: acc,
                                    defaultDate: acc.check_in_date,
                                    nextSortOrder: acc.sort_order,
                                  });
                                }}
                              >
                                <Pencil size={13} />
                              </button>
                            </div>
                            {renderCardQuickActions({ entityType: 'accommodations', item: acc })}
                          </article>
                        );
                      }

                      if (entry.kind === 'booking_ongoing') {
                        const bk = entry.booking;
                        return (
                          <article
                            key={`bk-on-${bk.id}-${day.date}`}
                            data-entity-id={bk.id}
                            className={`card entry-card entry-card--ongoing ${selectedEntityId === bk.id ? 'entry-card--selected' : ''} ${bk.status === 'planned' ? 'card--proposed' : ''}`}
                            onClick={() => setSelectedEntityId(bk.id)}
                          >
                            <div className="entry-card__head">
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span className="badge badge--primary">
                                  {bookingIcon(bk.type)}
                                  En cours · Jour {entry.dayIndex}/{entry.totalDays}
                                </span>
                                <strong>{bk.title}</strong>
                                {bk.booking_ref && (
                                  <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
                                    Réf. {bk.booking_ref}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                className="btn btn--sm"
                                aria-label={`Modifier ${bk.title}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDrawerTarget({
                                    kind: 'booking',
                                    item: bk,
                                    defaultDate: day.date,
                                  });
                                }}
                              >
                                <Pencil size={13} />
                              </button>
                            </div>
                            {renderCardQuickActions({ entityType: 'bookings', item: bk })}
                          </article>
                        );
                      }

                      if (
                        entry.kind === 'booking' ||
                        entry.kind === 'booking_start' ||
                        entry.kind === 'booking_end'
                      ) {
                        const bk = entry.booking;
                        const startClock = bk.start_local_datetime.slice(11, 16);
                        const endClock = bk.end_local_datetime
                          ? bk.end_local_datetime.slice(11, 16)
                          : null;
                        const stepNum = dayStepNumbers?.get(entryIdx);
                        const hasNextLine = Boolean(
  day.entries[entryIdx + 1] && isPunctualKind(day.entries[entryIdx + 1]!.kind),
);
                        const spanLabel =
                          entry.kind === 'booking_start'
                            ? `Début · ${entry.totalDays} jours`
                            : entry.kind === 'booking_end'
                              ? `Fin / Restitution · ${entry.totalDays} jours`
                              : null;

                        return (
                          <div
                            key={`${entry.kind}-${bk.id}-${entryIdx}`}
                            className="timeline-row"
                          >
                            <div className="timeline-row__rail">
                              <span className="timeline-pin timeline-pin--booking">
                                {stepNum}
                              </span>
                              {hasNextLine && <span className="timeline-row__line" />}
                            </div>
                            <article
                              data-entity-id={bk.id}
                              className={`card entry-card ${selectedEntityId === bk.id ? 'entry-card--selected' : ''} ${bk.status === 'planned' ? 'card--proposed' : ''}`}
                              onClick={() => setSelectedEntityId(bk.id)}
                            >
                              <div className="entry-card__head">
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <span className="entry-card__time">
                                      {entry.kind === 'booking_end' ? (endClock ?? '--:--') : startClock}
                                    </span>
                                    {entry.kind === 'booking' && bk.start_timezone && (
                                      <span className="badge">{bk.start_timezone}</span>
                                    )}
                                    {entry.kind === 'booking' && endClock && (
                                      <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                                        → {endClock} {bk.end_timezone ? `(${bk.end_timezone})` : ''}
                                      </span>
                                    )}
                                    <span className="badge badge--transport">
                                      {bookingIcon(bk.type)}
                                      {bk.provider ?? bk.type}
                                    </span>
                                    {spanLabel && <span className="badge badge--accent">{spanLabel}</span>}
                                    {bk.status === 'planned' && (
                                      <span className="badge badge--warn">À confirmer</span>
                                    )}
                                    {bk.booking_ref && (
                                      <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
                                        Réf. {bk.booking_ref}
                                      </span>
                                    )}
                                  </div>
                                  <h4 style={{ margin: '5px 0 2px' }}>{bk.title}</h4>
                                  {(bk.departure_location || bk.arrival_location) && (
                                    <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                                      {bk.departure_location ?? ''} → {bk.arrival_location ?? ''}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="btn btn--sm"
                                  aria-label={`Modifier ${bk.title}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDrawerTarget({
                                      kind: 'booking',
                                      item: bk,
                                      defaultDate: day.date,
                                    });
                                  }}
                                >
                                  <Pencil size={14} />
                                </button>
                              </div>
                              {bk.notes && (
                                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
                                  {bk.notes}
                                </p>
                              )}
                              {renderCardQuickActions({ entityType: 'bookings', item: bk })}
                            </article>
                          </div>
                        );
                      }

                      if (
                        entry.kind === 'accommodation_checkin' ||
                        entry.kind === 'accommodation_checkout'
                      ) {
                        const acc = entry.accommodation;
                        const isCheckIn = entry.kind === 'accommodation_checkin';
                        const stepNum = dayStepNumbers?.get(entryIdx);
                        const hasNextLine = Boolean(
  day.entries[entryIdx + 1] && isPunctualKind(day.entries[entryIdx + 1]!.kind),
);
                        return (
                          <div
                            key={`${entry.kind}-${acc.id}`}
                            className="timeline-row"
                          >
                            <div className="timeline-row__rail">
                              <span className="timeline-pin timeline-pin--accommodation">
                                {stepNum}
                              </span>
                              {hasNextLine && <span className="timeline-row__line" />}
                            </div>
                            <article
                              data-entity-id={acc.id}
                              className={`card entry-card ${selectedEntityId === acc.id ? 'entry-card--selected' : ''} ${acc.status === 'planned' ? 'card--proposed' : ''}`}
                              onClick={() => setSelectedEntityId(acc.id)}
                            >
                              <div className="entry-card__head">
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    {entry.time && <span className="entry-card__time">{entry.time}</span>}
                                    <span className="badge badge--primary">
                                      <BedDouble size={14} />
                                      {isCheckIn ? 'Arrivée' : 'Départ'} ·{' '}
                                      {ACC_TYPE_SHORT_LABELS[acc.accommodation_type ?? 'hotel']}
                                    </span>
                                    {entry.nightsCount > 0 && isCheckIn && (
                                      <span className="badge">
                                        {entry.nightsCount} nuit{entry.nightsCount > 1 ? 's' : ''}
                                      </span>
                                    )}
                                    {acc.status === 'planned' && (
                                      <span className="badge badge--warn">À confirmer</span>
                                    )}
                                    {acc.booking_ref && (
                                      <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
                                        Réf. {acc.booking_ref}
                                      </span>
                                    )}
                                  </div>
                                  <h4 style={{ margin: '5px 0 2px' }}>{acc.name}</h4>
                                  {acc.address && (
                                    <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                                      {acc.address}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="btn btn--sm"
                                  aria-label={`Modifier ${acc.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDrawerTarget({
                                      kind: 'accommodation',
                                      item: acc,
                                      defaultDate: acc.check_in_date,
                                      nextSortOrder: acc.sort_order,
                                    });
                                  }}
                                >
                                  <Pencil size={14} />
                                </button>
                              </div>
                              <div className="entry-card__actions">
                                <a
                                  className="chip-btn"
                                  href={buildGoogleMapsPlaceUrl({
                                    name: acc.name,
                                    address: acc.address,
                                    lat: acc.lat,
                                    lng: acc.lng,
                                    maps_url: acc.maps_url,
                                  })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <ExternalLink size={13} />
                                  Google Maps
                                </a>
                              </div>
                              {renderCardQuickActions({ entityType: 'accommodations', item: acc })}
                            </article>
                          </div>
                        );
                      }

                      const pl = entry.place;
                      const sameSlotPlaces = dayPlaces.filter(
                        (p) => (p.start_local_time ?? '') === (pl.start_local_time ?? ''),
                      );
                      const slotIdx = sameSlotPlaces.findIndex((p) => p.id === pl.id);
                      const stepNum = dayStepNumbers?.get(entryIdx);
                      const hasNextLine = Boolean(
  day.entries[entryIdx + 1] && isPunctualKind(day.entries[entryIdx + 1]!.kind),
);
                      return (
                        <div key={`pl-${pl.id}`} className="timeline-row">
                          <div className="timeline-row__rail">
                            <span className="timeline-pin timeline-pin--place">{stepNum}</span>
                            {hasNextLine && <span className="timeline-row__line" />}
                          </div>
                          <article
                            data-entity-id={pl.id}
                            className={`card entry-card ${selectedEntityId === pl.id ? 'entry-card--selected' : ''} ${pl.status === 'idea' ? 'card--proposed' : ''}`}
                            onClick={() => setSelectedEntityId(pl.id)}
                          >
                            <div className="entry-card__head">
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  {pl.start_local_time && (
                                    <span className="entry-card__time">{pl.start_local_time}</span>
                                  )}
                                  <span className="badge badge--ok">
                                    <MapPin size={13} />
                                    {PLACE_CATEGORY_LABELS[pl.category]}
                                  </span>
                                  {pl.status === 'confirmed' && (
                                    <span className="badge badge--ok">Confirmé</span>
                                  )}
                                  {pl.status === 'idea' && (
                                    <span className="badge badge--warn">Idée</span>
                                  )}
                                  {pl.provider && <span className="badge">{pl.provider}</span>}
                                  {pl.booking_ref && (
                                    <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
                                      Réf. {pl.booking_ref}
                                    </span>
                                  )}
                                </div>
                                <h4 style={{ margin: '5px 0 2px' }}>{pl.title}</h4>
                                {pl.description && (
                                  <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                                    {pl.description}
                                  </div>
                                )}
                              </div>
                              <div
                                style={{ display: 'flex', gap: 4, alignItems: 'center' }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {sameSlotPlaces.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn--sm"
                                      aria-label={`Monter ${pl.title}`}
                                      disabled={slotIdx <= 0}
                                      onClick={() =>
                                        void handleReorderPlace(sameSlotPlaces, slotIdx, -1)
                                      }
                                    >
                                      <ArrowUp size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn--sm"
                                      aria-label={`Descendre ${pl.title}`}
                                      disabled={slotIdx >= sameSlotPlaces.length - 1}
                                      onClick={() =>
                                        void handleReorderPlace(sameSlotPlaces, slotIdx, 1)
                                      }
                                    >
                                      <ArrowDown size={13} />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="btn btn--sm"
                                  aria-label={`Modifier ${pl.title}`}
                                  onClick={() =>
                                    setDrawerTarget({
                                      kind: 'place',
                                      item: pl,
                                      defaultDate: day.date,
                                    })
                                  }
                                >
                                  <Pencil size={14} />
                                </button>
                              </div>
                            </div>
                            <div
                              className="entry-card__actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {(pl.address || pl.lat !== null || pl.maps_url) && (
                                <a
                                  className="chip-btn"
                                  href={buildGoogleMapsPlaceUrl({
                                    name: pl.title,
                                    address: pl.address,
                                    lat: pl.lat,
                                    lng: pl.lng,
                                    maps_url: pl.maps_url,
                                  })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <ExternalLink size={13} />
                                  Google Maps
                                </a>
                              )}
                              <select
                                aria-label={`Déplacer ${pl.title} vers un autre jour`}
                                className="select select--compact"
                                value={pl.day_date ?? ''}
                                onChange={(e) => void handleMovePlaceToDay(pl, e.target.value)}
                              >
                                <option value="">Mettre en idée</option>
                                {grouped.days.map((d, i) => (
                                  <option key={d.date} value={d.date}>
                                    J{i + 1} · {d.date}{d.city ? ` (${d.city})` : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {renderCardQuickActions({ entityType: 'places_activities', item: pl })}
                          </article>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <aside className="split-workspace__map" aria-label="Carte synchronisée du roadbook">
          {(isDesktop || mobileShowMap) && (
            <div className="split-map-sticky">
              <InteractiveTripMap
                bundle={bundle}
                filterDayDate={dayFilter}
                selectedEntityId={selectedEntityId}
                markerNumbers={markerNumbers}
                onSelectEntity={handleSelectMarkerFromMap}
                height={560}
                ariaLabel="Carte synchronisée avec le Roadbook"
              />
            </div>
          )}
        </aside>
      </div>

      {drawerTarget && (
        <ItemFormDrawer
          repository={repository}
          tripId={bundle.trip.id}
          target={drawerTarget}
          linkedBudgetItem={activeLinkedBudget}
          linkedBudgetItems={
            drawerTarget.item ? (budgetsByEntity.get(drawerTarget.item.id) ?? []) : []
          }
          attachments={drawerTarget.item ? attachmentsFor(drawerTarget.item.id) : []}
          onOpenAttachment={onOpenAttachment}
          onClose={() => setDrawerTarget(null)}
        />
      )}

      {costTarget && (
        <ReservationCostModal
          repository={repository}
          tripId={bundle.trip.id}
          target={costTarget}
          linkedBudgets={budgetsByEntity.get(describeCostTarget(costTarget).entityId) ?? []}
          onClose={() => setCostTarget(null)}
        />
      )}
    </div>
  );
}
