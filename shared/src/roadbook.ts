import { buildGoogleMapsDirectionsUrl, sanitizeHttpUrl } from './maps-links.js';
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
      kind: 'accommodation_stay';
      time: null;
      accommodation: Accommodation;
      nightIndex: number;
      nightsCount: number;
    }
  | {
      kind: 'booking_ongoing';
      time: null;
      booking: Booking;
      dayIndex: number;
      totalDays: number;
    }
  | {
      kind: 'accommodation_checkout';
      time: string | null;
      accommodation: Accommodation;
      nightsCount: number;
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
      kind: 'booking_start';
      time: string | null;
      booking: Booking;
      totalDays: number;
    }
  | {
      kind: 'booking_end';
      time: string | null;
      booking: Booking;
      totalDays: number;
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
      nightsCount: number;
    };

export type DayCitySource = 'accommodation' | 'manual' | null;

export interface RoadbookDay {
  date: string;
  city: string | null;
  citySource: DayCitySource;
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

export function addLocalDateDays(localDate: string, deltaDays: number): string {
  return formatUtcMsToLocalDate(parseLocalDateUtcMs(localDate) + deltaDays * MS_PER_DAY);
}

export function deriveAccommodationPairs(
  accommodations: readonly Accommodation[],
  existingLegs: readonly AccommodationLeg[],
): AccommodationPair[] {
  const activeAccommodations = accommodations
    .filter((acc) => acc.deleted_at === null && acc.status !== 'cancelled')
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
      sanitizeHttpUrl(leg?.maps_directions_url) ??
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

export interface ComputeTripTotalsOptions {
  accommodations?: readonly Accommodation[];
  bookings?: readonly Booking[];
  places?: readonly PlaceActivity[];
}

export function computeTripTotals(
  legs: readonly AccommodationLeg[],
  budgetItems: readonly BudgetItem[],
  options?: ComputeTripTotalsOptions,
): TripTotals {
  let activeAccommodationIds: Set<string> | null = null;
  const cancelledEntityIds = new Set<string>();

  if (options?.accommodations) {
    activeAccommodationIds = new Set<string>();
    for (const acc of options.accommodations) {
      if (acc.deleted_at === null && acc.status !== 'cancelled') {
        activeAccommodationIds.add(acc.id);
      } else {
        cancelledEntityIds.add(acc.id);
      }
    }
  }
  if (options?.bookings) {
    for (const bk of options.bookings) {
      if (bk.deleted_at !== null || bk.status === 'cancelled') {
        cancelledEntityIds.add(bk.id);
      }
    }
  }
  if (options?.places) {
    for (const pl of options.places) {
      if (pl.deleted_at !== null || pl.status === 'cancelled') {
        cancelledEntityIds.add(pl.id);
      }
    }
  }

  let rawDistanceKm = 0;
  let totalDurationMinutes = 0;

  for (const leg of legs) {
    if (leg.deleted_at !== null) {
      continue;
    }
    if (
      activeAccommodationIds &&
      (!activeAccommodationIds.has(leg.from_accommodation_id) ||
        !activeAccommodationIds.has(leg.to_accommodation_id))
    ) {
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
    if (item.linked_entity_id && cancelledEntityIds.has(item.linked_entity_id)) {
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

const PINNED_TOP_KINDS = new Set<RoadbookDayEntry['kind']>([
  'accommodation_stay',
  'booking_ongoing',
]);

const KIND_PRIORITY: Record<RoadbookDayEntry['kind'], number> = {
  accommodation_stay: 0,
  booking_ongoing: 1,
  accommodation_checkout: 2,
  accommodation_leg: 3,
  booking_start: 4,
  booking: 5,
  booking_end: 6,
  place: 7,
  accommodation_checkin: 8,
};

function compareEntries(a: RoadbookDayEntry, b: RoadbookDayEntry): number {
  const aTop = PINNED_TOP_KINDS.has(a.kind);
  const bTop = PINNED_TOP_KINDS.has(b.kind);
  if (aTop !== bTop) {
    return aTop ? -1 : 1;
  }
  if (aTop && bTop) {
    return KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
  }

  const timeA = a.time ?? '';
  const timeB = b.time ?? '';
  if (timeA !== timeB) {
    if (!timeA) return 1;
    if (!timeB) return -1;
    return timeA.localeCompare(timeB);
  }
  if (a.kind === 'place' && b.kind === 'place') {
    const orderDiff = (a.place.sort_order ?? 0) - (b.place.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
  }
  return KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
}

function resolveDayCity(
  date: string,
  trip: Trip,
  activeAccommodations: readonly Accommodation[],
): { city: string | null; citySource: DayCitySource } {
  const stayingAcc = activeAccommodations.find(
    (acc) =>
      acc.city?.trim() &&
      ((acc.check_in_date <= date && date < acc.check_out_date) ||
        (acc.check_in_date === date && acc.check_out_date === date)),
  );
  if (stayingAcc?.city?.trim()) {
    return { city: stayingAcc.city.trim(), citySource: 'accommodation' };
  }

  const manualCity = trip.day_cities?.[date]?.trim();
  if (manualCity) {
    return { city: manualCity, citySource: 'manual' };
  }

  const checkoutAcc = activeAccommodations.find(
    (acc) => acc.city?.trim() && acc.check_out_date === date,
  );
  if (checkoutAcc?.city?.trim()) {
    return { city: checkoutAcc.city.trim(), citySource: 'accommodation' };
  }

  return { city: null, citySource: null };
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

  // Remplir l'intervalle principal du voyage (borné à 366 jours pour éviter tout gel sur faute de frappe)
  const MAX_SPAN_DAYS = 366;
  const startMs = parseLocalDateUtcMs(trip.start_date);
  const endMs = parseLocalDateUtcMs(trip.end_date);
  if (startMs <= endMs) {
    const clampedEndMs = Math.min(endMs, startMs + MAX_SPAN_DAYS * MS_PER_DAY);
    for (let cur = startMs; cur <= clampedEndMs; cur += MS_PER_DAY) {
      ensureDate(formatUtcMsToLocalDate(cur));
    }
  }

  const activeAccommodations = accommodations.filter(
    (acc) => acc.deleted_at === null && acc.status !== 'cancelled',
  );
  for (const acc of activeAccommodations) {
    const rawNights = diffLocalDatesDays(acc.check_in_date, acc.check_out_date);
    const nightsCount = Math.min(MAX_SPAN_DAYS, Math.max(0, rawNights));
    ensureDate(acc.check_in_date).push({
      kind: 'accommodation_checkin',
      time: acc.check_in_time,
      accommodation: acc,
      nightsCount,
    });

    if (nightsCount > 1) {
      for (let night = 1; night < nightsCount; night += 1) {
        const stayDate = addLocalDateDays(acc.check_in_date, night);
        ensureDate(stayDate).push({
          kind: 'accommodation_stay',
          time: null,
          accommodation: acc,
          nightIndex: night + 1,
          nightsCount,
        });
      }
    }

    if (acc.check_out_date > acc.check_in_date) {
      ensureDate(acc.check_out_date).push({
        kind: 'accommodation_checkout',
        time: acc.check_out_time,
        accommodation: acc,
        nightsCount,
      });
    }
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
    if (booking.deleted_at !== null || booking.status === 'cancelled') {
      continue;
    }
    const startDate = booking.start_local_datetime.slice(0, 10);
    const startTime = booking.start_local_datetime.slice(11, 16);
    const endDate = booking.end_local_datetime ? booking.end_local_datetime.slice(0, 10) : null;
    const endTime = booking.end_local_datetime ? booking.end_local_datetime.slice(11, 16) : null;

    if (endDate && endDate > startDate) {
      const spanDays = Math.min(MAX_SPAN_DAYS, diffLocalDatesDays(startDate, endDate));
      const totalDays = spanDays + 1;
      ensureDate(startDate).push({
        kind: 'booking_start',
        time: startTime,
        booking,
        totalDays,
      });
      for (let offset = 1; offset < spanDays; offset += 1) {
        const midDate = addLocalDateDays(startDate, offset);
        ensureDate(midDate).push({
          kind: 'booking_ongoing',
          time: null,
          booking,
          dayIndex: offset + 1,
          totalDays,
        });
      }
      ensureDate(endDate).push({
        kind: 'booking_end',
        time: endTime,
        booking,
        totalDays,
      });
    } else {
      ensureDate(startDate).push({
        kind: 'booking',
        time: startTime,
        booking,
      });
    }
  }

  const unscheduledIdeas: PlaceActivity[] = [];
  for (const place of places) {
    if (place.deleted_at !== null || place.status === 'cancelled') {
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

  unscheduledIdeas.sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.title.localeCompare(b.title),
  );

  const sortedDates = Array.from(entriesByDate.keys()).sort((a, b) => a.localeCompare(b));
  const days: RoadbookDay[] = sortedDates.map((date) => {
    const { city, citySource } = resolveDayCity(date, trip, activeAccommodations);
    return {
      date,
      city,
      citySource,
      entries: entriesByDate.get(date)!.slice().sort(compareEntries),
    };
  });

  return { days, unscheduledIdeas };
}
