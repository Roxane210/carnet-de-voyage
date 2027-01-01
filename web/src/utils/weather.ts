import { isValidCoordinates } from '@carnet-de-route/shared';
import { CarnetDeRouteDb, type WeatherCacheRecord } from '../data/indexeddb.js';
import type { TripBundle } from '../data/repository.js';

export const WEATHER_TIMEOUT_MS = 3000;
export const WEATHER_CACHE_TTL_MS = 3 * 60 * 60 * 1000;
export const GEOCODE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const GEOCODE_NEGATIVE_TTL_MS = 60 * 60 * 1000;
export const WEATHER_PRUNE_DAYS = 2;
export const GEOCODE_PRUNE_DAYS = 60;
export const FORECAST_WINDOW_DAYS = 15;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type WeatherIconKind =
  | 'sun'
  | 'partly'
  | 'cloud'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'storm';

export interface DayWeatherDescriptor {
  label: string;
  kind: WeatherIconKind;
}

export interface DayWeatherSummary {
  date: string;
  weatherCode: number;
  label: string;
  kind: WeatherIconKind;
  tempMinC: number;
  tempMaxC: number;
  precipProbMax: number | null;
  fetchedAt: string;
  isStaleOrOffline: boolean;
}

export interface WeatherDayInput {
  date: string;
  city: string | null;
}

export type ResolvedDayLocation =
  | { type: 'coords'; lat: number; lng: number }
  | { type: 'city'; city: string };

export interface WeatherOptions {
  db?: CarnetDeRouteDb;
  fetchFn?: typeof fetch;
  now?: Date;
  isOnline?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  preloadedCache?: Map<string, DayWeatherSummary>;
}

let sharedWeatherDb: CarnetDeRouteDb | null = null;
const failedCityLookups = new Map<string, number>();

export function clearWeatherNegativeCache(): void {
  failedCityLookups.clear();
}

function getDefaultDb(): CarnetDeRouteDb | null {
  if (typeof indexedDB === 'undefined') {
    return null;
  }
  if (!sharedWeatherDb) {
    const db = new CarnetDeRouteDb();
    db.on('versionchange', () => {
      db.close();
      if (sharedWeatherDb === db) {
        sharedWeatherDb = null;
      }
    });
    sharedWeatherDb = db;
  }
  return sharedWeatherDb;
}

function toLocalDayStartMs(isoDate: string): number | null {
  if (!ISO_DATE_RE.test(isoDate)) {
    return null;
  }
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [year, month, day] = parts as [number, number, number];
  const dateObj = new Date(year, month - 1, day);
  if (
    dateObj.getFullYear() !== year ||
    dateObj.getMonth() !== month - 1 ||
    dateObj.getDate() !== day
  ) {
    return null;
  }
  return dateObj.getTime();
}

export function isWithinForecastWindow(dayDate: string, now: Date = new Date()): boolean {
  const targetMs = toLocalDayStartMs(dayDate);
  if (targetMs === null) {
    return false;
  }
  const todayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((targetMs - todayStartMs) / (24 * 60 * 60 * 1000));
  return diffDays >= -1 && diffDays <= FORECAST_WINDOW_DAYS;
}

export function describeWmoCode(code: number): DayWeatherDescriptor {
  if (code === 0) return { label: 'Ciel dégagé', kind: 'sun' };
  if (code === 1 || code === 2) return { label: 'Éclaircies', kind: 'partly' };
  if (code === 3) return { label: 'Couvert', kind: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Brouillard', kind: 'fog' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: 'Pluie / Averses', kind: 'rain' };
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) {
    return { label: 'Neige', kind: 'snow' };
  }
  if (code >= 95 && code <= 99) return { label: 'Orage', kind: 'storm' };
  return { label: 'Temps variable', kind: 'cloud' };
}

function normalizeCityName(raw: string): string {
  return raw.replace(/\([^)]*\)/g, '').trim();
}

function roundCoord2(value: number): string {
  return Math.abs(value) < 0.005 ? '0.00' : value.toFixed(2);
}

function coordKey(lat: number, lng: number): string {
  return `${roundCoord2(lat)},${roundCoord2(lng)}`;
}

function buildWeatherCacheKey(date: string, lat: number, lng: number): string {
  return `${date}|${coordKey(lat, lng)}`;
}

function toIsoLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function recordToSummary(
  record: WeatherCacheRecord,
  isStaleOrOffline: boolean,
): DayWeatherSummary {
  const desc = describeWmoCode(record.weather_code);
  return {
    date: record.date,
    weatherCode: record.weather_code,
    label: desc.label,
    kind: desc.kind,
    tempMinC: record.temp_min_c,
    tempMaxC: record.temp_max_c,
    precipProbMax: record.precip_prob_max,
    fetchedAt: record.fetched_at,
    isStaleOrOffline,
  };
}

