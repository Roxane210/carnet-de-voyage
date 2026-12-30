import type {
  AccommodationType,
  BookingType,
  BudgetCategory,
  PlaceCategory,
  PlaceStatus,
  ReservationStatus,
} from '@carnet-de-route/shared';

const EUR_FORMATTER = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
});

export function formatEur(cents: number): string {
  return EUR_FORMATTER.format(cents / 100);
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

export function parseEurToCents(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
}

export function centsToInputValue(cents: number | undefined): string {
  if (!cents || cents <= 0) return '';
  return (cents / 100).toFixed(2).replace(/\.00$/, '');
}

export const ACC_TYPE_LABELS: Record<AccommodationType, string> = {
  hotel: 'Hôtel',
  airbnb: 'Airbnb / Appartement',
  family: 'Famille / Amis',
  camping: 'Camping / Van',
  other: 'Autre hébergement',
};

export const ACC_TYPE_SHORT_LABELS: Record<AccommodationType, string> = {
  hotel: 'Hôtel',
  airbnb: 'Airbnb',
  family: 'Famille',
  camping: 'Camping',
  other: 'Hébergement',
};

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  confirmed: 'Confirmé',
  planned: 'À confirmer / Proposé',
  cancelled: 'Annulé',
};

export const BOOKING_LABELS: Record<BookingType, string> = {
  flight: 'Vol',
  train: 'Train',
  car_rental: 'Location de voiture',
  other_rental: 'Autre location',
  ticket: 'Billet / Entrée',
};

export const PLACE_CATEGORY_LABELS: Record<PlaceCategory, string> = {
  show: 'Spectacle / Concert',
  sight: 'Monument / Visite',
  restaurant: 'Restaurant / Café',
  activity: 'Activité',
  note: 'Note libre',
  other: 'Autre',
};

export const PLACE_STATUS_LABELS: Record<PlaceStatus, string> = {
  planned: 'Planifié',
  confirmed: 'Confirmé / Réservé',
  idea: 'Idée POI',
  done: 'Fait',
  cancelled: 'Annulé',
};

export const BUDGET_CATEGORY_LABELS: Record<BudgetCategory, string> = {
  accommodation: 'Hébergement',
  transport: 'Transports (vols/trains)',
  rental: 'Locations',
  food: 'Repas & courses',
  activity: 'Activités & visites',
  other: 'Divers',
};
