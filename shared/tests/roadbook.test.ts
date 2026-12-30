import { describe, expect, it } from 'vitest';
import {
  computeTripTotals,
  deriveAccommodationPairs,
  diffLocalDatesDays,
  groupRoadbookByDay,
} from '../src/roadbook.js';
import type {
  Accommodation,
  AccommodationLeg,
  Booking,
  BudgetItem,
  PlaceActivity,
  Trip,
} from '../src/models.js';

const BASE_META = {
  version: 1,
  server_seq: 1,
  updated_at: '2026-12-27T10:00:00.000Z',
  updated_by_device: 'PC',
  deleted_at: null,
};

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const ACC_1_ID = '22222222-2222-4222-8222-222222222221';
const ACC_2_ID = '22222222-2222-4222-8222-222222222222';
const ACC_3_ID = '22222222-2222-4222-8222-222222222223';

function makeAccommodation(
  id: string,
  name: string,
  checkIn: string,
  checkOut: string,
  sortOrder = 0,
  overrides: Partial<Accommodation> = {},
): Accommodation {
  return {
    ...BASE_META,
    id,
    trip_id: TRIP_ID,
    name,
    city: name,
    accommodation_type: 'hotel',
    status: 'confirmed',
    address: `${name} Adresse`,
    lat: 45.46,
    lng: 9.19,
    maps_url: null,
    check_in_date: checkIn,
    check_in_time: '15:00',
    check_out_date: checkOut,
    check_out_time: '10:00',
    booking_ref: 'REF-H',
    provider: 'Booking',
    phone: null,
    notes: null,
    sort_order: sortOrder,
    ...overrides,
  };
}

describe('diffLocalDatesDays & deriveAccommodationPairs', () => {
  it('calcule correctement les écarts de jours calendaires', () => {
    expect(diffLocalDatesDays('2026-07-10', '2026-07-10')).toBe(0);
    expect(diffLocalDatesDays('2026-07-10', '2026-07-12')).toBe(2);
    expect(diffLocalDatesDays('2026-07-12', '2026-07-10')).toBe(-2);
  });

  it('retourne une liste vide pour 0 ou 1 hébergement actif', () => {
    expect(deriveAccommodationPairs([], [])).toEqual([]);
    const acc1 = makeAccommodation(ACC_1_ID, 'Milan', '2026-07-10', '2026-07-12');
    const deletedAcc = {
      ...makeAccommodation(ACC_2_ID, 'Supprimé', '2026-07-12', '2026-07-14'),
      deleted_at: '2026-12-27T11:00:00.000Z',
    };
    expect(deriveAccommodationPairs([acc1, deletedAcc], [])).toEqual([]);
  });

  it('génère les paires ordonnées, gère les nuitées non contiguës et surcharge travel_date', () => {
    const acc3 = makeAccommodation(ACC_3_ID, 'Venise', '2026-07-15', '2026-07-18', 0);
    const acc1 = makeAccommodation(ACC_1_ID, 'Milan', '2026-07-10', '2026-07-12', 1);
    const acc2 = makeAccommodation(ACC_2_ID, 'Côme', '2026-07-12', '2026-07-14', 2);

    const leg12: AccommodationLeg = {
      ...BASE_META,
      id: '33333333-3333-4333-8333-333333333331',
      trip_id: TRIP_ID,
      from_accommodation_id: ACC_1_ID,
      to_accommodation_id: ACC_2_ID,
      travel_date: '2026-07-12',
      transport_mode: 'train',
      distance_km: 50.4,
      duration_minutes: 45,
      maps_directions_url: null,
      notes: 'Train régional',
    };

    const deletedLeg: AccommodationLeg = {
      ...leg12,
      id: '33333333-3333-4333-8333-333333333332',
      from_accommodation_id: ACC_2_ID,
      to_accommodation_id: ACC_3_ID,
      deleted_at: '2026-12-27T11:00:00.000Z',
    };

    const pairs = deriveAccommodationPairs([acc3, acc1, acc2], [leg12, deletedLeg]);
    expect(pairs).toHaveLength(2);

    expect(pairs[0]?.from.id).toBe(ACC_1_ID);
    expect(pairs[0]?.to.id).toBe(ACC_2_ID);
    expect(pairs[0]?.status).toBe('filled');
    expect(pairs[0]?.gapNights).toBe(0);
    expect(pairs[0]?.directionsUrl).toContain('travelmode=transit');

    expect(pairs[1]?.from.id).toBe(ACC_2_ID);
    expect(pairs[1]?.to.id).toBe(ACC_3_ID);
    expect(pairs[1]?.status).toBe('missing');
    expect(pairs[1]?.gapNights).toBe(1);
    expect(pairs[1]?.defaultTravelDate).toBe('2026-07-14');
    expect(pairs[1]?.effectiveTravelDate).toBe('2026-07-14');
  });
});

