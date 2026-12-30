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
  Check,
  ChevronDown,
  ChevronRight,
  Euro,
  ExternalLink,
  FileText,
  Lightbulb,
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
import { AttachmentUploadButton } from '../bookings/AttachmentUploadButton.js';
import { ReservationCostModal } from '../bookings/ReservationCostModal.js';
import { InteractiveTripMap } from '../map/InteractiveTripMap.js';
import { AccommodationLegCard } from './AccommodationLegCard.js';
import { ItemFormDrawer, type DrawerTarget } from './ItemFormDrawer.js';

interface RoadbookTabProps {
  repository: DataRepository;
  bundle: TripBundle;
  initialDayFilter?: string | null;
  onOpenAttachment?: (attachment: Attachment) => void;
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
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}
        onClick={(e) => e.stopPropagation()}
      >
        {atts.map((att) => (
          <button
            key={att.id}
            type="button"
            className="btn btn--sm btn--primary"
            onClick={() => onOpenAttachment?.(att)}
          >
            <FileText size={14} />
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
          className="btn btn--sm"
          aria-label={
            amountCents > 0
              ? `Modifier le coût de ${info.title} (${formatEur(amountCents)})`
              : `Ajouter un coût pour ${info.title}`
          }
          onClick={() => setCostTarget(costEntity)}
        >
          <Euro size={13} />
          {amountCents > 0 ? `Coût : ${formatEur(amountCents)}` : '+ Coût (€)'}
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
            className="btn btn--primary btn--sm"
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
            className="btn btn--sm mobile-map-toggle"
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
      {grouped.unscheduledIdeas.length > 0 && (
        <section className="card backlog-drawer" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className="backlog-drawer__toggle"
            onClick={() => setBacklogOpen((o) => !o)}
            aria-expanded={backlogOpen}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
              {backlogOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              <Lightbulb size={16} />
              Idées non planifiées ({grouped.unscheduledIdeas.length})
            </span>
            <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
              {backlogOpen ? 'Replier' : 'Déplier pour placer sur un jour'}
            </span>
          </button>

          {backlogOpen && (
            <div className="timeline-list" style={{ marginTop: 10 }}>
              {grouped.unscheduledIdeas.map((idea) => (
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
                          void handleMovePlaceToDay(idea, e.target.value);
                        }
                      }}
                    >
                      <option value="">Placer sur…</option>
                      {grouped.days.map((d, idx) => (
                        <option key={d.date} value={d.date}>
                          Jour {idx + 1} ({d.date}{d.city ? ` · ${d.city}` : ''})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn--sm"
                      aria-label={`Modifier ${idea.title}`}
                      onClick={() =>
                        setDrawerTarget({
                          kind: 'place',
                          item: idea,
                          defaultDate: null,
                        })
                      }
                    >
                      <Pencil size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Split-screen : Roadbook à gauche + Carte synchronisée à droite sur PC/Tablette */}
      <div className={`split-workspace ${mobileShowMap ? 'split-workspace--map-mobile' : ''}`}>
        <div className="split-workspace__list">
          {visibleDays.map((day) => {
            const globalDayIdx = grouped.days.findIndex((d) => d.date === day.date);
            const dayPlaces = day.entries
              .filter((e): e is Extract<typeof e, { kind: 'place' }> => e.kind === 'place')
              .map((e) => e.place);

            return (
              <section key={day.date} className="day-section">
                <div className="day-section__title">
                  <div className="day-section__heading">
                    <span>
                      Jour {globalDayIdx + 1} · {day.date}
                    </span>

                    {editingCityDate === day.date ? (
                      <span className="day-city-editor">
                        <input
                          aria-label={`Ville prévue pour le ${day.date}`}
                          className="input input--inline"
                          placeholder="Ville prévue (ex. Milan)"
                          value={draftCity}
                          onChange={(e) => setDraftCity(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveManualDayCity(day.date);
                            } else if (e.key === 'Escape') {
                              setEditingCityDate(null);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn--sm btn--primary"
                          onClick={() => void handleSaveManualDayCity(day.date)}
                        >
                          <Check size={14} />
                          OK
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={`badge ${day.citySource === 'accommodation' ? 'badge--primary' : day.citySource === 'manual' ? 'badge--warn' : ''}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        title={
                          day.citySource === 'accommodation'
                            ? 'Ville issue de votre hébergement (cliquez pour modifier la fiche hébergement)'
                            : 'Cliquez pour définir ou modifier la ville prévue ce jour'
                        }
                        onClick={() => {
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
                      >
                        <MapPin size={12} />
                        {day.city ? day.city : '+ Ville'}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn--sm btn--ghost"
                    onClick={() =>
                      setDrawerTarget({
                        kind: 'place',
                        defaultDate: day.date,
                        defaultCity: day.city,
                        nextSortOrder: bundle.accommodations.length,
                        allowKindSwitch: true,
                      })
                    }
                  >
                    <Plus size={14} />
                    Étape
                  </button>
                </div>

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
                        const linkedBudget = findLinkedBudget(bk.id);
                        const spanLabel =
                          entry.kind === 'booking_start'
                            ? `Début · ${entry.totalDays} jours`
                            : entry.kind === 'booking_end'
                              ? `Fin / Restitution · ${entry.totalDays} jours`
                              : null;

                        return (
                          <article
                            key={`${entry.kind}-${bk.id}-${entryIdx}`}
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
                                    <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>
                                      → {endClock} {bk.end_timezone ? `(${bk.end_timezone})` : ''}
                                    </span>
                                  )}
                                  <span className="badge badge--primary">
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
                                  {linkedBudget && (
                                    <span className="badge">
                                      {formatEur(linkedBudget.actual_eur_cents || linkedBudget.planned_eur_cents)}
                                    </span>
                                  )}
                                </div>
                                <h4 style={{ margin: '6px 0 2px' }}>{bk.title}</h4>
                                {(bk.departure_location || bk.arrival_location) && (
                                  <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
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
                              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--muted)' }}>
                                {bk.notes}
                              </p>
                            )}
                            {renderCardQuickActions({ entityType: 'bookings', item: bk })}
                          </article>
                        );
                      }

                      if (
                        entry.kind === 'accommodation_checkin' ||
                        entry.kind === 'accommodation_checkout'
                      ) {
                        const acc = entry.accommodation;
                        const isCheckIn = entry.kind === 'accommodation_checkin';
                        const linkedBudget = findLinkedBudget(acc.id);
                        return (
                          <article
                            key={`${entry.kind}-${acc.id}`}
                            data-entity-id={acc.id}
                            className={`card entry-card ${selectedEntityId === acc.id ? 'entry-card--selected' : ''} ${acc.status === 'planned' ? 'card--proposed' : ''}`}
                            onClick={() => setSelectedEntityId(acc.id)}
                          >
                            <div className="entry-card__head">
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  {entry.time && <span className="entry-card__time">{entry.time}</span>}
                                  <span className="badge badge--ok">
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
                                  {linkedBudget && isCheckIn && (
                                    <span className="badge badge--accent">
                                      {formatEur(linkedBudget.actual_eur_cents || linkedBudget.planned_eur_cents)}
                                    </span>
                                  )}
                                </div>
                                <h4 style={{ margin: '6px 0 2px' }}>{acc.name}</h4>
                                {acc.address && (
                                  <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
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
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                              <a
                                className="btn btn--sm"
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
                                <ExternalLink size={14} />
                                Google Maps
                              </a>
                            </div>
                            {renderCardQuickActions({ entityType: 'accommodations', item: acc })}
                          </article>
                        );
                      }

                      const pl = entry.place;
                      const sameSlotPlaces = dayPlaces.filter(
                        (p) => (p.start_local_time ?? '') === (pl.start_local_time ?? ''),
                      );
                      const slotIdx = sameSlotPlaces.findIndex((p) => p.id === pl.id);
                      const linkedPlaceBudget = findLinkedBudget(pl.id);
                      return (
                        <article
                          key={`pl-${pl.id}`}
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
                                <span className="badge badge--primary">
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
                                {linkedPlaceBudget && (
                                  <span className="badge badge--accent">
                                    {formatEur(
                                      linkedPlaceBudget.actual_eur_cents ||
                                        linkedPlaceBudget.planned_eur_cents,
                                    )}
                                  </span>
                                )}
                              </div>
                              <h4 style={{ margin: '6px 0 2px' }}>{pl.title}</h4>
                              {pl.description && (
                                <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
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
                            style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {(pl.address || pl.lat !== null || pl.maps_url) && (
                              <a
                                className="btn btn--sm"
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
                                <ExternalLink size={14} />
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
                onSelectEntity={handleSelectMarkerFromMap}
                height={540}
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
