import { buildGoogleMapsPlaceUrl } from '@carnet-de-route/shared';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TripBundle } from '../../data/repository.js';

export interface TripMapMarker {
  id: string;
  kind: 'accommodation' | 'booking' | 'place';
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
  mapsUrl: string;
  dates: string[];
}

interface InteractiveTripMapProps {
  bundle: TripBundle;
  filterDayDate?: string | null;
  selectedEntityId?: string | null;
  onSelectEntity?: (entityId: string) => void;
  height?: number;
  ariaLabel?: string;
}

const MARKER_COLORS: Record<TripMapMarker['kind'], string> = {
  accommodation: '#0f4c5c',
  booking: '#c8551f',
  place: '#1f7a4c',
};

function createSvgDivIcon(color: string, highlighted: boolean): L.DivIcon {
  const size = highlighted ? 34 : 28;
  const h = highlighted ? 44 : 36;
  const stroke = highlighted ? '#f59e0b' : '#ffffff';
  const strokeWidth = highlighted ? 3 : 2;
  const html = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${h}" viewBox="0 0 28 36" aria-hidden="true"><path d="M14 1C6.82 1 1 6.82 1 14c0 9.75 13 21 13 21s13-11.25 13-21C27 6.82 21.18 1 14 1z" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}"/><circle cx="14" cy="14" r="5" fill="#ffffff"/></svg>`;
  return L.divIcon({
    className: highlighted ? 'cdr-map-pin cdr-map-pin--active' : 'cdr-map-pin',
    html,
    iconSize: [size, h],
    iconAnchor: [Math.round(size / 2), h - 1],
    popupAnchor: [0, -(h - 4)],
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function InteractiveTripMap({
  bundle,
  filterDayDate = null,
  selectedEntityId = null,
  onSelectEntity,
  height = 420,
  ariaLabel = 'Carte interactive du voyage',
}: InteractiveTripMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const onSelectRef = useRef(onSelectEntity);
  onSelectRef.current = onSelectEntity;

  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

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

  const allMarkers = useMemo<TripMapMarker[]>(() => {
    const list: TripMapMarker[] = [];

    for (const acc of bundle.accommodations) {
      if (acc.deleted_at !== null || acc.status === 'cancelled') continue;
      if (acc.lat === null || acc.lng === null) continue;
      const dates: string[] = [acc.check_in_date, acc.check_out_date];
      list.push({
        id: acc.id,
        kind: 'accommodation',
        label: acc.name,
        subtitle: `${acc.city ? `${acc.city} · ` : ''}${acc.check_in_date} → ${acc.check_out_date}`,
        lat: acc.lat,
        lng: acc.lng,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: acc.name,
          address: acc.address,
          lat: acc.lat,
          lng: acc.lng,
          maps_url: acc.maps_url,
        }),
        dates,
      });
    }

    for (const bk of bundle.bookings) {
      if (bk.deleted_at !== null || bk.status === 'cancelled') continue;
      if (bk.lat === null || bk.lng === null) continue;
      const dates = [bk.start_local_datetime.slice(0, 10)];
      if (bk.end_local_datetime) {
        dates.push(bk.end_local_datetime.slice(0, 10));
      }
      list.push({
        id: bk.id,
        kind: 'booking',
        label: bk.title,
        subtitle: bk.provider ?? bk.type,
        lat: bk.lat,
        lng: bk.lng,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: bk.title,
          address: bk.address,
          lat: bk.lat,
          lng: bk.lng,
          maps_url: bk.maps_url,
        }),
        dates,
      });
    }

    for (const pl of bundle.places) {
      if (pl.deleted_at !== null) continue;
      if (pl.lat === null || pl.lng === null) continue;
      list.push({
        id: pl.id,
        kind: 'place',
        label: pl.title,
        subtitle: pl.day_date ? `${pl.day_date} · ${pl.category}` : `Idée · ${pl.category}`,
        lat: pl.lat,
        lng: pl.lng,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: pl.title,
          address: pl.address,
          lat: pl.lat,
          lng: pl.lng,
          maps_url: pl.maps_url,
        }),
        dates: pl.day_date ? [pl.day_date] : [],
      });
    }

    return list;
  }, [bundle.accommodations, bundle.bookings, bundle.places]);

  const visibleMarkers = useMemo(() => {
    if (!filterDayDate) return allMarkers;
    const filtered = allMarkers.filter((m) => {
      if (m.dates.includes(filterDayDate)) return true;
      if (m.kind === 'accommodation') {
        const acc = bundle.accommodations.find((a) => a.id === m.id);
        if (acc && acc.check_in_date <= filterDayDate && filterDayDate <= acc.check_out_date) {
          return true;
        }
      }
      return false;
    });
    return filtered.length > 0 ? filtered : allMarkers;
  }, [allMarkers, bundle.accommodations, filterDayDate]);

  useEffect(() => {
    if (!online || !mapContainerRef.current) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersLayerRef.current = null;
      }
      return;
    }

    const map = L.map(mapContainerRef.current, { zoomControl: true });
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);

    const markersMap = markerByIdRef.current;
    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      markersMap.clear();
    };
  }, [online]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markerByIdRef.current.clear();

    if (visibleMarkers.length === 0) {
      map.setView([46.2, 6.1], 5);
      return;
    }

    const bounds = L.latLngBounds([]);
    for (const m of visibleMarkers) {
      const isSelected = m.id === selectedEntityId;
      const marker = L.marker([m.lat, m.lng], {
        icon: createSvgDivIcon(MARKER_COLORS[m.kind], isSelected),
        zIndexOffset: isSelected ? 500 : 0,
      }).addTo(layer);

      marker.bindPopup(
        `<strong>${escapeHtml(m.label)}</strong><br/><span>${escapeHtml(m.subtitle)}</span><br/><a href="${escapeHtml(m.mapsUrl)}" target="_blank" rel="noopener noreferrer">Ouvrir dans Google Maps</a>`,
      );
      marker.on('click', () => {
        onSelectRef.current?.(m.id);
      });
      markerByIdRef.current.set(m.id, marker);
      bounds.extend([m.lat, m.lng]);
    }

    if (selectedEntityId) {
      const selectedMarker = markerByIdRef.current.get(selectedEntityId);
      if (selectedMarker) {
        map.panTo(selectedMarker.getLatLng(), { animate: true });
        selectedMarker.openPopup();
        return;
      }
    }

    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
  }, [visibleMarkers, selectedEntityId]);

  if (!online) {
    return (
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <WifiOff size={16} />
          <strong>Mode hors-ligne : repères ({visibleMarkers.length})</strong>
        </div>
        <div className="timeline-list">
          {visibleMarkers.map((m) => (
            <div
              key={m.id}
              className={`card ${selectedEntityId === m.id ? 'entry-card--selected' : ''}`}
              style={{ padding: 10 }}
              onClick={() => onSelectEntity?.(m.id)}
            >
              <strong>{m.label}</strong>
              <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>{m.subtitle}</div>
              <a
                className="btn btn--sm"
                style={{ marginTop: 6 }}
                href={m.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={13} />
                Google Maps
              </a>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mapContainerRef}
      style={{ width: '100%', height, borderRadius: 10, overflow: 'hidden' }}
      aria-label={ariaLabel}
    />
  );
}
