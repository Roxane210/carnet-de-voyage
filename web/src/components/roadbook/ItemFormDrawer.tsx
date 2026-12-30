import {
  ACCOMMODATION_TYPES,
  BOOKING_TYPES,
  PLACE_CATEGORIES,
  PLACE_STATUSES,
  RESERVATION_STATUSES,
  addLocalDateDays,
  parseGoogleMapsCoordinates,
  type Accommodation,
  type AccommodationType,
  type Attachment,
  type Booking,
  type BookingType,
  type BudgetCategory,
  type BudgetItem,
  type LinkableEntityType,
  type PlaceActivity,
  type PlaceCategory,
  type PlaceStatus,
  type ReservationStatus,
} from '@carnet-de-route/shared';
import { BedDouble, Car, FileText, MapPin, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AttachmentUploadInput, DataRepository } from '../../data/repository.js';
import {
  ACC_TYPE_LABELS,
  BOOKING_LABELS,
  PLACE_CATEGORY_LABELS,
  PLACE_STATUS_LABELS,
  RESERVATION_STATUS_LABELS,
  centsToInputValue,
} from '../../utils/format.js';
import {
  defaultBudgetCategoryForBooking,
  defaultBudgetCategoryForPlace,
  parseOptionalEurInput,
  saveLinkedBudgetCost,
} from '../../utils/linked-budget.js';
import { AttachmentUploadButton } from '../bookings/AttachmentUploadButton.js';

export type DrawerTarget =
  | {
      kind: 'accommodation';
      item?: Accommodation;
      defaultDate: string;
      defaultCity?: string | null;
      nextSortOrder: number;
      allowKindSwitch?: boolean;
    }
  | {
      kind: 'booking';
      item?: Booking;
      defaultDate: string;
      defaultCity?: string | null;
      nextSortOrder?: number;
      allowKindSwitch?: boolean;
    }
  | {
      kind: 'place';
      item?: PlaceActivity;
      defaultDate: string | null;
      defaultCity?: string | null;
      defaultCategory?: PlaceCategory;
      nextSortOrder?: number;
      allowKindSwitch?: boolean;
    };

interface ItemFormDrawerProps {
  repository: DataRepository;
  tripId: string;
  target: DrawerTarget;
  linkedBudgetItem?: BudgetItem | null;
  linkedBudgetItems?: BudgetItem[];
  attachments?: Attachment[];
  onOpenAttachment?: (attachment: Attachment) => void;
  onClose: () => void;
}