/**
 * Aligné sur la priorité de resolveDayCity() :
 * 1. Hébergement actif / arrivée ce jour (nuit en cours ou séjour 1 jour)
 * 2. Visite / lieu planifié ce jour
 * 3. Réservation couvrant ce jour
 * 4. Hébergement en départ ce jour
 * 5. Ville du jour (pour géocodage Open-Meteo mis en cache)
 */
export function resolveDayLocation(
  day: WeatherDayInput,
  bundle: Pick<TripBundle, 'accommodations' | 'bookings' | 'places'>,
): ResolvedDayLocation | null {
  for (const acc of bundle.accommodations) {
    if (acc.deleted_at !== null || acc.status === 'cancelled') continue;
    if (!isValidCoordinates(acc.lat, acc.lng) || typeof acc.lng !== 'number') continue;
    const isStayingOrCheckIn =
      (acc.check_in_date <= day.date && day.date < acc.check_out_date) ||
      (acc.check_in_date === day.date && acc.check_out_date === day.date);
    if (isStayingOrCheckIn) {
      return { type: 'coords', lat: acc.lat, lng: acc.lng };
    }
  }

  for (const pl of bundle.places) {
    if (pl.deleted_at !== null || pl.status === 'cancelled') continue;
    if (pl.day_date === day.date && isValidCoordinates(pl.lat, pl.lng) && typeof pl.lng === 'number') {
      return { type: 'coords', lat: pl.lat, lng: pl.lng };
    }
  }

  for (const bk of bundle.bookings) {
    if (bk.deleted_at !== null || bk.status === 'cancelled') continue;
    if (!isValidCoordinates(bk.lat, bk.lng) || typeof bk.lng !== 'number') continue;
    const startDate = bk.start_local_datetime.slice(0, 10);
    const endDate = bk.end_local_datetime ? bk.end_local_datetime.slice(0, 10) : startDate;
    if (startDate <= day.date && day.date <= endDate) {
      return { type: 'coords', lat: bk.lat, lng: bk.lng };
    }
  }

  for (const acc of bundle.accommodations) {
    if (acc.deleted_at !== null || acc.status === 'cancelled') continue;
    if (!isValidCoordinates(acc.lat, acc.lng) || typeof acc.lng !== 'number') continue;
    if (acc.check_out_date === day.date) {
      return { type: 'coords', lat: acc.lat, lng: acc.lng };
    }
  }

  if (day.city) {
    const cleaned = normalizeCityName(day.city);
    if (cleaned.length >= 2) {
      return { type: 'city', city: cleaned };
    }
  }

  return null;
}

export function buildWeatherLocationSignature(
  days: WeatherDayInput[],
  bundle: Pick<TripBundle, 'accommodations' | 'bookings' | 'places'>,
): string {
  return days
    .map((day) => {
      const loc = resolveDayLocation(day, bundle);
      if (!loc) return `${day.date}|none`;
      return loc.type === 'coords'
        ? `${day.date}|${coordKey(loc.lat, loc.lng)}`
        : `${day.date}|city:${loc.city.toLowerCase()}`;
    })
    .join(';');
}

