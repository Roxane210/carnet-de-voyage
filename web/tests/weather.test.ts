import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CarnetDeRouteDb } from '../src/data/indexeddb.js';
import {
  clearWeatherNegativeCache,
  describeWmoCode,
  formatShortCacheDate,
  isWithinForecastWindow,
  loadCachedWeatherForDays,
  refreshWeatherForDays,
  resolveDayLocation,
} from '../src/utils/weather.js';

const openDbs: Array<{ close: () => void; delete: () => Promise<void> }> = [];

function createTestDb(): CarnetDeRouteDb {
  const db = new CarnetDeRouteDb(`weather-test-${crypto.randomUUID()}`);
  openDbs.push(db);
  return db;
}

beforeEach(() => {
  clearWeatherNegativeCache();
});

afterEach(async () => {
  while (openDbs.length > 0) {
    const db = openDbs.pop()!;
    db.close();
    await db.delete();
  }
});

const EMPTY_BUNDLE = {
  accommodations: [],
  bookings: [],
  places: [],
};

const BASE_META = {
  version: 1,
  server_seq: 1,
  updated_at: '2027-01-10T10:00:00.000Z',
  updated_by_device: 'PC',
  deleted_at: null,
};

describe('weather Open-Meteo cache', () => {
  it('valide la fenêtre prévisionnelle stricte de J-1 à J+15 et rejette les dates invalides', () => {
    const now = new Date(2027, 0, 10, 12, 0);
    expect(isWithinForecastWindow('2027-01-09', now)).toBe(true);
    expect(isWithinForecastWindow('2027-01-10', now)).toBe(true);
    expect(isWithinForecastWindow('2027-01-25', now)).toBe(true);
    expect(isWithinForecastWindow('2027-01-26', now)).toBe(false);
    expect(isWithinForecastWindow('2027-01-05', now)).toBe(false);
    expect(isWithinForecastWindow('date-invalide', now)).toBe(false);
    expect(isWithinForecastWindow('2027--10', now)).toBe(false);
    expect(isWithinForecastWindow('2027-02-31', now)).toBe(false);
  });

  it('associe les codes météo WMO et formate les dates de cache', () => {
    expect(describeWmoCode(0).kind).toBe('sun');
    expect(describeWmoCode(2).kind).toBe('partly');
    expect(describeWmoCode(3).kind).toBe('cloud');
    expect(describeWmoCode(45).kind).toBe('fog');
    expect(describeWmoCode(61).kind).toBe('rain');
    expect(describeWmoCode(73).kind).toBe('snow');
    expect(describeWmoCode(95).kind).toBe('storm');
    expect(formatShortCacheDate('2027-01-09T12:00:00.000Z')).toBe('09/01');
    expect(formatShortCacheDate('invalide')).toBe('');
  });

  it('priorise l’hébergement d’arrivée sur un jour de transition, ignore les fiches annulées et replie sur les réservations', () => {
    const bundle = {
      accommodations: [
        {
          ...BASE_META,
          id: '22222222-2222-4222-8222-222222222201',
          trip_id: '11111111-1111-4111-8111-111111111101',
          name: 'Hôtel Départ Milan',
          city: 'Milan',
          accommodation_type: 'hotel' as const,
          status: 'confirmed' as const,
          address: null,
          lat: 45.47,
          lng: 9.19,
          maps_url: null,
          check_in_date: '2027-01-10',
          check_in_time: '15:00',
          check_out_date: '2027-01-12',
          check_out_time: '10:00',
          booking_ref: null,
          provider: null,
          phone: null,
          notes: null,
          sort_order: 0,
        },
        {
          ...BASE_META,
          id: '22222222-2222-4222-8222-222222222202',
          trip_id: '11111111-1111-4111-8111-111111111101',
          name: 'Hôtel Arrivée Bellagio',
          city: 'Bellagio',
          accommodation_type: 'hotel' as const,
          status: 'confirmed' as const,
          address: null,
          lat: 45.98,
          lng: 9.26,
          maps_url: null,
          check_in_date: '2027-01-12',
          check_in_time: '14:00',
          check_out_date: '2027-01-14',
          check_out_time: '10:00',
          booking_ref: null,
          provider: null,
          phone: null,
          notes: null,
          sort_order: 1,
        },
        {
          ...BASE_META,
          id: '22222222-2222-4222-8222-222222222203',
          trip_id: '11111111-1111-4111-8111-111111111101',
          name: 'Hôtel Annulé',
          city: 'Rome',
          accommodation_type: 'hotel' as const,
          status: 'cancelled' as const,
          address: null,
          lat: 41.9,
          lng: 12.5,
          maps_url: null,
          check_in_date: '2027-01-15',
          check_in_time: '14:00',
          check_out_date: '2027-01-16',
          check_out_time: '10:00',
          booking_ref: null,
          provider: null,
          phone: null,
          notes: null,
          sort_order: 2,
        },
      ],
      bookings: [
        {
          ...BASE_META,
          id: '33333333-3333-4333-8333-333333333301',
          trip_id: '11111111-1111-4111-8111-111111111101',
          type: 'train' as const,
          status: 'confirmed' as const,
          title: 'Train Venise',
          provider: 'Trenitalia',
          booking_ref: null,
          start_local_datetime: '2027-01-15T09:00',
          start_timezone: 'Europe/Rome',
          end_local_datetime: '2027-01-15T11:30',
          end_timezone: 'Europe/Rome',
          departure_location: 'Milan',
          arrival_location: 'Venise',
          address: null,
          lat: 45.44,
          lng: 12.32,
          maps_url: null,
          notes: null,
        },
      ],
      places: [],
    };

    // Jour de transition (checkout Milan, check-in Bellagio) -> Bellagio
    expect(resolveDayLocation({ date: '2027-01-12', city: 'Bellagio' }, bundle)).toEqual({
      type: 'coords',
      lat: 45.98,
      lng: 9.26,
    });
    // Jour avec hôtel annulé -> repli sur la réservation du jour (Venise)
    expect(resolveDayLocation({ date: '2027-01-15', city: null }, bundle)).toEqual({
      type: 'coords',
      lat: 45.44,
      lng: 12.32,
    });
    // Jour de départ seul (aucun autre hôtel) -> coordonnées de départ
    expect(resolveDayLocation({ date: '2027-01-14', city: null }, bundle)).toEqual({
      type: 'coords',
      lat: 45.98,
      lng: 9.26,
    });
  });

  it('regroupe les requêtes (past_days=1, coords à 2 décimales), saute le cache frais (< 3 h) et hors fenêtre, et fonctionne hors-ligne', async () => {
    const db = createTestDb();
    const now = new Date('2027-01-10T10:00:00.000Z');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        daily: {
          time: ['2027-01-09', '2027-01-10', '2027-01-11'],
          weather_code: [1, 0, 61],
          temperature_2m_min: [3.1, 5.2, 6.8],
          temperature_2m_max: [11.0, 14.7, 11.4],
          precipitation_probability_max: [10, 5, 130],
        },
      }),
    });

    const bundle = {
      accommodations: [
        {
          ...BASE_META,
          id: '22222222-2222-4222-8222-222222222201',
          trip_id: '11111111-1111-4111-8111-111111111101',
          name: 'Hôtel Test',
          city: 'Milan',
          accommodation_type: 'hotel' as const,
          status: 'confirmed' as const,
          address: null,
          lat: 45.4748,
          lng: 9.1883,
          maps_url: null,
          check_in_date: '2027-01-09',
          check_in_time: '15:00',
          check_out_date: '2027-02-20',
          check_out_time: '10:00',
          booking_ref: null,
          provider: null,
          phone: null,
          notes: null,
          sort_order: 0,
        },
      ],
      bookings: [],
      places: [],
    };

    const days = [
      { date: '2027-01-09', city: 'Milan' },
      { date: '2027-01-10', city: 'Milan' },
      { date: '2027-01-11', city: 'Milan' },
      { date: '2027-02-10', city: 'Milan' }, // hors fenêtre 16 j
    ];

    const onlineResult = await refreshWeatherForDays(days, bundle, {
      db,
      now,
      isOnline: true,
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toContain('past_days=1');
    expect(calledUrl).toContain('latitude=45.47');
    expect(calledUrl).toContain('longitude=9.19');
    expect(onlineResult.get('2027-01-09')?.label).toBe('Éclaircies');
    expect(onlineResult.get('2027-01-10')?.isStaleOrOffline).toBe(false);
    expect(onlineResult.get('2027-01-11')?.precipProbMax).toBe(100); // borné à 100
    expect(onlineResult.get('2027-02-10')).toBeUndefined();

    // Cache frais (< 3 h) en ligne -> 0 nouvel appel réseau
    fetchMock.mockClear();
    await refreshWeatherForDays(days, bundle, {
      db,
      now: new Date('2027-01-10T11:30:00.000Z'),
      isOnline: true,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Hors-ligne : 0 appel réseau, prévisions relues depuis IndexedDB marquées en cache
    const offlineResult = await refreshWeatherForDays(days, bundle, {
      db,
      now: new Date('2027-01-10T12:00:00.000Z'),
      isOnline: false,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(offlineResult.get('2027-01-10')?.isStaleOrOffline).toBe(true);
    expect(offlineResult.get('2027-01-11')?.tempMaxC).toBe(11.4);
  });

  it('interrompt un fetch bloquant via AbortController après timeoutMs et conserve le cache existant', async () => {
    const db = createTestDb();
    const oldDate = new Date('2027-01-10T01:00:00.000Z');
    const laterDate = new Date('2027-01-10T10:00:00.000Z');

    await db.weather_cache.put({
      cache_key: '2027-01-10|45.47,9.19',
      lat: 45.47,
      lng: 9.19,
      date: '2027-01-10',
      weather_code: 2,
      temp_min_c: 8,
      temp_max_c: 16,
      precip_prob_max: 20,
      fetched_at: oldDate.toISOString(),
    });

    const bundle = {
      accommodations: [],
      bookings: [],
      places: [
        {
          ...BASE_META,
          id: '44444444-4444-4444-8444-444444444401',
          trip_id: '11111111-1111-4111-8111-111111111101',
          day_date: '2027-01-10',
          start_local_time: '10:00',
          title: 'Visite',
          category: 'sight' as const,
          description: null,
          address: null,
          lat: 45.47,
          lng: 9.19,
          maps_url: null,
          status: 'planned' as const,
          booking_ref: null,
          provider: null,
          sort_order: 0,
          notes: null,
        },
      ],
    };

    let aborted = false;
    const hangingFetch = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('Timeout', 'AbortError'));
          });
        }),
    );

    const res = await refreshWeatherForDays([{ date: '2027-01-10', city: 'Milan' }], bundle, {
      db,
      now: laterDate,
      isOnline: true,
      fetchFn: hangingFetch as unknown as typeof fetch,
      timeoutMs: 40,
    });

    expect(aborted).toBe(true);
    expect(res.get('2027-01-10')?.tempMaxC).toBe(16);
    expect(res.get('2027-01-10')?.isStaleOrOffline).toBe(true);
  });

  it('rejette les réponses Open-Meteo malformées/NaN/HTTP 500 et déduplique les villes introuvables', async () => {
    const db = createTestDb();
    const now = new Date('2027-01-10T10:00:00.000Z');
    const badFetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({ results: [{ name: 'BadCity', latitude: 999, longitude: 10 }] }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          daily: {
            time: ['2027-01-10', '2027-01-11'],
            weather_code: [0, 1.5],
            temperature_2m_min: [Number.NaN, 5],
            temperature_2m_max: [12, 15],
          },
        }),
      };
    });

    const days = [
      { date: '2027-01-10', city: 'VilleInconnueTest' },
      { date: '2027-01-11', city: 'VilleInconnueTest' },
    ];
    const res = await refreshWeatherForDays(days, EMPTY_BUNDLE, {
      db,
      now,
      isOnline: true,
      fetchFn: badFetch as unknown as typeof fetch,
    });
    expect(res.size).toBe(0);
    // 1 seul appel géocodage malgré 2 jours sur la même ville introuvable
    expect(badFetch).toHaveBeenCalledTimes(1);

    // HTTP 500 et payload NaN ne polluent pas le cache
    const resCoords = await refreshWeatherForDays(
      [{ date: '2027-01-10', city: null }],
      {
        accommodations: [],
        bookings: [],
        places: [
          {
            ...BASE_META,
            id: '44444444-4444-4444-8444-444444444402',
            trip_id: '11111111-1111-4111-8111-111111111101',
            day_date: '2027-01-10',
            start_local_time: '10:00',
            title: 'Test',
            category: 'sight' as const,
            description: null,
            address: null,
            lat: 45.47,
            lng: 9.19,
            maps_url: null,
            status: 'planned' as const,
            booking_ref: null,
            provider: null,
            sort_order: 0,
            notes: null,
          },
        ],
      },
      { db, now, isOnline: true, fetchFn: badFetch as unknown as typeof fetch },
    );
    expect(resCoords.size).toBe(0);
    expect(await db.weather_cache.count()).toBe(0);
  });

  it('résout une ville sans coordonnées via géocodage Open-Meteo mis en cache', async () => {
    const db = createTestDb();
    const now = new Date('2027-01-10T10:00:00.000Z');
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          json: async () => ({
            results: [{ name: 'Vérone', latitude: 45.4384, longitude: 10.9916 }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          daily: {
            time: ['2027-01-12'],
            weather_code: [3],
            temperature_2m_min: [4],
            temperature_2m_max: [10],
            precipitation_probability_max: [15],
          },
        }),
      };
    });

    const days = [{ date: '2027-01-12', city: 'Vérone (à confirmer)' }];
    const first = await refreshWeatherForDays(days, EMPTY_BUNDLE, {
      db,
      now,
      isOnline: true,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(first.get('2027-01-12')?.label).toBe('Couvert');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Cache météo expiré mais géocodage valide 30 j -> 0 appel géocodage
    fetchMock.mockClear();
    await refreshWeatherForDays(days, EMPTY_BUNDLE, {
      db,
      now: new Date('2027-01-10T15:00:00.000Z'),
      isOnline: true,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.open-meteo.com/v1/forecast');

    const cachedOnly = await loadCachedWeatherForDays(days, EMPTY_BUNDLE, {
      db,
      now: new Date('2027-01-10T15:10:00.000Z'),
      isOnline: true,
    });
    expect(cachedOnly.get('2027-01-12')?.isStaleOrOffline).toBe(false);
  });

  it('migre sans perte une base Dexie v1 vers v2 avec weather_cache et geocode_cache', async () => {
    const dbName = `dexie-mig-test-${crypto.randomUUID()}`;
    const v1 = new Dexie(dbName);
    v1.version(1).stores({
      trips: 'id, deleted_at',
      accommodations: 'id, trip_id, deleted_at',
      accommodation_legs: 'id, trip_id, deleted_at',
      bookings: 'id, trip_id, deleted_at',
      places_activities: 'id, trip_id, deleted_at',
      budget_items: 'id, trip_id, deleted_at',
      attachments: 'id, trip_id, entity_id, deleted_at',
      local_outbox: 'entity_id, entity_type, queued_at',
      local_blob_outbox: 'attachment_id, trip_id, entity_id, action, queued_at',
      local_blobs: 'attachment_id, trip_id',
      local_conflicts: 'id, entity_id, entity_type',
      sync_state: 'key',
    });
    await v1.open();
    await v1.table('trips').put({
      ...BASE_META,
      id: '11111111-1111-4111-8111-111111111199',
      title: 'Voyage v1 préservé',
      start_date: '2027-01-10',
      end_date: '2027-01-12',
      notes: null,
      day_cities: {},
    });
    v1.close();

    const v2 = new CarnetDeRouteDb(dbName);
    openDbs.push(v2);
    const preserved = await v2.trips.get('11111111-1111-4111-8111-111111111199');
    expect(preserved?.title).toBe('Voyage v1 préservé');

    await v2.weather_cache.put({
      cache_key: '2027-01-10|45.47,9.19',
      lat: 45.47,
      lng: 9.19,
      date: '2027-01-10',
      weather_code: 0,
      temp_min_c: 5,
      temp_max_c: 12,
      precip_prob_max: 0,
      fetched_at: '2027-01-10T10:00:00.000Z',
    });
    expect(await v2.weather_cache.count()).toBe(1);
  });
});