describe('computeTripTotals', () => {
  it('additionne les km, durées et centimes par catégorie en ignorant les éléments supprimés', () => {
    const legs: AccommodationLeg[] = [
      {
        ...BASE_META,
        id: '33333333-3333-4333-8333-333333333331',
        trip_id: TRIP_ID,
        from_accommodation_id: ACC_1_ID,
        to_accommodation_id: ACC_2_ID,
        travel_date: '2026-07-12',
        transport_mode: 'car',
        distance_km: 120.34,
        duration_minutes: 95,
        maps_directions_url: null,
        notes: null,
      },
      {
        ...BASE_META,
        id: '33333333-3333-4333-8333-333333333332',
        trip_id: TRIP_ID,
        from_accommodation_id: ACC_2_ID,
        to_accommodation_id: ACC_3_ID,
        travel_date: '2026-07-14',
        transport_mode: 'car',
        distance_km: 999,
        duration_minutes: 999,
        maps_directions_url: null,
        notes: null,
        deleted_at: '2026-12-27T11:00:00.000Z',
      },
    ];

    const budgetItems: BudgetItem[] = [
      {
        ...BASE_META,
        id: '44444444-4444-4444-8444-444444444441',
        trip_id: TRIP_ID,
        category: 'accommodation',
        label: 'Hôtel Milan',
        planned_eur_cents: 30000,
        actual_eur_cents: 32050,
        expense_date: '2026-07-10',
        linked_entity_type: 'accommodations',
        linked_entity_id: ACC_1_ID,
        notes: null,
      },
      {
        ...BASE_META,
        id: '44444444-4444-4444-8444-444444444442',
        trip_id: TRIP_ID,
        category: 'food',
        label: 'Dîner',
        planned_eur_cents: 8000,
        actual_eur_cents: 6500,
        expense_date: '2026-07-10',
        linked_entity_type: null,
        linked_entity_id: null,
        notes: null,
      },
      {
        ...BASE_META,
        id: '44444444-4444-4444-8444-444444444443',
        trip_id: TRIP_ID,
        category: 'food',
        label: 'Supprimé',
        planned_eur_cents: 5000,
        actual_eur_cents: 5000,
        expense_date: null,
        linked_entity_type: null,
        linked_entity_id: null,
        notes: null,
        deleted_at: '2026-12-27T11:00:00.000Z',
      },
    ];

    const totals = computeTripTotals(legs, budgetItems);
    expect(totals.totalDistanceKm).toBe(120.3);
    expect(totals.totalDurationMinutes).toBe(95);
    expect(totals.plannedEurCents).toBe(38000);
    expect(totals.actualEurCents).toBe(38550);
    expect(totals.deltaEurCents).toBe(550);
    expect(totals.byCategory.accommodation).toEqual({
      plannedEurCents: 30000,
      actualEurCents: 32050,
      deltaEurCents: 2050,
    });
    expect(totals.byCategory.food.deltaEurCents).toBe(-1500);
    expect(totals.byCategory.other.actualEurCents).toBe(0);

    // Exclusion des trajets et budgets liés à des hébergements/réservations annulés
    const acc1Cancelled = makeAccommodation(ACC_1_ID, 'Milan', '2026-07-10', '2026-07-12', 0, {
      status: 'cancelled',
    });
    const acc2Active = makeAccommodation(ACC_2_ID, 'Côme', '2026-07-12', '2026-07-14', 1);
    const filteredTotals = computeTripTotals(legs, budgetItems, {
      accommodations: [acc1Cancelled, acc2Active],
    });
    expect(filteredTotals.totalDistanceKm).toBe(0);
    expect(filteredTotals.totalDurationMinutes).toBe(0);
    expect(filteredTotals.actualEurCents).toBe(6500);
    expect(filteredTotals.byCategory.accommodation.actualEurCents).toBe(0);
  });
});

