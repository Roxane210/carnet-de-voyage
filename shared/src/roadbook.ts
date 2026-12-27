import { buildGoogleMapsDirectionsUrl } from './maps-links.js';
import {
  BUDGET_CATEGORIES,
  type Accommodation,
  type AccommodationLeg,
  type Booking,
  type BudgetCategory,
  type BudgetItem,
  type PlaceActivity,
  type Trip,
} from './models.js';

export interface AccommodationPair {
  from: Accommodation;
  to: Accommodation;
  leg: AccommodationLeg | null;
  defaultTravelDate: string;
  effectiveTravelDate: string;
  gapNights: number;
  directionsUrl: string;
  status: 'filled' | 'missing';
}

export interface CategoryBudgetTotal {
  plannedEurCents: number;
  actualEurCents: number;
  deltaEurCents: number;
}

export interface TripTotals {
  totalDistanceKm: number;
  totalDurationMinutes: number;
  plannedEurCents: number;
  actualEurCents: number;
  deltaEurCents: number;
  byCategory: Record<BudgetCategory, CategoryBudgetTotal>;
}

export type RoadbookDayEntry =
  | {
      kind: 'accommodation_checkout';
      time: string | null;
      accommodation: Accommodation;
    }
  | {
      kind: 'accommodation_leg';
      time: string | null;
      pair: AccommodationPair;
    }
  | {
      kind: 'booking';
      time: string | null;
      booking: Booking;
    }
  | {
      kind: 'place';
      time: string | null;
      place: PlaceActivity;
    }
  | {
      kind: 'accommodation_checkin';
      time: string | null;
      accommodation: Accommodation;
    };

export interface RoadbookDay {
  date: string;
  entries: RoadbookDayEntry[];
}

export interface RoadbookGrouped {
  days: RoadbookDay[];
  unscheduledIdeas: PlaceActivity[];
}

const MS_PER_DAY = 86_400_000;

function parseLocalDateUtcMs(localDate: string): number {
  const parts = localDate.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  return Date.UTC(year, month - 1, day);
}

function formatUtcMsToLocalDate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function diffLocalDatesDays(fromDate: string, toDate: string): number {
  return Math.round((parseLocalDateUtcMs(toDate) - parseLocalDateUtcMs(fromDate)) / MS_PER_DAY);
}

export function deriveAccommodationPairs(
  accommodations: readonly Accommodation[],
  existingLegs: readonly AccommodationLeg[],
): AccommodationPair[] {
  const activeAccommodations = accommodations
    .filter((acc) => acc.deleted_at === null)
    .slice()
    .sort(
      (a, b) =>
        a.check_in_date.localeCompare(b.check_in_date) ||
        a.sort_order - b.sort_order ||
        a.id.localeCompare(b.id),
    );

  if (activeAccommodations.length < 2) {
    return [];
  }

  const activeLegs = existingLegs.filter((leg) => leg.deleted_at === null);
  const pairs: AccommodationPair[] = [];

  for (let i = 0; i < activeAccommodations.length - 1; i += 1) {
    const from = activeAccommodations[i]!;
    const to = activeAccommodations[i + 1]!;
    const leg =
      activeLegs.find(
        (candidate) =>
          candidate.from_accommodation_id === from.id && candidate.to_accommodation_id === to.id,
      ) ?? null;

    const defaultTravelDate = from.check_out_date;
    const effectiveTravelDate = leg ? leg.travel_date : defaultTravelDate;
    const gapNights = diffLocalDatesDays(from.check_out_date, to.check_in_date);
    const directionsUrl =
      leg?.maps_directions_url?.trim() ||
      buildGoogleMapsDirectionsUrl(from, to, leg?.transport_mode ?? 'car');
    const status =
      leg !== null && leg.distance_km !== null && leg.duration_minutes !== null
        ? 'filled'
        : 'missing';

    pairs.push({
      from,
      to,
      leg,
      defaultTravelDate,
      effectiveTravelDate,
      gapNights,
      directionsUrl,
      status,
    });
  }

  return pairs;
}

