import type {
  Accommodation,
  Booking,
  BookingType,
  BudgetCategory,
  BudgetItem,
  LinkableEntityType,
  PlaceActivity,
  PlaceCategory,
} from '@carnet-de-route/shared';
import type { DataRepository } from '../data/repository.js';
import { ACC_TYPE_SHORT_LABELS, BOOKING_LABELS, PLACE_CATEGORY_LABELS } from './format.js';

export type CostEntityTarget =
  | { entityType: 'accommodations'; item: Accommodation }
  | { entityType: 'bookings'; item: Booking }
  | { entityType: 'places_activities'; item: PlaceActivity };

export interface CostTargetDescription {
  entityId: string;
  title: string;
  typeLabel: string;
  expenseDate: string | null;
  isCancelled: boolean;
  defaultCategory: BudgetCategory;
}

export function defaultBudgetCategoryForBooking(type: BookingType): BudgetCategory {
  if (type === 'flight' || type === 'train') return 'transport';
  if (type === 'car_rental' || type === 'other_rental') return 'rental';
  return 'activity';
}

export function defaultBudgetCategoryForPlace(category: PlaceCategory): BudgetCategory {
  return category === 'restaurant' ? 'food' : 'activity';
}

export function describeCostTarget(target: CostEntityTarget): CostTargetDescription {
  if (target.entityType === 'accommodations') {
    const acc = target.item;
    return {
      entityId: acc.id,
      title: acc.name,
      typeLabel: ACC_TYPE_SHORT_LABELS[acc.accommodation_type ?? 'hotel'],
      expenseDate: acc.check_in_date,
      isCancelled: acc.status === 'cancelled',
      defaultCategory: 'accommodation',
    };
  }
  if (target.entityType === 'bookings') {
    const bk = target.item;
    return {
      entityId: bk.id,
      title: bk.title,
      typeLabel: BOOKING_LABELS[bk.type],
      expenseDate: bk.start_local_datetime.slice(0, 10),
      isCancelled: bk.status === 'cancelled',
      defaultCategory: defaultBudgetCategoryForBooking(bk.type),
    };
  }
  const pl = target.item;
  return {
    entityId: pl.id,
    title: pl.title,
    typeLabel: PLACE_CATEGORY_LABELS[pl.category],
    expenseDate: pl.day_date,
    isCancelled: pl.status === 'cancelled',
    defaultCategory: defaultBudgetCategoryForPlace(pl.category),
  };
}

export type ParsedEurInput =
  | { valid: true; cents: number }
  | { valid: false; error: string };

export function parseOptionalEurInput(raw: string): ParsedEurInput {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) {
    return { valid: true, cents: 0 };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return {
      valid: false,
      error: 'Le montant doit être un nombre positif ou nul (en €).',
    };
  }
  if (num > 1_000_000) {
    return {
      valid: false,
      error: 'Le montant saisi dépasse le plafond autorisé.',
    };
  }
  return { valid: true, cents: Math.round(num * 100) || 0 };
}

export interface SaveLinkedBudgetCostParams {
  tripId: string;
  entityType: Extract<LinkableEntityType, 'accommodations' | 'bookings' | 'places_activities'>;
  entityId: string;
  existingBudgetIds: string[];
  category: BudgetCategory;
  label: string;
  plannedEurCents: number;
  actualEurCents: number;
  expenseDate: string | null;
  notes: string | null;
}

export async function saveLinkedBudgetCost(
  repository: DataRepository,
  params: SaveLinkedBudgetCostParams,
): Promise<BudgetItem | null> {
  const {
    tripId,
    entityType,
    entityId,
    existingBudgetIds,
    category,
    label,
    plannedEurCents,
    actualEurCents,
    expenseDate,
    notes,
  } = params;

  if (plannedEurCents === 0 && actualEurCents === 0) {
    for (const id of existingBudgetIds) {
      await repository.deleteBudgetItem(id);
    }
    return null;
  }

  const saved = await repository.saveBudgetItem({
    id: existingBudgetIds[0],
    trip_id: tripId,
    category,
    label,
    planned_eur_cents: plannedEurCents > 0 ? plannedEurCents : actualEurCents,
    actual_eur_cents: actualEurCents,
    expense_date: expenseDate,
    linked_entity_type: entityType,
    linked_entity_id: entityId,
    notes,
  });

  for (const duplicateId of existingBudgetIds.slice(1)) {
    await repository.deleteBudgetItem(duplicateId);
  }

  return saved;
}
