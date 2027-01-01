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
  startDate: string | null;
  endDate: string | null;
}

interface InteractiveTripMapProps {
  bundle: TripBundle;
  filterDayDate?: string | null;
  selectedEntityId?: string | null;
  markerNumbers?: ReadonlyMap<string, number>;
  onSelectEntity?: (entityId: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  height?: number;
  ariaLabel?: string;
}

const MARKER_COLORS: Record<TripMapMarker['kind'], string> = {
  accommodation: '#0f5c6e',
  booking: '#2b5ea7',
  place: '#157a49',
};

function createSvgDivIcon(color: string, highlighted: boolean, stepNumber?: number): L.DivIcon {
  if (stepNumber !== undefined) {
    const size = highlighted ? 38 : 30;
    const r = highlighted ? 15.5 : 12.5;
    const center = size / 2;
    const stroke = highlighted ? '#f59e0b' : '#ffffff';
    const strokeWidth = highlighted ? 3.5 : 2.5;
    const fontSize = highlighted ? 13 : 12;
    const html = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${center}" cy="${center}" r="${r}" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}"/><text x="${center}" y="${center + 4.5}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${stepNumber}</text></svg>`;
    return L.divIcon({
      className: highlighted ? 'cdr-map-pin cdr-map-pin--active' : 'cdr-map-pin',
      html,
      iconSize: [size, size],
      iconAnchor: [Math.round(center), Math.round(center)],
      popupAnchor: [0, -Math.round(r + 2)],
    });
  }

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

function createMarkerPopupNode(marker: TripMapMarker): HTMLElement {
  const wrap = document.createElement('div');

  const titleEl = document.createElement('strong');
  titleEl.textContent = marker.label;
  wrap.appendChild(titleEl);

  wrap.appendChild(document.createElement('br'));

  const subEl = document.createElement('span');
  subEl.textContent = marker.subtitle;
  wrap.appendChild(subEl);

  wrap.appendChild(document.createElement('br'));

  const linkEl = document.createElement('a');
  linkEl.href = marker.mapsUrl;
  linkEl.target = '_blank';
  linkEl.rel = 'noopener noreferrer';
  linkEl.textContent = 'Ouvrir dans Google Maps';
  wrap.appendChild(linkEl);

  return wrap;
}

export function InteractiveTripMap({
  bundle,
  filterDayDate = null,
  selectedEntityId = null,
  markerNumbers,
  onSelectEntity,
  onMapClick,
  height = 420,
  ariaLabel = 'Carte interactive du voyage',
}: InteractiveTripMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<
    Map<string, { marker: L.Marker; kind: TripMapMarker['kind']; stepNumber?: number }>
  >(new Map());
  const markerNumbersRef = useRef<ReadonlyMap<string, number> | undefined>(markerNumbers);
  markerNumbersRef.current = markerNumbers;
  const selectedEntityIdRef = useRef<string | null>(selectedEntityId);
  const prevSelectedIdRef = useRef<string | null>(null);
  selectedEntityIdRef.current = selectedEntityId;
  const lastBoundsRef = useRef<L.LatLngBounds | null>(null);
  const onSelectRef = useRef(onSelectEntity);
  const onMapClickRef = useRef(onMapClick);
  onSelectRef.current = onSelectEntity;
  onMapClickRef.current = onMapClick;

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
        startDate: acc.check_in_date,
        endDate: acc.check_out_date,
      });
    }

    for (const bk of bundle.bookings) {
      if (bk.deleted_at !== null || bk.status === 'cancelled') continue;
      if (bk.lat === null || bk.lng === null) continue;
      const startDate = bk.start_local_datetime.slice(0, 10);
      const endDate = bk.end_local_datetime ? bk.end_local_datetime.slice(0, 10) : startDate;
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
        startDate,
        endDate,
      });
    }

    for (const pl of bundle.places) {
      if (pl.deleted_at !== null || pl.status === 'cancelled') continue;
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
        startDate: pl.day_date,
        endDate: pl.day_date,
      });
    }

    return list;
  }, [bundle.accommodations, bundle.bookings, bundle.places]);

  const visibleMarkers = useMemo(() => {
    if (!filterDayDate) return allMarkers;
    const filtered = allMarkers.filter((m) => {
      if (!m.startDate) return false;
      const end = m.endDate ?? m.startDate;
      return m.startDate <= filterDayDate && filterDayDate <= end;
    });
    return filtered.length > 0 ? filtered : allMarkers;
  }, [allMarkers, filterDayDate]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!online || !container) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersLayerRef.current = null;
      }
      return;
    }

    const map = L.map(container, { zoomControl: true }).setView([46.2, 6.1], 5);
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);

    const handleClick = (event: L.LeafletMouseEvent) => {
      if (!onMapClickRef.current) return;
      const roundedLat = Math.round(event.latlng.lat * 1_000_000) / 1_000_000;
      const roundedLng = Math.round(event.latlng.lng * 1_000_000) / 1_000_000;
      onMapClickRef.current(roundedLat, roundedLng);
    };
    map.on('click', handleClick);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      let hadSize = container.clientWidth > 0 && container.clientHeight > 0;
      observer = new ResizeObserver(() => {
        if (container.clientWidth > 0 && container.clientHeight > 0) {
          map.invalidateSize();
          if (!hadSize && lastBoundsRef.current && lastBoundsRef.current.isValid()) {
            map.fitBounds(lastBoundsRef.current, { padding: [32, 32], maxZoom: 14 });
          }
          hadSize = true;
        }
      });
      observer.observe(container);
    }

    const markersMap = markerByIdRef.current;
    return () => {
      observer?.disconnect();
      map.off('click', handleClick);
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      markersMap.clear();
    };
  }, [online]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!online || !map || !layer) return;

    layer.clearLayers();
    markerByIdRef.current.clear();
    prevSelectedIdRef.current = null;

    if (visibleMarkers.length === 0) {
      lastBoundsRef.current = null;
      map.setView([46.2, 6.1], 5);
      return;
    }

    const bounds = L.latLngBounds([]);
    const currentSelected = selectedEntityIdRef.current;
    for (const m of visibleMarkers) {
      const isSelected = m.id === currentSelected;
      const stepNumber = markerNumbers?.get(m.id);
      const marker = L.marker([m.lat, m.lng], {
        icon: createSvgDivIcon(MARKER_COLORS[m.kind], isSelected, stepNumber),
        zIndexOffset: isSelected ? 500 : 0,
      }).addTo(layer);

      marker.bindPopup(createMarkerPopupNode(m));
      marker.on('click', () => {
        onSelectRef.current?.(m.id);
      });
      markerByIdRef.current.set(m.id, { marker, kind: m.kind, stepNumber });
      bounds.extend([m.lat, m.lng]);
    }
    lastBoundsRef.current = bounds;

    if (currentSelected && markerByIdRef.current.has(currentSelected)) {
      const entry = markerByIdRef.current.get(currentSelected)!;
      prevSelectedIdRef.current = currentSelected;
      map.panTo(entry.marker.getLatLng(), { animate: true });
      entry.marker.openPopup();
      return;
    }

    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
  }, [markerNumbers, online, visibleMarkers]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!online || !map) return;

    const prevId = prevSelectedIdRef.current;
    if (prevId && prevId !== selectedEntityId) {
      const prevEntry = markerByIdRef.current.get(prevId);
      if (prevEntry) {
        prevEntry.marker.setIcon(
          createSvgDivIcon(
            MARKER_COLORS[prevEntry.kind],
            false,
            markerNumbersRef.current?.get(prevId) ?? prevEntry.stepNumber,
          ),
        );
        prevEntry.marker.setZIndexOffset(0);
      }
    }

    if (selectedEntityId) {
      const nextEntry = markerByIdRef.current.get(selectedEntityId);
      if (nextEntry) {
        nextEntry.marker.setIcon(
          createSvgDivIcon(
            MARKER_COLORS[nextEntry.kind],
            true,
            markerNumbersRef.current?.get(selectedEntityId) ?? nextEntry.stepNumber,
          ),
        );
        nextEntry.marker.setZIndexOffset(500);
        map.panTo(nextEntry.marker.getLatLng(), { animate: true });
        nextEntry.marker.openPopup();
      }
    }
    prevSelectedIdRef.current = selectedEntityId;
  }, [online, selectedEntityId]);

  if (!online) {
    return (
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <WifiOff size={16} />
          <strong>Mode hors-ligne : repères ({visibleMarkers.length})</strong>
        </div>
        <div className="timeline-list">
          {visibleMarkers.map((m) => {
            const stepNumber = markerNumbers?.get(m.id);
            return (
              <div
                key={m.id}
                className={`card ${selectedEntityId === m.id ? 'entry-card--selected' : ''}`}
                style={{ padding: 10 }}
                onClick={() => onSelectEntity?.(m.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {stepNumber !== undefined && (
                    <span
                      className={`timeline-pin timeline-pin--${m.kind}`}
                      style={{ marginTop: 0 }}
                    >
                      {stepNumber}
                    </span>
                  )}
                  <strong>{m.label}</strong>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>{m.subtitle}</div>
                <a
                  className="chip-btn"
                  style={{ marginTop: 6, width: 'fit-content' }}
                  href={m.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={13} />
                  Google Maps
                </a>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="map-wrap">
      <div
        ref={mapContainerRef}
        style={{
          width: '100%',
          height,
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
        }}
        aria-label={ariaLabel}
      />
      <div className="map-legend" aria-label="Légende de la carte">
        <span className="map-legend__item">
          <span className="map-legend__dot" style={{ background: MARKER_COLORS.accommodation }} />
          Hébergement
        </span>
        <span className="map-legend__item">
          <span className="map-legend__dot" style={{ background: MARKER_COLORS.booking }} />
          Transport
        </span>
        <span className="map-legend__item">
          <span className="map-legend__dot" style={{ background: MARKER_COLORS.place }} />
          Visite
        </span>
      </div>
    </div>
  );
}
