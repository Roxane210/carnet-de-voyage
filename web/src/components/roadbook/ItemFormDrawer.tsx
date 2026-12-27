import {
  BOOKING_TYPES,
  PLACE_CATEGORIES,
  PLACE_STATUSES,
  parseGoogleMapsCoordinates,
  type Accommodation,
  type Booking,
  type BookingType,
  type PlaceActivity,
  type PlaceCategory,
  type PlaceStatus,
} from '@carnet-de-route/shared';
import { Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { DataRepository } from '../../data/repository.js';

export type DrawerTarget =
  | { kind: 'accommodation'; item?: Accommodation; defaultDate: string; nextSortOrder: number }
  | { kind: 'booking'; item?: Booking; defaultDate: string }
  | { kind: 'place'; item?: PlaceActivity; defaultDate: string | null };

interface ItemFormDrawerProps {
  repository: DataRepository;
  tripId: string;
  target: DrawerTarget;
  onClose: () => void;
}

const BOOKING_LABELS: Record<BookingType, string> = {
  flight: 'Vol',
  train: 'Train',
  car_rental: 'Location de voiture',
  other_rental: 'Autre location',
  ticket: 'Billet / Entrée',
};

const PLACE_CATEGORY_LABELS: Record<PlaceCategory, string> = {
  sight: 'Monument / Visite',
  restaurant: 'Restaurant / Café',
  activity: 'Activité',
  note: 'Note libre',
  other: 'Autre',
};

export function ItemFormDrawer({ repository, tripId, target, onClose }: ItemFormDrawerProps) {
  const existingItem = target.item;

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
  const [checkInDate, setCheckInDate] = useState(
    target.kind === 'accommodation'
      ? (target.item?.check_in_date ?? target.defaultDate)
      : target.defaultDate ?? '2026-07-10',
  );
  const [checkInTime, setCheckInTime] = useState(
    target.kind === 'accommodation' ? (target.item?.check_in_time ?? '15:00') : '15:00',
  );
  const [checkOutDate, setCheckOutDate] = useState(
    target.kind === 'accommodation'
      ? (target.item?.check_out_date ?? target.defaultDate)
      : target.defaultDate ?? '2026-07-11',
  );
  const [checkOutTime, setCheckOutTime] = useState(
    target.kind === 'accommodation' ? (target.item?.check_out_time ?? '10:00') : '10:00',
  );
  const [phone, setPhone] = useState(
    target.kind === 'accommodation' ? (target.item?.phone ?? '') : '',
  );

  // Spécifique réservation transport / location
  const [bookingType, setBookingType] = useState<BookingType>(
    target.kind === 'booking' ? (target.item?.type ?? 'flight') : 'flight',
  );
  const [startLocalDatetime, setStartLocalDatetime] = useState(
    target.kind === 'booking'
      ? (target.item?.start_local_datetime ?? `${target.defaultDate}T09:00`)
      : '2026-07-10T09:00',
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
    target.kind === 'place' ? (target.item?.day_date ?? target.defaultDate ?? '') : '',
  );
  const [startLocalTime, setStartLocalTime] = useState(
    target.kind === 'place' ? (target.item?.start_local_time ?? '') : '',
  );
  const [placeCategory, setPlaceCategory] = useState<PlaceCategory>(
    target.kind === 'place' ? (target.item?.category ?? 'sight') : 'sight',
  );
  const [placeStatus, setPlaceStatus] = useState<PlaceStatus>(
    target.kind === 'place' ? (target.item?.status ?? 'planned') : 'planned',
  );
  const [description, setDescription] = useState(
    target.kind === 'place' ? (target.item?.description ?? '') : '',
  );

  const [coordsNotice, setCoordsNotice] = useState<string | null>(null);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const parsedLat = parseNum(lat);
    const parsedLng = parseNum(lng);

    if (target.kind === 'accommodation') {
      await repository.saveAccommodation({
        id: target.item?.id,
        trip_id: tripId,
        name: title.trim(),
        address: address.trim() || null,
        lat: parsedLat,
        lng: parsedLng,
        maps_url: mapsUrl.trim() || null,
        check_in_date: checkInDate,
        check_in_time: checkInTime.trim() || null,
        check_out_date: checkOutDate,
        check_out_time: checkOutTime.trim() || null,
        booking_ref: bookingRef.trim() || null,
        provider: provider.trim() || null,
        phone: phone.trim() || null,
        notes: notes.trim() || null,
        sort_order: target.item?.sort_order ?? target.nextSortOrder,
      });
    } else if (target.kind === 'booking') {
      await repository.saveBooking({
        id: target.item?.id,
        trip_id: tripId,
        type: bookingType,
        title: title.trim(),
        provider: provider.trim() || null,
        booking_ref: bookingRef.trim() || null,
        start_local_datetime: startLocalDatetime,
        start_timezone: startTimezone.trim() || null,
        end_local_datetime: endLocalDatetime.trim() || null,
        end_timezone: endTimezone.trim() || null,
        departure_location: departureLoc.trim() || null,
        arrival_location: arrivalLoc.trim() || null,
        address: address.trim() || null,
        lat: parsedLat,
        lng: parsedLng,
        maps_url: mapsUrl.trim() || null,
        notes: notes.trim() || null,
      });
    } else {
      await repository.savePlaceActivity({
        id: target.item?.id,
        trip_id: tripId,
        day_date: dayDate.trim() || null,
        start_local_time: startLocalTime.trim() || null,
        title: title.trim(),
        category: placeCategory,
        description: description.trim() || null,
        address: address.trim() || null,
        lat: parsedLat,
        lng: parsedLng,
        maps_url: mapsUrl.trim() || null,
        status: placeStatus,
        notes: notes.trim() || null,
      });
    }
    onClose();
  };

  const handleDelete = async () => {
    if (!existingItem) return;
    if (!window.confirm('Supprimer cet élément du voyage ?')) return;
    if (target.kind === 'accommodation') {
      await repository.deleteAccommodation(existingItem.id);
    } else if (target.kind === 'booking') {
      await repository.deleteBooking(existingItem.id);
    } else {
      await repository.deletePlaceActivity(existingItem.id);
    }
    onClose();
  };

  const drawerTitle =
    target.kind === 'accommodation'
      ? existingItem
        ? 'Modifier l’hébergement'
        : 'Ajouter un hébergement'
      : target.kind === 'booking'
        ? existingItem
          ? 'Modifier le transport / location'
          : 'Ajouter un vol, train ou location'
        : existingItem
          ? 'Modifier l’étape / point d’intérêt'
          : 'Ajouter une étape, note ou POI';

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

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="field__label" htmlFor="item-title">
              {target.kind === 'accommodation' ? 'Nom de l’hébergement' : 'Titre'}
            </label>
            <input
              id="item-title"
              className="input"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          {target.kind === 'accommodation' && (
            <>
              <div className="grid-2">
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
                    onChange={(e) => setCheckInDate(e.target.value)}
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
                    Date de départ
                  </label>
                  <input
                    id="acc-co-date"
                    type="date"
                    className="input"
                    required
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
                  <label className="field__label" htmlFor="acc-provider">
                    Plateforme / Hôtelier
                  </label>
                  <input
                    id="acc-provider"
                    className="input"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                  />
                </div>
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
            </>
          )}

          {target.kind === 'booking' && (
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
                  <label className="field__label" htmlFor="bk-start">
                    Départ (date & heure locale)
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
                    Arrivée (date & heure locale)
                  </label>
                  <input
                    id="bk-end"
                    type="datetime-local"
                    className="input"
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
                    Lieu de départ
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
                    Lieu d&apos;arrivée
                  </label>
                  <input
                    id="bk-arr"
                    className="input"
                    value={arrivalLoc}
                    onChange={(e) => setArrivalLoc(e.target.value)}
                  />
                </div>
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
            </>
          )}

          {target.kind === 'place' && (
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
                        {s === 'planned' ? 'Planifié' : s === 'idea' ? 'Idée POI' : 'Fait'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="pl-desc">
                  Description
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

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn--primary">
                Enregistrer
              </button>
              <button type="button" className="btn" onClick={onClose}>
                Annuler
              </button>
            </div>

            {existingItem && (
              <button type="button" className="btn btn--danger" onClick={() => void handleDelete()}>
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
