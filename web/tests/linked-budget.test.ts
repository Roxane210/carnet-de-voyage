import { describe, expect, it } from 'vitest';
import { MockRepository } from '../src/data/mock-repository.js';
import { MOCK_TRIP_ITALY_ID } from '../src/data/mock-seed.js';
import {
  defaultBudgetCategoryForBooking,
  defaultBudgetCategoryForPlace,
  describeCostTarget,
  parseOptionalEurInput,
  saveLinkedBudgetCost,
} from '../src/utils/linked-budget.js';

describe('linked-budget utils', () => {
  it('parseOptionalEurInput gère chaîne vide, virgules, espaces, -0, négatifs, texte invalide et plafond', () => {
    expect(parseOptionalEurInput('')).toEqual({ valid: true, cents: 0 });
    expect(parseOptionalEurInput('   ')).toEqual({ valid: true, cents: 0 });
    expect(parseOptionalEurInput('120,50')).toEqual({ valid: true, cents: 12050 });
    expect(parseOptionalEurInput('1 200.45')).toEqual({ valid: true, cents: 120045 });
    expect(Object.is(parseOptionalEurInput('-0'), { valid: true, cents: 0 })).toBe(false);
    const minusZero = parseOptionalEurInput('-0');
    expect(minusZero.valid && Object.is(minusZero.cents, 0)).toBe(true);

    expect(parseOptionalEurInput('-5').valid).toBe(false);
    expect(parseOptionalEurInput('abc').valid).toBe(false);
    expect(parseOptionalEurInput('1000001').valid).toBe(false);
  });

  it('mappe les catégories par défaut et décrit chaque cible (hébergement, transport, spectacle)', async () => {
    expect(defaultBudgetCategoryForBooking('flight')).toBe('transport');
    expect(defaultBudgetCategoryForBooking('train')).toBe('transport');
    expect(defaultBudgetCategoryForBooking('car_rental')).toBe('rental');
    expect(defaultBudgetCategoryForBooking('other_rental')).toBe('rental');
    expect(defaultBudgetCategoryForBooking('ticket')).toBe('activity');

    expect(defaultBudgetCategoryForPlace('restaurant')).toBe('food');
    expect(defaultBudgetCategoryForPlace('show')).toBe('activity');

    const repo = new MockRepository();
    const bundle = (await repo.getTripBundle(MOCK_TRIP_ITALY_ID))!;
    const acc = bundle.accommodations[0]!;
    const bk = bundle.bookings[0]!;
    const cancelledPlace = await repo.savePlaceActivity({
      trip_id: MOCK_TRIP_ITALY_ID,
      day_date: '2026-07-12',
      start_local_time: '21:00',
      title: 'Concert Annulé',
      category: 'show',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'cancelled',
      booking_ref: null,
      provider: null,
      notes: null,
    });

    const accDesc = describeCostTarget({ entityType: 'accommodations', item: acc });
    expect(accDesc.defaultCategory).toBe('accommodation');
    expect(accDesc.expenseDate).toBe(acc.check_in_date);
    expect(accDesc.isCancelled).toBe(false);

    const bkDesc = describeCostTarget({ entityType: 'bookings', item: bk });
    expect(bkDesc.defaultCategory).toBe('transport');
    expect(bkDesc.expenseDate).toBe(bk.start_local_datetime.slice(0, 10));

    const plDesc = describeCostTarget({ entityType: 'places_activities', item: cancelledPlace });
    expect(plDesc.defaultCategory).toBe('activity');
    expect(plDesc.isCancelled).toBe(true);
    expect(plDesc.expenseDate).toBe('2026-07-12');
  });

  it('saveLinkedBudgetCost gère coût prévu seul, déduplication des doublons et suppression à zéro', async () => {
    const repo = new MockRepository();
    const place = await repo.savePlaceActivity({
      trip_id: MOCK_TRIP_ITALY_ID,
      day_date: '2026-07-13',
      start_local_time: '19:00',
      title: 'Visite guidée',
      category: 'sight',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'confirmed',
      booking_ref: null,
      provider: null,
      notes: null,
    });

    const b1 = await repo.saveBudgetItem({
      trip_id: MOCK_TRIP_ITALY_ID,
      category: 'activity',
      label: 'Visite guidée (v1)',
      planned_eur_cents: 1000,
      actual_eur_cents: 0,
      expense_date: '2026-07-13',
      linked_entity_type: 'places_activities',
      linked_entity_id: place.id,
      notes: null,
    });
    const b2 = await repo.saveBudgetItem({
      trip_id: MOCK_TRIP_ITALY_ID,
      category: 'activity',
      label: 'Doublon',
      planned_eur_cents: 2000,
      actual_eur_cents: 0,
      expense_date: '2026-07-13',
      linked_entity_type: 'places_activities',
      linked_entity_id: place.id,
      notes: null,
    });

    // Coût prévu seul (actual = 0, planned = 250 €) + déduplication de b2
    const saved = await saveLinkedBudgetCost(repo, {
      tripId: MOCK_TRIP_ITALY_ID,
      entityType: 'places_activities',
      entityId: place.id,
      existingBudgetIds: [b1.id, b2.id],
      category: 'activity',
      label: 'Visite guidée',
      plannedEurCents: 25000,
      actualEurCents: 0,
      expenseDate: '2026-07-13',
      notes: 'À payer sur place',
    });

    expect(saved?.planned_eur_cents).toBe(25000);
    expect(saved?.actual_eur_cents).toBe(0);

    const afterSave = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const linkedAfterSave = afterSave!.budgetItems.filter((b) => b.linked_entity_id === place.id);
    expect(linkedAfterSave).toHaveLength(1);
    expect(linkedAfterSave[0]?.id).toBe(b1.id);

    // Remise à zéro -> suppression complète de b1
    const cleared = await saveLinkedBudgetCost(repo, {
      tripId: MOCK_TRIP_ITALY_ID,
      entityType: 'places_activities',
      entityId: place.id,
      existingBudgetIds: [b1.id],
      category: 'activity',
      label: 'Visite guidée',
      plannedEurCents: 0,
      actualEurCents: 0,
      expenseDate: '2026-07-13',
      notes: null,
    });
    expect(cleared).toBeNull();

    const afterClear = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    expect(afterClear!.budgetItems.some((b) => b.linked_entity_id === place.id)).toBe(false);
  });
});