export function computeTripTotals(
  legs: readonly AccommodationLeg[],
  budgetItems: readonly BudgetItem[],
): TripTotals {
  let rawDistanceKm = 0;
  let totalDurationMinutes = 0;

  for (const leg of legs) {
    if (leg.deleted_at !== null) {
      continue;
    }
    rawDistanceKm += leg.distance_km ?? 0;
    totalDurationMinutes += leg.duration_minutes ?? 0;
  }

  const byCategory = {} as Record<BudgetCategory, CategoryBudgetTotal>;
  for (const category of BUDGET_CATEGORIES) {
    byCategory[category] = {
      plannedEurCents: 0,
      actualEurCents: 0,
      deltaEurCents: 0,
    };
  }

  let plannedEurCents = 0;
  let actualEurCents = 0;

  for (const item of budgetItems) {
    if (item.deleted_at !== null) {
      continue;
    }
    plannedEurCents += item.planned_eur_cents;
    actualEurCents += item.actual_eur_cents;

    const catTotal = byCategory[item.category];
    catTotal.plannedEurCents += item.planned_eur_cents;
    catTotal.actualEurCents += item.actual_eur_cents;
    catTotal.deltaEurCents = catTotal.actualEurCents - catTotal.plannedEurCents;
  }

  return {
    totalDistanceKm: Math.round(rawDistanceKm * 10) / 10,
    totalDurationMinutes,
    plannedEurCents,
    actualEurCents,
    deltaEurCents: actualEurCents - plannedEurCents,
    byCategory,
  };
}

const KIND_PRIORITY: Record<RoadbookDayEntry['kind'], number> = {
  accommodation_checkout: 0,
  accommodation_leg: 1,
  booking: 2,
  place: 3,
  accommodation_checkin: 4,
};

function compareEntries(a: RoadbookDayEntry, b: RoadbookDayEntry): number {
  const timeA = a.time ?? '';
  const timeB = b.time ?? '';
  if (timeA !== timeB) {
    if (!timeA) return 1;
    if (!timeB) return -1;
    return timeA.localeCompare(timeB);
  }
  return KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
}

export function groupRoadbookByDay(
  trip: Trip,
  accommodations: readonly Accommodation[],
  legs: readonly AccommodationLeg[],
  bookings: readonly Booking[],
  places: readonly PlaceActivity[],
): RoadbookGrouped {
  const entriesByDate = new Map<string, RoadbookDayEntry[]>();

  const ensureDate = (date: string): RoadbookDayEntry[] => {
    let list = entriesByDate.get(date);
    if (!list) {
      list = [];
      entriesByDate.set(date, list);
    }
    return list;
  };

  // Remplir l'intervalle principal du voyage
  const startMs = parseLocalDateUtcMs(trip.start_date);
  const endMs = parseLocalDateUtcMs(trip.end_date);
  if (startMs <= endMs) {
    for (let cur = startMs; cur <= endMs; cur += MS_PER_DAY) {
      ensureDate(formatUtcMsToLocalDate(cur));
    }
  }

  const activeAccommodations = accommodations.filter((acc) => acc.deleted_at === null);
  for (const acc of activeAccommodations) {
    ensureDate(acc.check_in_date).push({
      kind: 'accommodation_checkin',
      time: acc.check_in_time,
      accommodation: acc,
    });
    ensureDate(acc.check_out_date).push({
      kind: 'accommodation_checkout',
      time: acc.check_out_time,
      accommodation: acc,
    });
  }

  const pairs = deriveAccommodationPairs(activeAccommodations, legs);
  for (const pair of pairs) {
    ensureDate(pair.effectiveTravelDate).push({
      kind: 'accommodation_leg',
      time: pair.from.check_out_time,
      pair,
    });
  }

  for (const booking of bookings) {
    if (booking.deleted_at !== null) {
      continue;
    }
    const bookingDate = booking.start_local_datetime.slice(0, 10);
    const bookingTime = booking.start_local_datetime.slice(11, 16);
    ensureDate(bookingDate).push({
      kind: 'booking',
      time: bookingTime,
      booking,
    });
  }

  const unscheduledIdeas: PlaceActivity[] = [];
  for (const place of places) {
    if (place.deleted_at !== null) {
      continue;
    }
    if (place.day_date === null) {
      unscheduledIdeas.push(place);
      continue;
    }
    ensureDate(place.day_date).push({
      kind: 'place',
      time: place.start_local_time,
      place,
    });
  }

  const sortedDates = Array.from(entriesByDate.keys()).sort((a, b) => a.localeCompare(b));
  const days: RoadbookDay[] = sortedDates.map((date) => ({
    date,
    entries: entriesByDate.get(date)!.slice().sort(compareEntries),
  }));

  return { days, unscheduledIdeas };
}