async function fetchJsonWithTimeout(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<unknown> {
  if (externalSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function resolveCoordsWithCache(
  location: ResolvedDayLocation,
  db: CarnetDeRouteDb,
  fetchFn: typeof fetch,
  nowMs: number,
  timeoutMs: number,
  canFetch: boolean,
  externalSignal?: AbortSignal,
): Promise<{ lat: number; lng: number } | null> {
  if (location.type === 'coords') {
    return { lat: location.lat, lng: location.lng };
  }

  const cityKey = location.city.toLowerCase();
  let cached: { lat: number; lng: number; fetched_at: string } | undefined;
  try {
    cached = await db.geocode_cache.get(cityKey);
  } catch {
    cached = undefined;
  }

  if (cached) {
    const ageMs = nowMs - Date.parse(cached.fetched_at);
    if (!canFetch || (Number.isFinite(ageMs) && ageMs < GEOCODE_CACHE_TTL_MS)) {
      return { lat: cached.lat, lng: cached.lng };
    }
  }

  if (!canFetch || externalSignal?.aborted) {
    return cached ? { lat: cached.lat, lng: cached.lng } : null;
  }

  const failedAt = failedCityLookups.get(cityKey);
  if (failedAt !== undefined && nowMs - failedAt < GEOCODE_NEGATIVE_TTL_MS) {
    return cached ? { lat: cached.lat, lng: cached.lng } : null;
  }

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location.city)}&count=1&language=fr&format=json`;
    const json = await fetchJsonWithTimeout(url, fetchFn, timeoutMs, externalSignal);
    const results =
      json && typeof json === 'object' && Array.isArray((json as { results?: unknown }).results)
        ? (json as { results: unknown[] }).results
        : [];
    const first =
      results[0] && typeof results[0] === 'object'
        ? (results[0] as { latitude?: unknown; longitude?: unknown; name?: unknown })
        : null;

    if (
      first &&
      isValidCoordinates(first.latitude as number, first.longitude as number) &&
      typeof first.longitude === 'number'
    ) {
      const cityName =
        typeof first.name === 'string' && first.name.trim().length > 0
          ? first.name.trim()
          : location.city;
      failedCityLookups.delete(cityKey);
      try {
        await db.geocode_cache.put({
          city_key: cityKey,
          city_name: cityName,
          lat: first.latitude as number,
          lng: first.longitude,
          fetched_at: new Date(nowMs).toISOString(),
        });
      } catch {
        // Ignore IndexedDB quota/write failure
      }
      return { lat: first.latitude as number, lng: first.longitude };
    }
    failedCityLookups.set(cityKey, nowMs);
  } catch {
    if (!externalSignal?.aborted) {
      failedCityLookups.set(cityKey, nowMs);
    }
    if (cached) {
      return { lat: cached.lat, lng: cached.lng };
    }
  }
  return null;
}

async function pruneExpiredCache(db: CarnetDeRouteDb, now: Date): Promise<void> {
  try {
    const weatherCutoff = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - WEATHER_PRUNE_DAYS,
    );
    const geocodeCutoff = new Date(now.getTime() - GEOCODE_PRUNE_DAYS * 24 * 60 * 60 * 1000);
    await db.weather_cache.where('date').below(toIsoLocalDate(weatherCutoff)).delete();
    await db.geocode_cache.where('fetched_at').below(geocodeCutoff.toISOString()).delete();
  } catch {
    // Purge best-effort
  }
}

export async function loadCachedWeatherForDays(
  days: WeatherDayInput[],
  bundle: Pick<TripBundle, 'accommodations' | 'bookings' | 'places'>,
  options: WeatherOptions = {},
): Promise<Map<string, DayWeatherSummary>> {
  const result = new Map<string, DayWeatherSummary>();
  const db = options.db ?? getDefaultDb();
  if (!db || days.length === 0) {
    return result;
  }

  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const isOnline =
    options.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : false);

  try {
    for (const day of days) {
      const loc = resolveDayLocation(day, bundle);
      if (!loc) continue;

      let coords: { lat: number; lng: number } | null = null;
      if (loc.type === 'coords') {
        coords = { lat: loc.lat, lng: loc.lng };
      } else {
        const geo = await db.geocode_cache.get(loc.city.toLowerCase());
        if (geo) {
          coords = { lat: geo.lat, lng: geo.lng };
        }
      }

      if (!coords) continue;
      const record = await db.weather_cache.get(
        buildWeatherCacheKey(day.date, coords.lat, coords.lng),
      );
      if (!record) continue;

      const ageMs = nowMs - Date.parse(record.fetched_at);
      const stale = !isOnline || !Number.isFinite(ageMs) || ageMs >= WEATHER_CACHE_TTL_MS;
      result.set(day.date, recordToSummary(record, stale));
    }
  } catch {
    return result;
  }

  return result;
}

export async function refreshWeatherForDays(
  days: WeatherDayInput[],
  bundle: Pick<TripBundle, 'accommodations' | 'bookings' | 'places'>,
  options: WeatherOptions = {},
): Promise<Map<string, DayWeatherSummary>> {
  const db = options.db ?? getDefaultDb();
  if (!db || days.length === 0) {
    return new Map();
  }

  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const timeoutMs = options.timeoutMs ?? WEATHER_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;
  const isOnline =
    options.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : false);
  const externalSignal = options.signal;

  const cachedMap =
    options.preloadedCache ??
    (await loadCachedWeatherForDays(days, bundle, {
      db,
      now,
      isOnline,
    }));

  if (!isOnline || externalSignal?.aborted) {
    return cachedMap;
  }

  const pendingDays: Array<{ date: string; loc: ResolvedDayLocation }> = [];
  const uniqueCities = new Map<string, ResolvedDayLocation>();

  for (const day of days) {
    if (!isWithinForecastWindow(day.date, now)) {
      continue;
    }
    const existing = cachedMap.get(day.date);
    if (existing && !existing.isStaleOrOffline) {
      continue;
    }
    const loc = resolveDayLocation(day, bundle);
    if (!loc) continue;
    pendingDays.push({ date: day.date, loc });
    if (loc.type === 'city') {
      uniqueCities.set(loc.city.toLowerCase(), loc);
    }
  }

  if (pendingDays.length === 0) {
    return cachedMap;
  }

  // Géocodage des villes uniques en parallèle (avec cache + cache négatif)
  const resolvedCityCoords = new Map<string, { lat: number; lng: number } | null>();
  await Promise.allSettled(
    Array.from(uniqueCities.entries()).map(async ([cityKey, loc]) => {
      const coords = await resolveCoordsWithCache(
        loc,
        db,
        fetchFn,
        nowMs,
        timeoutMs,
        true,
        externalSignal,
      );
      resolvedCityCoords.set(cityKey, coords);
    }),
  );

  // Regroupe les jours par coordonnées arrondies à 0.01° (~1,1 km)
  const groups = new Map<string, { lat: number; lng: number; dates: string[] }>();
  for (const pending of pendingDays) {
    const coords =
      pending.loc.type === 'coords'
        ? { lat: pending.loc.lat, lng: pending.loc.lng }
        : (resolvedCityCoords.get(pending.loc.city.toLowerCase()) ?? null);
    if (!coords) continue;
    const zKey = coordKey(coords.lat, coords.lng);
    const group = groups.get(zKey);
    if (group) {
      group.dates.push(pending.date);
    } else {
      groups.set(zKey, { lat: coords.lat, lng: coords.lng, dates: [pending.date] });
    }
  }

  const merged = new Map(cachedMap);

  await Promise.allSettled(
    Array.from(groups.values()).map(async (group) => {
      if (externalSignal?.aborted) return;
      const latParam = roundCoord2(group.lat);
      const lngParam = roundCoord2(group.lng);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latParam)}&longitude=${encodeURIComponent(lngParam)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&past_days=1&forecast_days=16`;
      const rawPayload = await fetchJsonWithTimeout(url, fetchFn, timeoutMs, externalSignal);
      if (!rawPayload || typeof rawPayload !== 'object') {
        return;
      }
      const daily = (rawPayload as { daily?: unknown }).daily;
      if (!daily || typeof daily !== 'object') {
        return;
      }
      const d = daily as Record<string, unknown>;
      if (
        !Array.isArray(d.time) ||
        !Array.isArray(d.weather_code) ||
        !Array.isArray(d.temperature_2m_min) ||
        !Array.isArray(d.temperature_2m_max)
      ) {
        return;
      }
      const precips = Array.isArray(d.precipitation_probability_max)
        ? d.precipitation_probability_max
        : [];

      const recordsToPut: WeatherCacheRecord[] = [];
      for (let i = 0; i < d.time.length; i += 1) {
        const date = d.time[i];
        const code = d.weather_code[i];
        const tMin = d.temperature_2m_min[i];
        const tMax = d.temperature_2m_max[i];
        if (
          typeof date !== 'string' ||
          toLocalDayStartMs(date) === null ||
          typeof code !== 'number' ||
          !Number.isInteger(code) ||
          typeof tMin !== 'number' ||
          !Number.isFinite(tMin) ||
          typeof tMax !== 'number' ||
          !Number.isFinite(tMax)
        ) {
          continue;
        }
        const precipRaw = precips[i];
        const precip =
          typeof precipRaw === 'number' && Number.isFinite(precipRaw)
            ? Math.min(100, Math.max(0, Math.round(precipRaw)))
            : null;
        recordsToPut.push({
          cache_key: buildWeatherCacheKey(date, group.lat, group.lng),
          lat: Number(latParam),
          lng: Number(lngParam),
          date,
          weather_code: code,
          temp_min_c: tMin,
          temp_max_c: tMax,
          precip_prob_max: precip,
          fetched_at: nowIso,
        });
      }

      if (recordsToPut.length > 0) {
        try {
          await db.weather_cache.bulkPut(recordsToPut);
        } catch {
          // Conserve les résultats en mémoire si l'écriture IndexedDB échoue
        }
      }

      for (const rec of recordsToPut) {
        if (group.dates.includes(rec.date)) {
          merged.set(rec.date, recordToSummary(rec, false));
        }
      }
    }),
  );

  void pruneExpiredCache(db, now);
  return merged;
}

export function formatShortCacheDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}
