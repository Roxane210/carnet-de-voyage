import type { TransportMode } from './models.js';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface MapsLocationInput {
  address?: string | null;
  name?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export function isValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function formatLocationParam(location: MapsLocationInput): string {
  if (isValidCoordinates(location.lat, location.lng) && typeof location.lng === 'number') {
    return `${location.lat},${location.lng}`;
  }
  const address = location.address?.trim();
  if (address) {
    return address;
  }
  const name = location.name?.trim();
  if (name) {
    return name;
  }
  return '';
}

export function mapTransportModeToGoogle(mode: TransportMode): 'driving' | 'walking' | 'transit' {
  switch (mode) {
    case 'car':
      return 'driving';
    case 'walk':
      return 'walking';
    case 'train':
    case 'bus':
    case 'ferry':
    case 'flight':
      return 'transit';
  }
}

export function buildGoogleMapsDirectionsUrl(
  origin: MapsLocationInput,
  destination: MapsLocationInput,
  mode: TransportMode = 'car',
): string {
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  const originParam = formatLocationParam(origin);
  const destinationParam = formatLocationParam(destination);
  if (originParam) {
    url.searchParams.set('origin', originParam);
  }
  if (destinationParam) {
    url.searchParams.set('destination', destinationParam);
  }
  url.searchParams.set('travelmode', mapTransportModeToGoogle(mode));
  return url.toString();
}

export function buildGoogleMapsPoiSearchUrl(query: string, location: MapsLocationInput): string {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  const loc = formatLocationParam(location);
  const cleanQuery = query.trim();
  const fullQuery = [cleanQuery, loc ? `near ${loc}` : ''].filter(Boolean).join(' ');
  url.searchParams.set('query', fullQuery);
  return url.toString();
}

export function sanitizeHttpUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

export function buildGoogleMapsPlaceUrl(
  place: MapsLocationInput & { maps_url?: string | null },
): string {
  const safeUrl = sanitizeHttpUrl(place.maps_url);
  if (safeUrl) {
    return safeUrl;
  }
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', formatLocationParam(place));
  return url.toString();
}

function parseCoordinatePair(rawLat: string | undefined, rawLng: string | undefined): Coordinates | null {
  if (!rawLat || !rawLng) {
    return null;
  }
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!isValidCoordinates(lat, lng)) {
    return null;
  }
  return { lat, lng };
}

export function parseGoogleMapsCoordinates(rawUrl: string): Coordinates | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return null;
  }

  const host = parsedUrl.hostname.toLowerCase();
  if (host === 'maps.app.goo.gl' || host === 'goo.gl') {
    return null;
  }

  // 1. Marqueur exact Google Maps (!3dlat!4dlng) prioritaire sur le centre de vue (@lat,lng)
  const bangMatch = trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (bangMatch) {
    const coords = parseCoordinatePair(bangMatch[1], bangMatch[2]);
    if (coords) {
      return coords;
    }
  }

  // 2. Coordonnées dans le chemin (@lat,lng)
  const atMatch = trimmed.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const coords = parseCoordinatePair(atMatch[1], atMatch[2]);
    if (coords) {
      return coords;
    }
  }

  // 3. Paramètres de requête (?q=lat,lng, destination=lat,lng, ll=lat,lng, query=lat,lng)
  for (const paramName of ['q', 'destination', 'll', 'query']) {
    const value = parsedUrl.searchParams.get(paramName);
    if (!value) {
      continue;
    }
    const paramMatch = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (paramMatch) {
      const coords = parseCoordinatePair(paramMatch[1], paramMatch[2]);
      if (coords) {
        return coords;
      }
    }
  }

  return null;
}
