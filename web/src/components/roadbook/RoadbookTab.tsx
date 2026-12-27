import {
  buildGoogleMapsPlaceUrl,
  groupRoadbookByDay,
  type Attachment,
  type Booking,
} from '@carnet-de-route/shared';
import {
  BedDouble,
  ExternalLink,
  FileText,
  MapPin,
  Pencil,
  Plane,
  Plus,
  Train,
  Car,
} from 'lucide-react';
import { useState } from 'react';
import type { DataRepository, TripBundle } from '../../data/repository.js';
import { AccommodationLegCard } from './AccommodationLegCard.js';
import { ItemFormDrawer, type DrawerTarget } from './ItemFormDrawer.js';

interface RoadbookTabProps {
  repository: DataRepository;
  bundle: TripBundle;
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

export function RoadbookTab({ repository, bundle, onOpenAttachment }: RoadbookTabProps) {
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget | null>(null);

  const grouped = groupRoadbookByDay(
    bundle.trip,
    bundle.accommodations,
    bundle.accommodationLegs,
    bundle.bookings,
    bundle.places,
  );

  const attachmentsFor = (entityId: string) =>
    bundle.attachments.filter((att) => att.entity_id === entityId && att.deleted_at === null);

  const renderAttachmentButtons = (entityId: string) => {
    const atts = attachmentsFor(entityId);
    if (atts.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {atts.map((att) => (
          <button
            key={att.id}
            type="button"
            className="btn btn--sm"
            onClick={() => onOpenAttachment?.(att)}
          >
            <FileText size={14} />
            {att.filename}
          </button>
        ))}
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() =>
            setDrawerTarget({
              kind: 'accommodation',
              defaultDate: bundle.trip.start_date,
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
              defaultDate: bundle.trip.start_date,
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
              defaultDate: bundle.trip.start_date,
            })
          }
        >
          <Plus size={15} />
          Étape / Note / POI
        </button>
      </div>

      {grouped.days.map((day, idx) => (
        <section key={day.date} className="day-section">
          <div className="day-section__title">
            <span>
              Jour {idx + 1} · {day.date}
            </span>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() =>
                setDrawerTarget({
                  kind: 'place',
                  defaultDate: day.date,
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

                if (entry.kind === 'booking') {
                  const bk = entry.booking;
                  const startClock = bk.start_local_datetime.slice(11, 16);
                  const endClock = bk.end_local_datetime
                    ? bk.end_local_datetime.slice(11, 16)
                    : null;
                  return (
                    <article key={`bk-${bk.id}-${entryIdx}`} className="card entry-card">
                      <div className="entry-card__head">
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="entry-card__time">{startClock}</span>
                            {bk.start_timezone && (
                              <span className="badge">{bk.start_timezone}</span>
                            )}
                            {endClock && (
                              <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>
                                → {endClock} {bk.end_timezone ? `(${bk.end_timezone})` : ''}
                              </span>
                            )}
                            <span className="badge badge--primary">
                              {bookingIcon(bk.type)}
                              {bk.provider ?? bk.type}
                            </span>
                            {bk.booking_ref && (
                              <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
                                Réf. {bk.booking_ref}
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
                          onClick={() =>
                            setDrawerTarget({
                              kind: 'booking',
                              item: bk,
                              defaultDate: day.date,
                            })
                          }
                        >
                          <Pencil size={14} />
                        </button>
                      </div>
                      {bk.notes && (
                        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--muted)' }}>
                          {bk.notes}
                        </p>
                      )}
                      {renderAttachmentButtons(bk.id)}
                    </article>
                  );
                }

                if (
                  entry.kind === 'accommodation_checkin' ||
                  entry.kind === 'accommodation_checkout'
                ) {
                  const acc = entry.accommodation;
                  const isCheckIn = entry.kind === 'accommodation_checkin';
                  return (
                    <article key={`${entry.kind}-${acc.id}`} className="card entry-card">
                      <div className="entry-card__head">
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {entry.time && <span className="entry-card__time">{entry.time}</span>}
                            <span className="badge badge--ok">
                              <BedDouble size={14} />
                              {isCheckIn ? 'Arrivée hébergement' : 'Départ hébergement'}
                            </span>
                            {acc.booking_ref && (
                              <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
                                Réf. {acc.booking_ref}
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
                          onClick={() =>
                            setDrawerTarget({
                              kind: 'accommodation',
                              item: acc,
                              defaultDate: day.date,
                              nextSortOrder: acc.sort_order,
                            })
                          }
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
                        >
                          <ExternalLink size={14} />
                          Google Maps
                        </a>
                      </div>
                      {renderAttachmentButtons(acc.id)}
                    </article>
                  );
                }

                const pl = entry.place;
                return (
                  <article key={`pl-${pl.id}`} className="card entry-card">
                    <div className="entry-card__head">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {pl.start_local_time && (
                            <span className="entry-card__time">{pl.start_local_time}</span>
                          )}
                          <span className="badge">
                            <MapPin size={13} />
                            {pl.category}
                          </span>
                        </div>
                        <h4 style={{ margin: '6px 0 2px' }}>{pl.title}</h4>
                        {pl.description && (
                          <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                            {pl.description}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn--sm"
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
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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
                    </div>
                    {renderAttachmentButtons(pl.id)}
                  </article>
                );
              })
            )}
          </div>
        </section>
      ))}

      {drawerTarget && (
        <ItemFormDrawer
          repository={repository}
          tripId={bundle.trip.id}
          target={drawerTarget}
          onClose={() => setDrawerTarget(null)}
        />
      )}
    </div>
  );
}