describe('groupRoadbookByDay', () => {
  it('regroupe et trie chronologiquement en heure locale murale et isole les idées non planifiées', () => {
    const trip: Trip = {
      ...BASE_META,
      id: TRIP_ID,
      title: 'Lombardie',
      start_date: '2026-07-10',
      end_date: '2026-07-12',
      notes: null,
      day_cities: {},
    };

    const acc1 = makeAccommodation(ACC_1_ID, 'Milan', '2026-07-10', '2026-07-11');
    const acc2 = makeAccommodation(ACC_2_ID, 'Côme', '2026-07-11', '2026-07-12');

    const booking: Booking = {
      ...BASE_META,
      id: '55555555-5555-4555-8555-555555555551',
      trip_id: TRIP_ID,
      type: 'flight',
      status: 'confirmed',
      title: 'Vol Paris -> Milan',
      provider: 'Air France',
      booking_ref: 'AF1234',
      start_local_datetime: '2026-07-10T08:15',
      start_timezone: 'Europe/Paris',
      end_local_datetime: '2026-07-10T09:45',
      end_timezone: 'Europe/Rome',
      departure_location: 'CDG',
      arrival_location: 'MXP',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      notes: null,
    };

    const placeTimed: PlaceActivity = {
      ...BASE_META,
      id: '66666666-6666-4666-8666-666666666661',
      trip_id: TRIP_ID,
      day_date: '2026-07-10',
      start_local_time: '18:00',
      title: 'Duomo',
      category: 'sight',
      description: 'Cathédrale',
      address: null,
      lat: 45.4642,
      lng: 9.19,
      maps_url: null,
      status: 'planned',
      booking_ref: null,
      provider: null,
      sort_order: 0,
      notes: null,
    };

    const placeUntimed: PlaceActivity = {
      ...placeTimed,
      id: '66666666-6666-4666-8666-666666666662',
      start_local_time: null,
      title: 'Note libre sans heure',
      category: 'note',
    };

    const idea: PlaceActivity = {
      ...placeTimed,
      id: '66666666-6666-4666-8666-666666666663',
      day_date: null,
      start_local_time: null,
      title: 'Idée restaurant',
      status: 'idea',
    };

    const deletedBooking: Booking = {
      ...booking,
      id: '55555555-5555-4555-8555-555555555552',
      deleted_at: '2026-12-27T11:00:00.000Z',
    };

    const deletedPlace: PlaceActivity = {
      ...placeTimed,
      id: '66666666-6666-4666-8666-666666666664',
      deleted_at: '2026-12-27T11:00:00.000Z',
    };

    const grouped = groupRoadbookByDay(
      trip,
      [acc1, acc2],
      [],
      [booking, deletedBooking],
      [placeTimed, placeUntimed, idea, deletedPlace],
    );

    expect(grouped.days.map((d) => d.date)).toEqual(['2026-07-10', '2026-07-11', '2026-07-12']);
    expect(grouped.days[0]?.entries.map((e) => e.kind)).toEqual([
      'booking',
      'accommodation_checkin',
      'place',
      'place',
    ]);
    expect(grouped.days[1]?.entries.map((e) => e.kind)).toEqual([
      'accommodation_checkout',
      'accommodation_leg',
      'accommodation_checkin',
    ]);
    expect(grouped.unscheduledIdeas).toHaveLength(1);
    expect(grouped.unscheduledIdeas[0]?.id).toBe(idea.id);
    expect(grouped.days[0]?.city).toBe('Milan');
    expect(grouped.days[0]?.citySource).toBe('accommodation');
    expect(grouped.days[1]?.city).toBe('Côme');
  });

  it('gère les hébergements et locations multi-jours, les villes manuelles par défaut et exclut les réservations annulées', () => {
    const trip: Trip = {
      ...BASE_META,
      id: TRIP_ID,
      title: 'Roadtrip multi-jours',
      start_date: '2026-07-10',
      end_date: '2026-07-13',
      notes: null,
      day_cities: {
        '2026-07-10': 'Ville manuelle ignorée',
        '2026-07-13': 'Aéroport Malpensa',
      },
    };

    const accMulti = makeAccommodation(ACC_1_ID, 'Airbnb Côme', '2026-07-10', '2026-07-13', 0, {
      city: 'Côme',
      accommodation_type: 'airbnb',
    });
    const accCancelled = makeAccommodation(ACC_2_ID, 'Hôtel Annulé', '2026-07-11', '2026-07-12', 1, {
      city: 'Bergame',
      status: 'cancelled',
    });

    const carRental: Booking = {
      ...BASE_META,
      id: '55555555-5555-4555-8555-555555555560',
      trip_id: TRIP_ID,
      type: 'car_rental',
      status: 'confirmed',
      title: 'Location Fiat 500',
      provider: 'Sixt',
      booking_ref: 'SIXT-99',
      start_local_datetime: '2026-07-10T10:00',
      start_timezone: null,
      end_local_datetime: '2026-07-12T18:00',
      end_timezone: null,
      departure_location: 'Malpensa',
      arrival_location: 'Malpensa',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      notes: null,
    };

    const cancelledBooking: Booking = {
      ...carRental,
      id: '55555555-5555-4555-8555-555555555561',
      title: 'Train annulé',
      status: 'cancelled',
    };

    const grouped = groupRoadbookByDay(
      trip,
      [accMulti, accCancelled],
      [],
      [carRental, cancelledBooking],
      [],
    );

    expect(grouped.days.map((d) => d.city)).toEqual(['Côme', 'Côme', 'Côme', 'Aéroport Malpensa']);
    expect(grouped.days[0]?.citySource).toBe('accommodation');
    expect(grouped.days[3]?.citySource).toBe('manual');

    expect(grouped.days[0]?.entries.map((e) => e.kind)).toEqual([
      'booking_start',
      'accommodation_checkin',
    ]);
    expect(grouped.days[1]?.entries.map((e) => e.kind)).toEqual([
      'accommodation_stay',
      'booking_ongoing',
    ]);
    expect(grouped.days[2]?.entries.map((e) => e.kind)).toEqual([
      'accommodation_stay',
      'booking_end',
    ]);
    expect(grouped.days[3]?.entries.map((e) => e.kind)).toEqual(['accommodation_checkout']);
  });

  it('borne les plages de dates extrêmes, ignore un check_out < check_in et trie les places par sort_order', () => {
    const trip: Trip = {
      ...BASE_META,
      id: TRIP_ID,
      title: 'Test bornes',
      start_date: '2026-07-10',
      end_date: '2035-07-10',
      notes: null,
      day_cities: {},
    };
    const invertedAcc = makeAccommodation(ACC_1_ID, 'Inversé', '2026-07-12', '2026-07-10', 0, {
      city: null,
    });
    const p1: PlaceActivity = {
      ...BASE_META,
      id: '66666666-6666-4666-8666-666666666671',
      trip_id: TRIP_ID,
      day_date: '2026-07-10',
      start_local_time: null,
      title: 'Second',
      category: 'sight',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'planned',
      booking_ref: null,
      provider: null,
      sort_order: 2,
      notes: null,
    };
    const p2: PlaceActivity = {
      ...p1,
      id: '66666666-6666-4666-8666-666666666672',
      title: 'Premier',
      sort_order: 1,
    };

    const grouped = groupRoadbookByDay(trip, [invertedAcc], [], [], [p1, p2]);
    expect(grouped.days.length).toBeLessThanOrEqual(367);
    const day0Places = grouped.days[0]?.entries.filter((e) => e.kind === 'place');
    expect(day0Places?.map((e) => e.place.title)).toEqual(['Premier', 'Second']);
    expect(grouped.days[0]?.city).toBeNull();
    // Pas de checkout émis le 2026-07-10 car check_out < check_in
    expect(grouped.days[0]?.entries.some((e) => e.kind === 'accommodation_checkout')).toBe(false);
  });

  it('gère les spectacles/visites confirmés ou annulés avec booking_ref, provider et budget lié', () => {
    const trip: Trip = {
      ...BASE_META,
      id: TRIP_ID,
      title: 'Spectacles Milan',
      start_date: '2026-07-10',
      end_date: '2026-07-11',
      notes: null,
      day_cities: {},
    };

    const showConfirmed: PlaceActivity = {
      ...BASE_META,
      id: '66666666-6666-4666-8666-666666666681',
      trip_id: TRIP_ID,
      day_date: '2026-07-10',
      start_local_time: '20:00',
      title: 'Opéra Teatro alla Scala',
      category: 'show',
      description: 'Loge 12',
      address: 'Via Filodrammatici 2, Milano',
      lat: 45.4676,
      lng: 9.1896,
      maps_url: null,
      status: 'confirmed',
      booking_ref: 'SCALA-8821',
      provider: 'Teatro alla Scala',
      sort_order: 0,
      notes: null,
    };

    const showCancelled: PlaceActivity = {
      ...showConfirmed,
      id: '66666666-6666-4666-8666-666666666682',
      title: 'Concert annulé',
      status: 'cancelled',
      booking_ref: 'ANN-99',
    };

    const budgetShowConfirmed: BudgetItem = {
      ...BASE_META,
      id: '44444444-4444-4444-8444-444444444481',
      trip_id: TRIP_ID,
      category: 'activity',
      label: 'Opéra Teatro alla Scala',
      planned_eur_cents: 18000,
      actual_eur_cents: 18000,
      expense_date: '2026-07-10',
      linked_entity_type: 'places_activities',
      linked_entity_id: showConfirmed.id,
      notes: null,
    };

    const budgetShowCancelled: BudgetItem = {
      ...budgetShowConfirmed,
      id: '44444444-4444-4444-8444-444444444482',
      label: 'Concert annulé',
      planned_eur_cents: 9500,
      actual_eur_cents: 9500,
      linked_entity_id: showCancelled.id,
    };

    const grouped = groupRoadbookByDay(
      trip,
      [],
      [],
      [],
      [showConfirmed, showCancelled],
    );
    expect(grouped.days[0]?.entries).toHaveLength(1);
    const first = grouped.days[0]?.entries[0];
    expect(first?.kind).toBe('place');
    if (first?.kind === 'place') {
      expect(first.place.category).toBe('show');
      expect(first.place.booking_ref).toBe('SCALA-8821');
      expect(first.place.provider).toBe('Teatro alla Scala');
      expect(first.place.status).toBe('confirmed');
    }

    const totals = computeTripTotals([], [budgetShowConfirmed, budgetShowCancelled], {
      places: [showConfirmed, showCancelled],
    });
    expect(totals.actualEurCents).toBe(18000);
    expect(totals.plannedEurCents).toBe(18000);
  });
});
