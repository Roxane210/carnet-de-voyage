import {
  ALLOWED_ATTACHMENT_MIMES,
  MAX_ATTACHMENT_BYTES,
  diffLocalDatesDays,
  type Accommodation,
  type AccommodationType,
  type Attachment,
  type AttachmentMimeType,
  type Booking,
  type LinkableEntityType,
  type PlaceActivity,
  type PlaceCategory,
  type PlaceStatus,
  type ReservationStatus,
} from '@carnet-de-route/shared';
import {
  Ban,
  Check,
  Copy,
  FileText,
  MapPin,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import type { DataRepository, TripBundle } from '../../data/repository.js';
import { ItemFormDrawer, type DrawerTarget } from '../roadbook/ItemFormDrawer.js';

interface BookingsDocumentsTabProps {
  repository: DataRepository;
  bundle: TripBundle;
  onOpenAttachment: (attachment: Attachment) => void;
}

type FilterKind =
  | 'all'
  | 'accommodations'
  | 'flight'
  | 'train'
  | 'rental'
  | 'shows_visits'
  | 'cancelled';

const ACC_TYPE_LABELS: Record<AccommodationType, string> = {
  hotel: 'Hôtel',
  airbnb: 'Airbnb',
  family: 'Famille',
  camping: 'Camping',
  other: 'Hébergement',
};

const PLACE_CATEGORY_LABELS: Record<PlaceCategory, string> = {
  show: 'Spectacle / Concert',
  sight: 'Monument / Visite',
  restaurant: 'Restaurant / Café',
  activity: 'Activité',
  note: 'Note libre',
  other: 'Autre',
};

function formatEur(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

function statusBadge(status: ReservationStatus) {
  if (status === 'cancelled') {
    return <span className="badge badge--danger">Annulée</span>;
  }
  if (status === 'planned') {
    return <span className="badge badge--warn">À confirmer</span>;
  }
  return <span className="badge badge--ok">Confirmée</span>;
}

function placeStatusBadge(status: PlaceStatus) {
  switch (status) {
    case 'cancelled':
      return <span className="badge badge--danger">Annulée</span>;
    case 'confirmed':
      return <span className="badge badge--ok">Confirmée</span>;
    case 'done':
      return <span className="badge badge--ok">Faite</span>;
    case 'idea':
      return <span className="badge badge--warn">Idée</span>;
    case 'planned':
      return <span className="badge badge--warn">Planifiée</span>;
  }
}

export function BookingsDocumentsTab({
  repository,
  bundle,
  onOpenAttachment,
}: BookingsDocumentsTabProps) {
  const [filter, setFilter] = useState<FilterKind>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget | null>(null);

  const findLinkedBudget = (entityId: string) =>
    bundle.budgetItems.find((b) => b.linked_entity_id === entityId && b.deleted_at === null) ??
    null;

  const handleCopyRef = async (id: string, refText: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(refText);
      }
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setCopiedId(null);
    }
  };

  const handleUpload = async (
    entityType: LinkableEntityType,
    entityId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    setUploadError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!ALLOWED_ATTACHMENT_MIMES.includes(file.type as AttachmentMimeType)) {
      setUploadError(
        `Format non autorisé (${file.type || 'inconnu'}). Utilisez PDF, JPG, PNG ou WebP.`,
      );
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setUploadError('Le fichier dépasse la limite de 20 Mo.');
      return;
    }

    await repository.addAttachment(bundle.trip.id, entityType, entityId, {
      filename: file.name,
      mimeType: file.type as AttachmentMimeType,
      blob: file,
    });
  };

  const handleToggleCancelAccommodation = async (acc: Accommodation) => {
    const nextStatus: ReservationStatus = acc.status === 'cancelled' ? 'confirmed' : 'cancelled';
    if (
      nextStatus === 'cancelled' &&
      !window.confirm(
        `Annuler l'hébergement « ${acc.name} » ? Il sera retiré du Roadbook et du Budget total (réactivable ici).`,
      )
    ) {
      return;
    }
    await repository.saveAccommodation({ ...acc, status: nextStatus });
  };

  const handleDeleteAccommodation = async (acc: Accommodation) => {
    if (!window.confirm(`Supprimer définitivement l'hébergement « ${acc.name} » ?`)) return;
    const linked = bundle.budgetItems.filter(
      (b) => b.linked_entity_id === acc.id && b.deleted_at === null,
    );
    for (const item of linked) {
      await repository.deleteBudgetItem(item.id);
    }
    await repository.deleteAccommodation(acc.id);
  };

  const handleToggleCancelBooking = async (bk: Booking) => {
    const nextStatus: ReservationStatus = bk.status === 'cancelled' ? 'confirmed' : 'cancelled';
    if (
      nextStatus === 'cancelled' &&
      !window.confirm(
        `Annuler la réservation « ${bk.title} » ? Elle sera retirée du Roadbook et du Budget total (réactivable ici).`,
      )
    ) {
      return;
    }
    await repository.saveBooking({ ...bk, status: nextStatus });
  };

  const handleDeleteBooking = async (bk: Booking) => {
    if (!window.confirm(`Supprimer définitivement la réservation « ${bk.title} » ?`)) return;
    const linked = bundle.budgetItems.filter(
      (b) => b.linked_entity_id === bk.id && b.deleted_at === null,
    );
    for (const item of linked) {
      await repository.deleteBudgetItem(item.id);
    }
    await repository.deleteBooking(bk.id);
  };

  const handleToggleCancelPlace = async (pl: PlaceActivity) => {
    const nextStatus: PlaceStatus = pl.status === 'cancelled' ? 'confirmed' : 'cancelled';
    if (
      nextStatus === 'cancelled' &&
      !window.confirm(
        `Annuler « ${pl.title} » ? Cette fiche sera retirée du Roadbook et du Budget total (réactivable ici).`,
      )
    ) {
      return;
    }
    await repository.savePlaceActivity({ ...pl, status: nextStatus });
  };

  const handleDeletePlace = async (pl: PlaceActivity) => {
    if (!window.confirm(`Supprimer définitivement « ${pl.title} » ?`)) return;
    const linked = bundle.budgetItems.filter(
      (b) => b.linked_entity_id === pl.id && b.deleted_at === null,
    );
    for (const item of linked) {
      await repository.deleteBudgetItem(item.id);
    }
    await repository.deletePlaceActivity(pl.id);
  };

  const renderAttachmentsBlock = (entityType: LinkableEntityType, entityId: string) => {
    const items = bundle.attachments.filter(
      (att) => att.entity_id === entityId && att.deleted_at === null,
    );

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {items.map((att) => (
            <div key={att.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => onOpenAttachment(att)}
              >
                <FileText size={14} />
                {att.filename}
              </button>
              <button
                type="button"
                className="btn btn--sm btn--danger"
                aria-label={`Supprimer ${att.filename}`}
                onClick={() => {
                  if (window.confirm(`Supprimer le document « ${att.filename} » ?`)) {
                    void repository.deleteAttachment(att.id);
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}

          <label className="btn btn--sm" style={{ cursor: 'pointer' }}>
            <Paperclip size={14} />
            Joindre PDF / Photo
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              style={{ display: 'none' }}
              onChange={(e) => void handleUpload(entityType, entityId, e)}
            />
          </label>
        </div>
      </div>
    );
  };

  const bookablePlaces = bundle.places.filter(
    (pl) =>
      pl.category === 'show' ||
      pl.category === 'sight' ||
      pl.category === 'activity' ||
      pl.category === 'restaurant' ||
      Boolean(pl.booking_ref) ||
      Boolean(pl.provider) ||
      bundle.attachments.some((att) => att.entity_id === pl.id && att.deleted_at === null) ||
      Boolean(findLinkedBudget(pl.id)),
  );

  const cancelledCount =
    bundle.accommodations.filter((a) => a.status === 'cancelled').length +
    bundle.bookings.filter((b) => b.status === 'cancelled').length +
    bundle.places.filter((p) => p.status === 'cancelled').length;

  const filteredAccommodations = bundle.accommodations.filter((acc) => {
    if (filter === 'cancelled') return acc.status === 'cancelled';
    if (filter === 'all' || filter === 'accommodations') return true;
    return false;
  });

  const filteredBookings = bundle.bookings.filter((bk) => {
    if (filter === 'cancelled') return bk.status === 'cancelled';
    if (filter === 'all') return true;
    if (filter === 'accommodations') return false;
    if (filter === 'shows_visits') return bk.type === 'ticket';
    if (filter === 'rental') return bk.type === 'car_rental' || bk.type === 'other_rental';
    return bk.type === filter;
  });

  const filteredPlaces =
    filter === 'cancelled'
      ? bundle.places.filter((pl) => pl.status === 'cancelled')
      : filter === 'all' || filter === 'shows_visits'
        ? bookablePlaces
        : [];

  const activeLinkedBudget = drawerTarget?.item ? findLinkedBudget(drawerTarget.item.id) : null;
  const activeDrawerAttachments = drawerTarget?.item
    ? bundle.attachments.filter(
        (att) => att.entity_id === drawerTarget.item!.id && att.deleted_at === null,
      )
    : [];

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {(
            [
              ['all', 'Tout voir'],
              ['accommodations', 'Hébergements'],
              ['flight', 'Vols'],
              ['train', 'Trains'],
              ['rental', 'Locations'],
              ['shows_visits', 'Spectacles / Visites'],
              ['cancelled', `Annulées (${cancelledCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn btn--sm ${filter === key ? 'btn--primary' : ''}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn--sm btn--primary"
            onClick={() =>
              setDrawerTarget({
                kind: 'accommodation',
                defaultDate: bundle.trip.start_date,
                nextSortOrder: bundle.accommodations.length,
              })
            }
          >
            <Plus size={14} />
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
            <Plus size={14} />
            Transport / Location
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() =>
              setDrawerTarget({
                kind: 'place',
                defaultDate: bundle.trip.start_date,
                defaultCategory: 'show',
                allowKindSwitch: true,
                nextSortOrder: bundle.accommodations.length,
              })
            }
          >
            <Plus size={14} />
            Spectacle / Visite
          </button>
        </div>
      </div>

      {uploadError && (
        <div
          className="card"
          style={{ marginBottom: 12, borderColor: 'var(--danger)', background: 'var(--danger-soft)' }}
        >
          {uploadError}
        </div>
      )}

      <div className="timeline-list">
        {filteredAccommodations.map((acc) => {
          const nights = Math.max(0, diffLocalDatesDays(acc.check_in_date, acc.check_out_date));
          const linkedBudget = findLinkedBudget(acc.id);
          const isCancelled = acc.status === 'cancelled';
          return (
            <article
              key={acc.id}
              className={`card ${isCancelled ? 'card--cancelled' : acc.status === 'planned' ? 'card--proposed' : ''}`}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span className="badge badge--primary">
                      {ACC_TYPE_LABELS[acc.accommodation_type ?? 'hotel']}
                    </span>
                    {statusBadge(acc.status ?? 'confirmed')}
                    {acc.city && (
                      <span className="badge">
                        <MapPin size={12} />
                        {acc.city}
                      </span>
                    )}
                    {nights > 0 && (
                      <span className="badge">
                        {nights} nuit{nights > 1 ? 's' : ''}
                      </span>
                    )}
                    {linkedBudget && (
                      <span className="badge badge--accent">
                        {formatEur(linkedBudget.actual_eur_cents || linkedBudget.planned_eur_cents)}
                      </span>
                    )}
                  </div>
                  <h3
                    style={{
                      margin: '6px 0 2px',
                      textDecoration: isCancelled ? 'line-through' : undefined,
                    }}
                  >
                    {acc.name}
                  </h3>
                  <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                    Du {acc.check_in_date} ({acc.check_in_time ?? '--:--'}) au {acc.check_out_date} (
                    {acc.check_out_time ?? '--:--'})
                  </div>
                  {acc.address && <div style={{ fontSize: '0.88rem' }}>{acc.address}</div>}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {acc.booking_ref && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => void handleCopyRef(acc.id, acc.booking_ref!)}
                    >
                      {copiedId === acc.id ? <Check size={14} /> : <Copy size={14} />}
                      <span style={{ fontFamily: 'var(--font-mono)' }}>{acc.booking_ref}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      setDrawerTarget({
                        kind: 'accommodation',
                        item: acc,
                        defaultDate: acc.check_in_date,
                        nextSortOrder: acc.sort_order,
                      })
                    }
                  >
                    <Pencil size={14} />
                    Modifier
                  </button>
                  <button
                    type="button"
                    className={`btn btn--sm ${isCancelled ? '' : 'btn--danger'}`}
                    onClick={() => void handleToggleCancelAccommodation(acc)}
                  >
                    {isCancelled ? <RotateCcw size={14} /> : <Ban size={14} />}
                    {isCancelled ? 'Réactiver' : 'Annuler'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--danger"
                    aria-label={`Supprimer ${acc.name}`}
                    onClick={() => void handleDeleteAccommodation(acc)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {renderAttachmentsBlock('accommodations', acc.id)}
            </article>
          );
        })}

        {filteredBookings.map((bk) => {
          const startDate = bk.start_local_datetime.slice(0, 10);
          const endDate = bk.end_local_datetime ? bk.end_local_datetime.slice(0, 10) : null;
          const spanDays =
            endDate && endDate > startDate ? diffLocalDatesDays(startDate, endDate) + 1 : 0;
          const linkedBudget = findLinkedBudget(bk.id);
          const isCancelled = bk.status === 'cancelled';

          return (
            <article
              key={bk.id}
              className={`card ${isCancelled ? 'card--cancelled' : bk.status === 'planned' ? 'card--proposed' : ''}`}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span className="badge badge--primary">{bk.provider ?? bk.type}</span>
                    {statusBadge(bk.status ?? 'confirmed')}
                    {spanDays > 1 && <span className="badge">{spanDays} jours</span>}
                    {linkedBudget && (
                      <span className="badge badge--accent">
                        {formatEur(linkedBudget.actual_eur_cents || linkedBudget.planned_eur_cents)}
                      </span>
                    )}
                  </div>
                  <h3
                    style={{
                      margin: '6px 0 2px',
                      textDecoration: isCancelled ? 'line-through' : undefined,
                    }}
                  >
                    {bk.title}
                  </h3>
                  <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                    Début : {bk.start_local_datetime.replace('T', ' ')}
                    {bk.start_timezone ? ` (${bk.start_timezone})` : ''}
                  </div>
                  {bk.end_local_datetime && (
                    <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                      Fin : {bk.end_local_datetime.replace('T', ' ')}
                      {bk.end_timezone ? ` (${bk.end_timezone})` : ''}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {bk.booking_ref && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => void handleCopyRef(bk.id, bk.booking_ref!)}
                    >
                      {copiedId === bk.id ? <Check size={14} /> : <Copy size={14} />}
                      <span style={{ fontFamily: 'var(--font-mono)' }}>{bk.booking_ref}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      setDrawerTarget({
                        kind: 'booking',
                        item: bk,
                        defaultDate: startDate,
                      })
                    }
                  >
                    <Pencil size={14} />
                    Modifier
                  </button>
                  <button
                    type="button"
                    className={`btn btn--sm ${isCancelled ? '' : 'btn--danger'}`}
                    onClick={() => void handleToggleCancelBooking(bk)}
                  >
                    {isCancelled ? <RotateCcw size={14} /> : <Ban size={14} />}
                    {isCancelled ? 'Réactiver' : 'Annuler'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--danger"
                    aria-label={`Supprimer ${bk.title}`}
                    onClick={() => void handleDeleteBooking(bk)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {renderAttachmentsBlock('bookings', bk.id)}
            </article>
          );
        })}

        {filteredPlaces.map((pl) => {
          const linkedBudget = findLinkedBudget(pl.id);
          const isCancelled = pl.status === 'cancelled';

          return (
            <article
              key={pl.id}
              className={`card ${isCancelled ? 'card--cancelled' : pl.status === 'idea' || pl.status === 'planned' ? 'card--proposed' : ''}`}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span className="badge badge--primary">
                      {PLACE_CATEGORY_LABELS[pl.category]}
                    </span>
                    {placeStatusBadge(pl.status)}
                    {pl.provider && <span className="badge">{pl.provider}</span>}
                    {linkedBudget && (
                      <span className="badge badge--accent">
                        {formatEur(linkedBudget.actual_eur_cents || linkedBudget.planned_eur_cents)}
                      </span>
                    )}
                  </div>
                  <h3
                    style={{
                      margin: '6px 0 2px',
                      textDecoration: isCancelled ? 'line-through' : undefined,
                    }}
                  >
                    {pl.title}
                  </h3>
                  <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                    {pl.day_date ? `Le ${pl.day_date}` : 'Non planifié (idée)'}
                    {pl.start_local_time ? ` à ${pl.start_local_time}` : ''}
                  </div>
                  {pl.description && (
                    <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                      {pl.description}
                    </div>
                  )}
                  {pl.address && <div style={{ fontSize: '0.88rem' }}>{pl.address}</div>}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {pl.booking_ref && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => void handleCopyRef(pl.id, pl.booking_ref!)}
                    >
                      {copiedId === pl.id ? <Check size={14} /> : <Copy size={14} />}
                      <span style={{ fontFamily: 'var(--font-mono)' }}>{pl.booking_ref}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      setDrawerTarget({
                        kind: 'place',
                        item: pl,
                        defaultDate: pl.day_date,
                      })
                    }
                  >
                    <Pencil size={14} />
                    Modifier
                  </button>
                  <button
                    type="button"
                    className={`btn btn--sm ${isCancelled ? '' : 'btn--danger'}`}
                    onClick={() => void handleToggleCancelPlace(pl)}
                  >
                    {isCancelled ? <RotateCcw size={14} /> : <Ban size={14} />}
                    {isCancelled ? 'Réactiver' : 'Annuler'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--danger"
                    aria-label={`Supprimer ${pl.title}`}
                    onClick={() => void handleDeletePlace(pl)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {renderAttachmentsBlock('places_activities', pl.id)}
            </article>
          );
        })}

        {filteredAccommodations.length === 0 &&
          filteredBookings.length === 0 &&
          filteredPlaces.length === 0 && (
            <div className="card" style={{ color: 'var(--muted)' }}>
              Aucune réservation dans ce filtre.
            </div>
          )}
      </div>

      {drawerTarget && (
        <ItemFormDrawer
          repository={repository}
          tripId={bundle.trip.id}
          target={drawerTarget}
          linkedBudgetItem={activeLinkedBudget}
          attachments={activeDrawerAttachments}
          onOpenAttachment={onOpenAttachment}
          onClose={() => setDrawerTarget(null)}
        />
      )}
    </div>
  );
}
