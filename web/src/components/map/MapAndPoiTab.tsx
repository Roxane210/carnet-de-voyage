import {
  PLACE_CATEGORIES,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsPoiSearchUrl,
  parseGoogleMapsCoordinates,
  type PlaceCategory,
} from '@carnet-de-route/shared';
import { Crosshair, ExternalLink, MapPin, Plus, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { DataRepository, TripBundle } from '../../data/repository.js';
import { PLACE_CATEGORY_LABELS } from '../../utils/format.js';
import { InteractiveTripMap } from './InteractiveTripMap.js';

interface MapAndPoiTabProps {
  repository: DataRepository;
  bundle: TripBundle;
}

type UnlocatedTarget =
  | { kind: 'accommodation'; id: string; title: string; address: string | null; mapsUrl: string }
  | { kind: 'booking'; id: string; title: string; address: string | null; mapsUrl: string }
  | { kind: 'place'; id: string; title: string; address: string | null; mapsUrl: string };

export function MapAndPoiTab({ repository, bundle }: MapAndPoiTabProps) {
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [placingTarget, setPlacingTarget] = useState<UnlocatedTarget | null>(null);

  const activeAccommodations = bundle.accommodations.filter(
    (acc) => acc.deleted_at === null && acc.status !== 'cancelled',
  );
  const activeBookings = bundle.bookings.filter(
    (bk) => bk.deleted_at === null && bk.status !== 'cancelled',
  );

  // Recherche Google Maps autour d'une étape
  const [searchAnchorId, setSearchAnchorId] = useState<string>(
    activeAccommodations[0]?.id ?? '',
  );
  const [searchQuery, setSearchQuery] = useState('restaurant');

  // Formulaire ajout rapide POI
  const [addingPoi, setAddingPoi] = useState(false);
  const [poiTitle, setPoiTitle] = useState('');
  const [poiCategory, setPoiCategory] = useState<PlaceCategory>('sight');
  const [poiDescription, setPoiDescription] = useState('');
  const [poiAddress, setPoiAddress] = useState('');
  const [poiDayDate, setPoiDayDate] = useState('');
  const [poiMapsUrl, setPoiMapsUrl] = useState('');
  const [poiLat, setPoiLat] = useState('');
  const [poiLng, setPoiLng] = useState('');

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const unlocated: UnlocatedTarget[] = [];

  for (const acc of activeAccommodations) {
    if (acc.lat === null || acc.lng === null) {
      unlocated.push({
        kind: 'accommodation',
        id: acc.id,
        title: acc.name,
        address: acc.address,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: acc.name,
          address: acc.address,
          lat: acc.lat,
          lng: acc.lng,
          maps_url: acc.maps_url,
        }),
      });
    }
  }

  for (const bk of activeBookings) {
    if (!bk.address && bk.lat === null && !bk.maps_url) continue;
    if (bk.lat === null || bk.lng === null) {
      unlocated.push({
        kind: 'booking',
        id: bk.id,
        title: bk.title,
        address: bk.address,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: bk.title,
          address: bk.address,
          lat: bk.lat,
          lng: bk.lng,
          maps_url: bk.maps_url,
        }),
      });
    }
  }

  for (const pl of bundle.places) {
    if (pl.deleted_at !== null || pl.status === 'cancelled') continue;
    if (pl.lat === null || pl.lng === null) {
      unlocated.push({
        kind: 'place',
        id: pl.id,
        title: pl.title,
        address: pl.address,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: pl.title,
          address: pl.address,
          lat: pl.lat,
          lng: pl.lng,
          maps_url: pl.maps_url,
        }),
      });
    }
  }

  const handleMapClick = async (roundedLat: number, roundedLng: number) => {
    if (!placingTarget) return;

    if (placingTarget.kind === 'accommodation') {
      const acc = activeAccommodations.find((a) => a.id === placingTarget.id);
      if (acc) {
        await repository.saveAccommodation({ ...acc, lat: roundedLat, lng: roundedLng });
      }
    } else if (placingTarget.kind === 'booking') {
      const bk = activeBookings.find((b) => b.id === placingTarget.id);
      if (bk) {
        await repository.saveBooking({ ...bk, lat: roundedLat, lng: roundedLng });
      }
    } else {
      const pl = bundle.places.find((p) => p.id === placingTarget.id);
      if (pl) {
        await repository.savePlaceActivity({ ...pl, lat: roundedLat, lng: roundedLng });
      }
    }
    setPlacingTarget(null);
  };

  const anchorAccommodation = activeAccommodations.find((a) => a.id === searchAnchorId);
  const googlePoiSearchUrl = buildGoogleMapsPoiSearchUrl(
    searchQuery,
    anchorAccommodation
      ? {
          name: anchorAccommodation.name,
          address: anchorAccommodation.address,
          lat: anchorAccommodation.lat,
          lng: anchorAccommodation.lng,
        }
      : { name: bundle.trip.title },
  );

  const handleAddPoi = async (e: FormEvent) => {
    e.preventDefault();
    if (!poiTitle.trim()) return;
    const latNum = poiLat.trim() ? Number(poiLat) : null;
    const lngNum = poiLng.trim() ? Number(poiLng) : null;
    const validCoords =
      latNum !== null &&
      lngNum !== null &&
      Number.isFinite(latNum) &&
      Number.isFinite(lngNum) &&
      latNum >= -90 &&
      latNum <= 90 &&
      lngNum >= -180 &&
      lngNum <= 180;

    await repository.savePlaceActivity({
      trip_id: bundle.trip.id,
      day_date: poiDayDate.trim() || null,
      start_local_time: null,
      title: poiTitle.trim(),
      category: poiCategory,
      description: poiDescription.trim() || null,
      address: poiAddress.trim() || null,
      lat: validCoords ? latNum : null,
      lng: validCoords ? lngNum : null,
      maps_url: poiMapsUrl.trim() || null,
      status: poiDayDate.trim() ? 'planned' : 'idea',
      notes: null,
    });
    setPoiTitle('');
    setPoiDescription('');
    setPoiAddress('');
    setPoiDayDate('');
    setPoiMapsUrl('');
    setPoiLat('');
    setPoiLng('');
    setAddingPoi(false);
  };

  const unscheduledIdeas = bundle.places.filter(
    (p) => p.day_date === null && p.status !== 'cancelled',
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="card">
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>
          Chercher des points d&apos;intérêt dans Google Maps
        </h3>
        <div className="grid-2">
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="field__label" htmlFor="poi-search-anchor">
              Autour de
            </label>
            <select
              id="poi-search-anchor"
              className="select"
              value={searchAnchorId}
              onChange={(e) => setSearchAnchorId(e.target.value)}
            >
              {activeAccommodations.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
              {activeAccommodations.length === 0 && (
                <option value="">{bundle.trip.title}</option>
              )}
            </select>
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label className="field__label" htmlFor="poi-search-query">
              Type de lieu ou mot-clé
            </label>
            <input
              id="poi-search-query"
              className="input"
              placeholder="restaurant, musée, point de vue..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <a
            className="btn btn--primary btn--sm"
            href={googlePoiSearchUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Search size={15} />
            Chercher dans Google Maps
          </a>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => setAddingPoi((v) => !v)}
          >
            <Plus size={15} />
            Ajouter un point d&apos;intérêt
          </button>
        </div>
      </section>

      {addingPoi && (
        <form className="card" onSubmit={(e) => void handleAddPoi(e)}>
          <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Nouveau point d&apos;intérêt</h3>
          <div className="grid-2">
            <div className="field">
              <label className="field__label" htmlFor="new-poi-title">
                Nom du lieu
              </label>
              <input
                id="new-poi-title"
                className="input"
                required
                value={poiTitle}
                onChange={(e) => setPoiTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="new-poi-cat">
                Catégorie
              </label>
              <select
                id="new-poi-cat"
                className="select"
                value={poiCategory}
                onChange={(e) => setPoiCategory(e.target.value as PlaceCategory)}
              >
                {PLACE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {PLACE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="new-poi-url">
              Lien Google Maps (extrait automatiquement latitude & longitude)
            </label>
            <input
              id="new-poi-url"
              type="url"
              className="input"
              placeholder="https://www.google.com/maps/place/..."
              value={poiMapsUrl}
              onChange={(e) => {
                const next = e.target.value;
                setPoiMapsUrl(next);
                const coords = parseGoogleMapsCoordinates(next);
                if (coords) {
                  setPoiLat(String(coords.lat));
                  setPoiLng(String(coords.lng));
                }
              }}
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label className="field__label" htmlFor="new-poi-address">
                Adresse
              </label>
              <input
                id="new-poi-address"
                className="input"
                value={poiAddress}
                onChange={(e) => setPoiAddress(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="new-poi-day">
                Jour (vide = boîte à idées)
              </label>
              <input
                id="new-poi-day"
                type="date"
                className="input"
                value={poiDayDate}
                onChange={(e) => setPoiDayDate(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="new-poi-desc">
              Description
            </label>
            <input
              id="new-poi-desc"
              className="input"
              value={poiDescription}
              onChange={(e) => setPoiDescription(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn btn--primary btn--sm">
              Enregistrer
            </button>
            <button type="button" className="btn btn--sm" onClick={() => setAddingPoi(false)}>
              Annuler
            </button>
          </div>
        </form>
      )}

      {placingTarget && (
        <div
          className="card"
          style={{
            borderColor: 'var(--accent)',
            background: 'var(--accent-soft)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <span>
            Cliquez sur la carte OpenStreetMap pour placer <strong>{placingTarget.title}</strong>.
          </span>
          <button type="button" className="btn btn--sm" onClick={() => setPlacingTarget(null)}>
            Annuler
          </button>
        </div>
      )}

      <section className="card">
        <InteractiveTripMap
          bundle={bundle}
          height={340}
          onMapClick={placingTarget ? (lat, lng) => void handleMapClick(lat, lng) : undefined}
          ariaLabel="Carte OpenStreetMap du voyage"
        />
      </section>

      {unlocated.length > 0 && (
        <section className="card">
          <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>
            Lieux sans coordonnées sur la carte ({unlocated.length})
          </h3>
          <div className="timeline-list">
            {unlocated.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  paddingBottom: 8,
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div>
                  <strong>{item.title}</strong>
                  {item.address && (
                    <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>{item.address}</div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {online && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => setPlacingTarget(item)}
                    >
                      <Crosshair size={14} />
                      Placer sur la carte
                    </button>
                  )}
                  <a
                    className="btn btn--sm"
                    href={item.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={14} />
                    Google Maps
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {unscheduledIdeas.length > 0 && (
        <section className="card">
          <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>
            Boîte à idées POI non planifiés ({unscheduledIdeas.length})
          </h3>
          <div className="timeline-list">
            {unscheduledIdeas.map((idea) => (
              <div
                key={idea.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <span className="badge">
                    <MapPin size={12} />
                    {PLACE_CATEGORY_LABELS[idea.category]}
                  </span>{' '}
                  <strong>{idea.title}</strong>
                  {idea.description && (
                    <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>
                      {idea.description}
                    </div>
                  )}
                </div>
                <a
                  className="btn btn--sm"
                  href={buildGoogleMapsPlaceUrl({
                    name: idea.title,
                    address: idea.address,
                    lat: idea.lat,
                    lng: idea.lng,
                    maps_url: idea.maps_url,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} />
                  Google Maps
                </a>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
