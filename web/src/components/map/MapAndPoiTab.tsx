import {
  PLACE_CATEGORIES,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsPoiSearchUrl,
  parseGoogleMapsCoordinates,
  type PlaceCategory,
} from '@carnet-de-route/shared';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, ExternalLink, MapPin, Plus, Search, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { DataRepository, TripBundle } from '../../data/repository.js';

interface MapAndPoiTabProps {
  repository: DataRepository;
  bundle: TripBundle;
}

interface MapMarkerPoint {
  id: string;
  kind: 'accommodation' | 'booking' | 'place';
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
  mapsUrl: string;
}

type UnlocatedTarget =
  | { kind: 'accommodation'; id: string; title: string; address: string | null; mapsUrl: string }
  | { kind: 'booking'; id: string; title: string; address: string | null; mapsUrl: string }
  | { kind: 'place'; id: string; title: string; address: string | null; mapsUrl: string };

const MARKER_COLORS: Record<MapMarkerPoint['kind'], string> = {
  accommodation: '#0f4c5c',
  booking: '#c8551f',
  place: '#1f7a4c',
};

function createSvgDivIcon(color: string): L.DivIcon {
  const html = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 28 36" aria-hidden="true"><path d="M14 1C6.82 1 1 6.82 1 14c0 9.75 13 21 13 21s13-11.25 13-21C27 6.82 21.18 1 14 1z" fill="${color}" stroke="#ffffff" stroke-width="2"/><circle cx="14" cy="14" r="5" fill="#ffffff"/></svg>`;
  return L.divIcon({
    className: 'cdr-map-pin',
    html,
    iconSize: [28, 36],
    iconAnchor: [14, 35],
    popupAnchor: [0, -32],
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function MapAndPoiTab({ repository, bundle }: MapAndPoiTabProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [placingTarget, setPlacingTarget] = useState<UnlocatedTarget | null>(null);

  // Recherche Google Maps autour d'une étape
  const [searchAnchorId, setSearchAnchorId] = useState<string>(
    bundle.accommodations[0]?.id ?? '',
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

  const markers: MapMarkerPoint[] = [];
  const unlocated: UnlocatedTarget[] = [];

  for (const acc of bundle.accommodations) {
    const mapsUrl = buildGoogleMapsPlaceUrl({
      name: acc.name,
      address: acc.address,
      lat: acc.lat,
      lng: acc.lng,
      maps_url: acc.maps_url,
    });
    if (acc.lat !== null && acc.lng !== null) {
      markers.push({
        id: acc.id,
        kind: 'accommodation',
        label: acc.name,
        subtitle: `Hébergement · ${acc.check_in_date} → ${acc.check_out_date}`,
        lat: acc.lat,
        lng: acc.lng,
        mapsUrl,
      });
    } else {
      unlocated.push({
        kind: 'accommodation',
        id: acc.id,
        title: acc.name,
        address: acc.address,
        mapsUrl,
      });
    }
  }

  for (const bk of bundle.bookings) {
    if (!bk.address && bk.lat === null && !bk.maps_url) continue;
    const mapsUrl = buildGoogleMapsPlaceUrl({
      name: bk.title,
      address: bk.address,
      lat: bk.lat,
      lng: bk.lng,
      maps_url: bk.maps_url,
    });
    if (bk.lat !== null && bk.lng !== null) {
      markers.push({
        id: bk.id,
        kind: 'booking',
        label: bk.title,
        subtitle: bk.provider ?? bk.type,
        lat: bk.lat,
        lng: bk.lng,
        mapsUrl,
      });
    } else {
      unlocated.push({
        kind: 'booking',
        id: bk.id,
        title: bk.title,
        address: bk.address,
        mapsUrl,
      });
    }
  }

  for (const pl of bundle.places) {
    const mapsUrl = buildGoogleMapsPlaceUrl({
      name: pl.title,
      address: pl.address,
      lat: pl.lat,
      lng: pl.lng,
      maps_url: pl.maps_url,
    });
    if (pl.lat !== null && pl.lng !== null) {
      markers.push({
        id: pl.id,
        kind: 'place',
        label: pl.title,
        subtitle: pl.day_date ? `${pl.day_date} · ${pl.category}` : `Idée POI · ${pl.category}`,
        lat: pl.lat,
        lng: pl.lng,
        mapsUrl,
      });
    } else {
      unlocated.push({
        kind: 'place',
        id: pl.id,
        title: pl.title,
        address: pl.address,
        mapsUrl,
      });
    }
  }

  useEffect(() => {
    if (!online || !mapContainerRef.current) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      return;
    }

    const map = L.map(mapContainerRef.current, { zoomControl: true });
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    if (markers.length > 0) {
      const bounds = L.latLngBounds([]);
      for (const m of markers) {
        const marker = L.marker([m.lat, m.lng], {
          icon: createSvgDivIcon(MARKER_COLORS[m.kind]),
        }).addTo(map);
        marker.bindPopup(
          `<strong>${escapeHtml(m.label)}</strong><br/><span>${escapeHtml(m.subtitle)}</span><br/><a href="${escapeHtml(m.mapsUrl)}" target="_blank" rel="noopener noreferrer">Ouvrir dans Google Maps</a>`,
        );
        bounds.extend([m.lat, m.lng]);
      }
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    } else {
      map.setView([46.2, 6.1], 5);
    }

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, bundle.accommodations, bundle.bookings, bundle.places]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !placingTarget) return;

    const handleClick = async (event: L.LeafletMouseEvent) => {
      const { lat, lng } = event.latlng;
      const roundedLat = Math.round(lat * 1_000_000) / 1_000_000;
      const roundedLng = Math.round(lng * 1_000_000) / 1_000_000;

      if (placingTarget.kind === 'accommodation') {
        const acc = bundle.accommodations.find((a) => a.id === placingTarget.id);
        if (acc) {
          await repository.saveAccommodation({ ...acc, lat: roundedLat, lng: roundedLng });
        }
      } else if (placingTarget.kind === 'booking') {
        const bk = bundle.bookings.find((b) => b.id === placingTarget.id);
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

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [bundle.accommodations, bundle.bookings, bundle.places, placingTarget, repository]);

  const anchorAccommodation = bundle.accommodations.find((a) => a.id === searchAnchorId);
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

    await repository.savePlaceActivity({
      trip_id: bundle.trip.id,
      day_date: poiDayDate.trim() || null,
      start_local_time: null,
      title: poiTitle.trim(),
      category: poiCategory,
      description: poiDescription.trim() || null,
      address: poiAddress.trim() || null,
      lat: latNum !== null && Number.isFinite(latNum) ? latNum : null,
      lng: lngNum !== null && Number.isFinite(lngNum) ? lngNum : null,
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

  const unscheduledIdeas = bundle.places.filter((p) => p.day_date === null);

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
              {bundle.accommodations.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
              {bundle.accommodations.length === 0 && (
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
                    {c}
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
        {online ? (
          <div
            ref={mapContainerRef}
            style={{ width: '100%', height: 340, borderRadius: 8, overflow: 'hidden' }}
            aria-label="Carte OpenStreetMap du voyage"
          />
        ) : (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <WifiOff size={18} />
              <strong>Mode hors-ligne : liste ordonnée des repères</strong>
            </div>
            <div className="timeline-list">
              {markers.map((m) => (
                <div key={m.id} className="card" style={{ padding: 10 }}>
                  <strong>{m.label}</strong>
                  <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>{m.subtitle}</div>
                  <a
                    className="btn btn--sm"
                    style={{ marginTop: 6 }}
                    href={m.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={14} />
                    Ouvrir dans Google Maps
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}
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
                    {idea.category}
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