export function ItemFormDrawer({
  repository,
  tripId,
  target,
  linkedBudgetItem = null,
  linkedBudgetItems,
  attachments = [],
  onOpenAttachment,
  onClose,
}: ItemFormDrawerProps) {
  const existingItem = target.item;
  const resolvedBudgets =
    linkedBudgetItems ?? (linkedBudgetItem ? [linkedBudgetItem] : []);
  const primaryBudget = linkedBudgetItem ?? resolvedBudgets[0] ?? null;
  const [activeKind, setActiveKind] = useState<'accommodation' | 'booking' | 'place'>(target.kind);
  const canSwitchKind = !existingItem && Boolean(target.allowKindSwitch);

  const fallbackDate = target.defaultDate ?? new Date().toISOString().slice(0, 10);

  const [title, setTitle] = useState(() => {
    if (!existingItem) return '';
    return 'name' in existingItem ? existingItem.name : existingItem.title;
  });
  const [provider, setProvider] = useState(
    existingItem && 'provider' in existingItem ? (existingItem.provider ?? '') : '',
  );
  const [bookingRef, setBookingRef] = useState(
    existingItem && 'booking_ref' in existingItem ? (existingItem.booking_ref ?? '') : '',
  );
  const [address, setAddress] = useState(existingItem?.address ?? '');
  const [mapsUrl, setMapsUrl] = useState(existingItem?.maps_url ?? '');
  const [lat, setLat] = useState<string>(
    existingItem?.lat !== null && existingItem?.lat !== undefined ? String(existingItem.lat) : '',
  );
  const [lng, setLng] = useState<string>(
    existingItem?.lng !== null && existingItem?.lng !== undefined ? String(existingItem.lng) : '',
  );
  const [notes, setNotes] = useState(existingItem?.notes ?? '');

  // Spécifique hébergement
  const [city, setCity] = useState(
    target.kind === 'accommodation'
      ? (target.item?.city ?? target.defaultCity ?? '')
      : (target.defaultCity ?? ''),
  );
  const [accommodationType, setAccommodationType] = useState<AccommodationType>(
    target.kind === 'accommodation' ? (target.item?.accommodation_type ?? 'hotel') : 'hotel',
  );
  const [reservationStatus, setReservationStatus] = useState<ReservationStatus>(() => {
    if (target.kind === 'accommodation') return target.item?.status ?? 'confirmed';
    if (target.kind === 'booking') return target.item?.status ?? 'confirmed';
    return 'confirmed';
  });
  const [checkInDate, setCheckInDate] = useState(
    target.kind === 'accommodation' ? (target.item?.check_in_date ?? fallbackDate) : fallbackDate,
  );
  const [checkInTime, setCheckInTime] = useState(
    target.kind === 'accommodation' ? (target.item?.check_in_time ?? '15:00') : '15:00',
  );
  const [checkOutDate, setCheckOutDate] = useState(
    target.kind === 'accommodation'
      ? (target.item?.check_out_date ?? addLocalDateDays(fallbackDate, 1))
      : addLocalDateDays(fallbackDate, 1),
  );
  const [checkOutTime, setCheckOutTime] = useState(
    target.kind === 'accommodation' ? (target.item?.check_out_time ?? '10:00') : '10:00',
  );
  const [phone, setPhone] = useState(
    target.kind === 'accommodation' ? (target.item?.phone ?? '') : '',
  );

  // Coût lié au budget (€)
  const [plannedEur, setPlannedEur] = useState(() =>
    centsToInputValue(primaryBudget?.planned_eur_cents),
  );
  const [actualEur, setActualEur] = useState(() =>
    centsToInputValue(primaryBudget?.actual_eur_cents),
  );

  // Spécifique réservation transport / location
  const [bookingType, setBookingType] = useState<BookingType>(
    target.kind === 'booking' ? (target.item?.type ?? 'flight') : 'car_rental',
  );
  const [startLocalDatetime, setStartLocalDatetime] = useState(
    target.kind === 'booking'
      ? (target.item?.start_local_datetime ?? `${fallbackDate}T09:00`)
      : `${fallbackDate}T09:00`,
  );
  const [startTimezone, setStartTimezone] = useState(
    target.kind === 'booking' ? (target.item?.start_timezone ?? '') : '',
  );
  const [endLocalDatetime, setEndLocalDatetime] = useState(
    target.kind === 'booking' ? (target.item?.end_local_datetime ?? '') : '',
  );
  const [endTimezone, setEndTimezone] = useState(
    target.kind === 'booking' ? (target.item?.end_timezone ?? '') : '',
  );
  const [departureLoc, setDepartureLoc] = useState(
    target.kind === 'booking' ? (target.item?.departure_location ?? '') : '',
  );
  const [arrivalLoc, setArrivalLoc] = useState(
    target.kind === 'booking' ? (target.item?.arrival_location ?? '') : '',
  );

  // Spécifique étape / POI / note
  const [dayDate, setDayDate] = useState(
    target.kind === 'place' ? (target.item?.day_date ?? target.defaultDate ?? '') : fallbackDate,
  );
  const [startLocalTime, setStartLocalTime] = useState(
    target.kind === 'place' ? (target.item?.start_local_time ?? '') : '',
  );
  const [placeCategory, setPlaceCategory] = useState<PlaceCategory>(
    target.kind === 'place' ? (target.item?.category ?? target.defaultCategory ?? 'sight') : 'sight',
  );
  const [placeStatus, setPlaceStatus] = useState<PlaceStatus>(
    target.kind === 'place' ? (target.item?.status ?? 'planned') : 'planned',
  );
  const [description, setDescription] = useState(
    target.kind === 'place' ? (target.item?.description ?? '') : '',
  );

  const [coordsNotice, setCoordsNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<AttachmentUploadInput[]>([]);
  const createdEntityIdRef = useRef<string | undefined>(undefined);
  const savedBudgetIdRef = useRef<string | undefined>(primaryBudget?.id);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSwitchKind = (nextKind: 'accommodation' | 'booking' | 'place') => {
    setActiveKind(nextKind);
    setFormError(null);
    setCoordsNotice(null);
    createdEntityIdRef.current = undefined;
  };

  const handleMapsUrlChange = (nextUrl: string) => {
    setMapsUrl(nextUrl);
    if (!nextUrl.trim()) {
      setCoordsNotice(null);
      return;
    }
    const parsed = parseGoogleMapsCoordinates(nextUrl);
    if (parsed) {
      setLat(String(parsed.lat));
      setLng(String(parsed.lng));
      setCoordsNotice(`Coordonnées extraites : ${parsed.lat}, ${parsed.lng}`);
    } else if (nextUrl.includes('maps.app.goo.gl') || nextUrl.includes('goo.gl')) {
      setCoordsNotice('Lien court détecté : vous pourrez placer le repère sur la carte OpenStreetMap.');
    } else {
      setCoordsNotice(null);
    }
  };

  const parseNum = (val: string): number | null => {
    if (!val.trim()) return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const normalizeLocalTime = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return trimmed.length >= 5 ? trimmed.slice(0, 5) : trimmed;
  };

  const normalizeLocalDateTime = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return trimmed.length >= 16 ? trimmed.slice(0, 16) : trimmed;
  };

  const entityTypeForKind: LinkableEntityType =
    activeKind === 'accommodation'
      ? 'accommodations'
      : activeKind === 'booking'
        ? 'bookings'
        : 'places_activities';

  const handleValidAttachment = async (upload: AttachmentUploadInput) => {
    setFormError(null);
    if (existingItem) {
      await repository.addAttachment(tripId, entityTypeForKind, existingItem.id, upload);
    } else {
      setPendingFiles((prev) => [...prev, upload]);
    }
  };

  const syncLinkedBudget = async (
    entityType: 'accommodations' | 'bookings' | 'places_activities',
    entityId: string,
    category: BudgetCategory,
    label: string,
    expenseDate: string | null,
    plannedCents: number,
    actualCents: number,
  ) => {
    const existingIds = [
      ...(savedBudgetIdRef.current ? [savedBudgetIdRef.current] : []),
      ...resolvedBudgets
        .map((b) => b.id)
        .filter((id) => id !== savedBudgetIdRef.current),
    ];
    const savedBudget = await saveLinkedBudgetCost(repository, {
      tripId,
      entityType,
      entityId,
      existingBudgetIds: existingIds,
      category: primaryBudget?.category ?? category,
      label,
      plannedEurCents: plannedCents,
      actualEurCents: actualCents,
      expenseDate,
      notes: primaryBudget?.notes ?? null,
    });
    savedBudgetIdRef.current = savedBudget?.id;
  };

  const flushPendingAttachments = async (
    entityType: LinkableEntityType,
    entityId: string,
  ): Promise<boolean> => {
    if (existingItem || pendingFiles.length === 0) return true;
    const queue = pendingFiles.slice();
    for (const file of queue) {
      try {
        await repository.addAttachment(tripId, entityType, entityId, file);
        setPendingFiles((prev) => prev.filter((f) => f !== file));
      } catch (err) {
        setFormError(
          err instanceof Error && err.message
            ? `Fiche enregistrée, mais échec sur la pièce jointe « ${file.filename} » : ${err.message}`
            : `Fiche enregistrée, mais impossible d'ajouter « ${file.filename} ».`,
        );
        return false;
      }
    }
    return true;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    if (!title.trim()) {
      setFormError('Veuillez renseigner un titre.');
      return;
    }

    const latRaw = lat.trim();
    const lngRaw = lng.trim();
    const parsedLat = parseNum(lat);
    const parsedLng = parseNum(lng);
    if ((latRaw && !lngRaw) || (!latRaw && lngRaw)) {
      setFormError('Renseignez à la fois la latitude et la longitude (ou laissez les deux vides).');
      return;
    }
    if (parsedLat !== null && (parsedLat < -90 || parsedLat > 90)) {
      setFormError('La latitude doit être comprise entre -90 et 90.');
      return;
    }
    if (parsedLng !== null && (parsedLng < -180 || parsedLng > 180)) {
      setFormError('La longitude doit être comprise entre -180 et 180.');
      return;
    }

    const parsedActualCost = parseOptionalEurInput(actualEur);
    if (!parsedActualCost.valid) {
      setFormError(parsedActualCost.error);
      return;
    }
    const parsedPlannedCost = parseOptionalEurInput(plannedEur);
    if (!parsedPlannedCost.valid) {
      setFormError(parsedPlannedCost.error);
      return;
    }

    setSubmitting(true);
    try {
      if (activeKind === 'accommodation') {
        if (checkOutDate < checkInDate) {
          setFormError("La date de départ ne peut pas être antérieure à la date d'arrivée.");
          return;
        }
        const saved = await repository.saveAccommodation({
          id: target.kind === 'accommodation' ? (target.item?.id ?? createdEntityIdRef.current) : createdEntityIdRef.current,
          trip_id: tripId,
          name: title.trim(),
          city: city.trim() || null,
          accommodation_type: accommodationType,
          status: reservationStatus,
          address: address.trim() || null,
          lat: parsedLat,
          lng: parsedLng,
          maps_url: mapsUrl.trim() || null,
          check_in_date: checkInDate,
          check_in_time: normalizeLocalTime(checkInTime),
          check_out_date: checkOutDate,
          check_out_time: normalizeLocalTime(checkOutTime),
          booking_ref: bookingRef.trim() || null,
          provider: provider.trim() || null,
          phone: phone.trim() || null,
          notes: notes.trim() || null,
          sort_order:
            target.kind === 'accommodation'
              ? (target.item?.sort_order ?? target.nextSortOrder)
              : (target.nextSortOrder ?? 0),
        });
        createdEntityIdRef.current = saved.id;
        await syncLinkedBudget(
          'accommodations',
          saved.id,
          'accommodation',
          saved.name,
          saved.check_in_date,
          parsedPlannedCost.cents,
          parsedActualCost.cents,
        );
        if (!(await flushPendingAttachments('accommodations', saved.id))) {
          return;
        }
      } else if (activeKind === 'booking') {
        const normStart = normalizeLocalDateTime(startLocalDatetime);
        const normEnd = normalizeLocalDateTime(endLocalDatetime);
        if (!normStart) {
          setFormError('La date et heure de début sont obligatoires.');
          return;
        }
        if (normEnd && normEnd < normStart) {
          setFormError('La date/heure de fin ne peut pas être antérieure au début.');
          return;
        }
        const saved = await repository.saveBooking({
          id: target.kind === 'booking' ? (target.item?.id ?? createdEntityIdRef.current) : createdEntityIdRef.current,
          trip_id: tripId,
          type: bookingType,
          status: reservationStatus,
          title: title.trim(),
          provider: provider.trim() || null,
          booking_ref: bookingRef.trim() || null,
          start_local_datetime: normStart,
          start_timezone: startTimezone.trim() || null,
          end_local_datetime: normEnd,
          end_timezone: endTimezone.trim() || null,
          departure_location: departureLoc.trim() || null,
          arrival_location: arrivalLoc.trim() || null,
          address: address.trim() || null,
          lat: parsedLat,
          lng: parsedLng,
          maps_url: mapsUrl.trim() || null,
          notes: notes.trim() || null,
        });
        createdEntityIdRef.current = saved.id;
        await syncLinkedBudget(
          'bookings',
          saved.id,
          defaultBudgetCategoryForBooking(saved.type),
          saved.title,
          saved.start_local_datetime.slice(0, 10),
          parsedPlannedCost.cents,
          parsedActualCost.cents,
        );
        if (!(await flushPendingAttachments('bookings', saved.id))) {
          return;
        }
      } else {
        const saved = await repository.savePlaceActivity({
          id: target.kind === 'place' ? (target.item?.id ?? createdEntityIdRef.current) : createdEntityIdRef.current,
          trip_id: tripId,
          day_date: dayDate.trim() || null,
          start_local_time: normalizeLocalTime(startLocalTime),
          title: title.trim(),
          category: placeCategory,
          description: description.trim() || null,
          address: address.trim() || null,
          lat: parsedLat,
          lng: parsedLng,
          maps_url: mapsUrl.trim() || null,
          status: placeStatus,
          booking_ref: bookingRef.trim() || null,
          provider: provider.trim() || null,
          sort_order: target.kind === 'place' ? (target.item?.sort_order ?? 0) : 0,
          notes: notes.trim() || null,
        });
        createdEntityIdRef.current = saved.id;
        await syncLinkedBudget(
          'places_activities',
          saved.id,
          defaultBudgetCategoryForPlace(placeCategory),
          saved.title,
          saved.day_date,
          parsedPlannedCost.cents,
          parsedActualCost.cents,
        );
        if (!(await flushPendingAttachments('places_activities', saved.id))) {
          return;
        }
      }
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? `Impossible d'enregistrer : ${err.message}`
          : "Erreur inattendue lors de l'enregistrement.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!existingItem || submitting) return;
    if (!window.confirm('Supprimer définitivement cet élément du voyage ?')) return;
    setSubmitting(true);
    setFormError(null);
    try {
      for (const b of resolvedBudgets) {
        await repository.deleteBudgetItem(b.id);
      }
      if (target.kind === 'accommodation') {
        await repository.deleteAccommodation(existingItem.id);
      } else if (target.kind === 'booking') {
        await repository.deleteBooking(existingItem.id);
      } else {
        await repository.deletePlaceActivity(existingItem.id);
      }
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? `Impossible de supprimer : ${err.message}`
          : 'Erreur inattendue lors de la suppression.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const drawerTitle =
    activeKind === 'accommodation'
      ? existingItem
        ? 'Modifier l’hébergement'
        : 'Ajouter un hébergement'
      : activeKind === 'booking'
        ? existingItem
          ? 'Modifier le transport / location'
          : 'Ajouter un vol, train ou location'
        : existingItem
          ? 'Modifier le spectacle / visite'
          : 'Ajouter un spectacle, visite ou note';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={drawerTitle}>
      <div className="modal-panel">
        <div className="modal-panel__head">
          <strong>{drawerTitle}</strong>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            <X size={16} />
            Fermer
          </button>
        </div>

        {canSwitchKind && (
          <div className="kind-switcher" role="tablist" aria-label="Type d'élément à ajouter">
            <button
              type="button"
              role="tab"
              aria-selected={activeKind === 'place'}
              className={`btn btn--sm ${activeKind === 'place' ? 'btn--primary' : ''}`}
              onClick={() => handleSwitchKind('place')}
            >
              <MapPin size={14} />
              Spectacle / Visite
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeKind === 'accommodation'}
              className={`btn btn--sm ${activeKind === 'accommodation' ? 'btn--primary' : ''}`}
              onClick={() => handleSwitchKind('accommodation')}
            >
              <BedDouble size={14} />
              Hébergement
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeKind === 'booking'}
              className={`btn btn--sm ${activeKind === 'booking' ? 'btn--primary' : ''}`}
              onClick={() => handleSwitchKind('booking')}
            >
              <Car size={14} />
              Transport / Location
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)}>
          {formError && (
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
              {formError}
            </div>
          )}

          <div className="field">
            <label className="field__label" htmlFor="item-title">
              {activeKind === 'accommodation' ? 'Nom de l’hébergement' : 'Titre'}
            </label>
            <input
              id="item-title"
              className="input"
              required
              placeholder={
                activeKind === 'accommodation'
                  ? 'Ex. Hôtel Brera, Airbnb Centre, Chez Marie...'
                  : activeKind === 'booking'
                    ? 'Ex. Location voiture Europcar, Vol AF1314...'
                    : 'Ex. Duomo de Milan, Trattoria...'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          {activeKind === 'accommodation' && (
            <>
              <div className="grid-2">
                <div className="field">
                  <label className="field__label" htmlFor="acc-city">
                    Ville / Localisation (affichée sur l&apos;onglet du jour)
                  </label>
                  <input
                    id="acc-city"
                    className="input"
                    placeholder="Ex. Milan, Bellagio, Venise..."
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-type">
                    Type d&apos;hébergement
                  </label>
                  <select
                    id="acc-type"
                    className="select"
                    value={accommodationType}
                    onChange={(e) => setAccommodationType(e.target.value as AccommodationType)}
                  >
                    {ACCOMMODATION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ACC_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-status">
                    Statut de la réservation
                  </label>
                  <select
                    id="acc-status"
                    className="select"
                    value={reservationStatus}
                    onChange={(e) => setReservationStatus(e.target.value as ReservationStatus)}
                  >
                    {RESERVATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {RESERVATION_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-provider">
                    Plateforme / Hôtelier
                  </label>
                  <input
                    id="acc-provider"
                    className="input"
                    placeholder="Booking, Airbnb, Famille..."
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-ci-date">
                    Date d&apos;arrivée
                  </label>
                  <input
                    id="acc-ci-date"
                    type="date"
                    className="input"
                    required
                    value={checkInDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setCheckInDate(next);
                      if (checkOutDate < next) {
                        setCheckOutDate(addLocalDateDays(next, 1));
                      }
                    }}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-ci-time">
                    Heure d&apos;arrivée (locale)
                  </label>
                  <input
                    id="acc-ci-time"
                    type="time"
                    className="input"
                    value={checkInTime}
                    onChange={(e) => setCheckInTime(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-co-date">
                    Date de départ (multi-nuits supporté)
                  </label>
                  <input
                    id="acc-co-date"
                    type="date"
                    className="input"
                    required
                    min={checkInDate}
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-co-time">
                    Heure de départ (locale)
                  </label>
                  <input
                    id="acc-co-time"
                    type="time"
                    className="input"
                    value={checkOutTime}
                    onChange={(e) => setCheckOutTime(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-ref">
                    Référence réservation
                  </label>
                  <input
                    id="acc-ref"
                    className="input"
                    value={bookingRef}
                    onChange={(e) => setBookingRef(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="acc-phone">
                    Téléphone
                  </label>
                  <input
                    id="acc-phone"
                    className="input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          {activeKind === 'booking' && (
            <>
              <div className="grid-2">
                <div className="field">
                  <label className="field__label" htmlFor="bk-type">
                    Type
                  </label>
                  <select
                    id="bk-type"
                    className="select"
                    value={bookingType}
                    onChange={(e) => setBookingType(e.target.value as BookingType)}
                  >
                    {BOOKING_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {BOOKING_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-status">
                    Statut
                  </label>
                  <select
                    id="bk-status"
                    className="select"
                    value={reservationStatus}
                    onChange={(e) => setReservationStatus(e.target.value as ReservationStatus)}
                  >
                    {RESERVATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {RESERVATION_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-ref">
                    Référence / PNR
                  </label>
                  <input
                    id="bk-ref"
                    className="input"
                    value={bookingRef}
                    onChange={(e) => setBookingRef(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-provider">
                    Compagnie / Agence
                  </label>
                  <input
                    id="bk-provider"
                    className="input"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-start">
                    Début / Prise en charge (date & heure locale)
                  </label>
                  <input
                    id="bk-start"
                    type="datetime-local"
                    className="input"
                    required
                    value={startLocalDatetime}
                    onChange={(e) => setStartLocalDatetime(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-tz-start">
                    Fuseau départ (optionnel)
                  </label>
                  <input
                    id="bk-tz-start"
                    className="input"
                    placeholder="Ex. Europe/Paris"
                    value={startTimezone}
                    onChange={(e) => setStartTimezone(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-end">
                    Fin / Restitution (multi-jours supporté)
                  </label>
                  <input
                    id="bk-end"
                    type="datetime-local"
                    className="input"
                    min={startLocalDatetime}
                    value={endLocalDatetime}
                    onChange={(e) => setEndLocalDatetime(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-tz-end">
                    Fuseau arrivée (optionnel)
                  </label>
                  <input
                    id="bk-tz-end"
                    className="input"
                    placeholder="Ex. Europe/Rome"
                    value={endTimezone}
                    onChange={(e) => setEndTimezone(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-dep">
                    Lieu de départ / Prise en charge
                  </label>
                  <input
                    id="bk-dep"
                    className="input"
                    value={departureLoc}
                    onChange={(e) => setDepartureLoc(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="bk-arr">
                    Lieu d&apos;arrivée / Restitution
                  </label>
                  <input
                    id="bk-arr"
                    className="input"
                    value={arrivalLoc}
                    onChange={(e) => setArrivalLoc(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className="cost-box">
            <div className="cost-box__title">
              Coût (€) — intégré automatiquement dans le Budget total
            </div>
            <div className="grid-2">
              <div className="field" style={{ marginBottom: 0 }}>
                <label className="field__label" htmlFor="item-cost-actual">
                  Coût réel / payé (€)
                </label>
                <input
                  id="item-cost-actual"
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  placeholder="Ex. 360"
                  value={actualEur}
                  onChange={(e) => setActualEur(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label className="field__label" htmlFor="item-cost-planned">
                  Coût prévu (€, optionnel)
                </label>
                <input
                  id="item-cost-planned"
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  placeholder="Si vide = coût réel"
                  value={plannedEur}
                  onChange={(e) => setPlannedEur(e.target.value)}
                />
              </div>
            </div>
          </div>

          {activeKind === 'place' && (
            <>
              <div className="grid-2">
                <div className="field">
                  <label className="field__label" htmlFor="pl-date">
                    Jour (vide = idée non planifiée)
                  </label>
                  <input
                    id="pl-date"
                    type="date"
                    className="input"
                    value={dayDate}
                    onChange={(e) => setDayDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pl-time">
                    Heure locale (optionnelle)
                  </label>
                  <input
                    id="pl-time"
                    type="time"
                    className="input"
                    value={startLocalTime}
                    onChange={(e) => setStartLocalTime(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pl-cat">
                    Catégorie
                  </label>
                  <select
                    id="pl-cat"
                    className="select"
                    value={placeCategory}
                    onChange={(e) => setPlaceCategory(e.target.value as PlaceCategory)}
                  >
                    {PLACE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {PLACE_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pl-status">
                    Statut
                  </label>
                  <select
                    id="pl-status"
                    className="select"
                    value={placeStatus}
                    onChange={(e) => setPlaceStatus(e.target.value as PlaceStatus)}
                  >
                    {PLACE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {PLACE_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pl-ref">
                    Numéro de réservation / Billet
                  </label>
                  <input
                    id="pl-ref"
                    className="input"
                    placeholder="Ex. SCALA-8821, DUOMO-45"
                    value={bookingRef}
                    onChange={(e) => setBookingRef(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pl-provider">
                    Billetterie / Organisateur
                  </label>
                  <input
                    id="pl-provider"
                    className="input"
                    placeholder="Ex. Fnac Spectacles, Musée..."
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="pl-desc">
                  Description / Détails
                </label>
                <input
                  id="pl-desc"
                  className="input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="field">
            <label className="field__label" htmlFor="item-address">
              Adresse
            </label>
            <input
              id="item-address"
              className="input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="item-maps-url">
              Coller un lien Google Maps (extrait automatiquement les coordonnées)
            </label>
            <input
              id="item-maps-url"
              type="url"
              className="input"
              placeholder="https://www.google.com/maps/place/..."
              value={mapsUrl}
              onChange={(e) => handleMapsUrlChange(e.target.value)}
            />
            {coordsNotice && (
              <span style={{ fontSize: '0.82rem', color: 'var(--primary)', fontWeight: 600 }}>
                {coordsNotice}
              </span>
            )}
          </div>

          <div className="grid-2">
            <div className="field">
              <label className="field__label" htmlFor="item-lat">
                Latitude
              </label>
              <input
                id="item-lat"
                type="number"
                step="any"
                min={-90}
                max={90}
                className="input"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="item-lng">
                Longitude
              </label>
              <input
                id="item-lng"
                type="number"
                step="any"
                min={-180}
                max={180}
                className="input"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="item-notes">
              Notes
            </label>
            <textarea
              id="item-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="cost-box" aria-label="Pièces jointes PDF ou photos">
            <div className="cost-box__title">Pièces jointes (PDF billets, factures, photos)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {existingItem
                ? attachments.map((att) => (
                    <div key={att.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn--sm btn--primary"
                        onClick={() => onOpenAttachment?.(att)}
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
                  ))
                : pendingFiles.map((file, idx) => (
                    <div
                      key={`${file.filename}-${idx}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <span className="badge badge--primary">
                        <FileText size={13} />
                        {file.filename}
                      </span>
                      <button
                        type="button"
                        className="btn btn--sm btn--danger"
                        aria-label={`Retirer ${file.filename}`}
                        onClick={() =>
                          setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}

              <AttachmentUploadButton
                label="Joindre PDF / Photo"
                ariaLabel="Joindre PDF ou photo à cette fiche"
                disabled={submitting}
                onValidFile={handleValidAttachment}
                onError={setFormError}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? 'Enregistrement...' : 'Enregistrer'}
              </button>
              <button type="button" className="btn" onClick={onClose} disabled={submitting}>
                Annuler
              </button>
            </div>

            {existingItem && (
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void handleDelete()}
                disabled={submitting}
              >
                <Trash2 size={15} />
                Supprimer
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
