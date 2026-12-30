import type {
  Accommodation,
  AccommodationLeg,
  Attachment,
  Booking,
  BudgetItem,
  LinkableEntityType,
  PlaceActivity,
  SyncMetadata,
  Trip,
} from '@carnet-de-route/shared';
import {
  createMockSeedDataset,
  MOCK_ACC_MILAN_ID,
  MOCK_PLACE_DUOMO_ID,
  type MockDataset,
} from './mock-seed.js';
import type {
  AttachmentUploadInput,
  DataRepository,
  SaveAccommodationInput,
  SaveAccommodationLegInput,
  SaveBookingInput,
  SaveBudgetItemInput,
  SavePlaceActivityInput,
  SaveTripInput,
  SyncConflictItem,
  SyncStateSummary,
  TripBundle,
  TripOfflinePdfState,
} from './repository.js';

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function computeBlobSha256(blob: Blob): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return 'b'.repeat(64);
}

export class MockRepository implements DataRepository {
  private dataset: MockDataset;
  private deviceLabel = 'Pixel 8 (Mock)';
  private conflicts: SyncConflictItem[] = [];
  private listeners = new Set<() => void>();
  private seqCounter = 100;

  constructor(initialDataset?: MockDataset) {
    this.dataset = initialDataset ?? createMockSeedDataset();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private nextMeta(existing?: SyncMetadata): SyncMetadata {
    this.seqCounter += 1;
    return {
      id: existing?.id ?? createUuid(),
      version: (existing?.version ?? 0) + 1,
      server_seq: this.seqCounter,
      updated_at: new Date().toISOString(),
      updated_by_device: this.deviceLabel,
      deleted_at: null,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async listTrips(): Promise<Trip[]> {
    return this.dataset.trips
      .filter((t) => t.deleted_at === null)
      .slice()
      .sort((a, b) => b.start_date.localeCompare(a.start_date));
  }

  async getTripBundle(tripId: string): Promise<TripBundle | null> {
    const trip = this.dataset.trips.find((t) => t.id === tripId && t.deleted_at === null);
    if (!trip) {
      return null;
    }
    return {
      trip,
      accommodations: this.dataset.accommodations.filter(
        (a) => a.trip_id === tripId && a.deleted_at === null,
      ),
      accommodationLegs: this.dataset.accommodationLegs.filter(
        (l) => l.trip_id === tripId && l.deleted_at === null,
      ),
      bookings: this.dataset.bookings.filter((b) => b.trip_id === tripId && b.deleted_at === null),
      places: this.dataset.places.filter((p) => p.trip_id === tripId && p.deleted_at === null),
      budgetItems: this.dataset.budgetItems.filter(
        (b) => b.trip_id === tripId && b.deleted_at === null,
      ),
      attachments: this.dataset.attachments.filter(
        (att) => att.trip_id === tripId && att.deleted_at === null,
      ),
    };
  }

  async saveTrip(input: SaveTripInput): Promise<Trip> {
    const existing = input.id ? this.dataset.trips.find((t) => t.id === input.id) : undefined;
    const saved: Trip = {
      ...this.nextMeta(existing),
      title: input.title,
      start_date: input.start_date,
      end_date: input.end_date,
      notes: input.notes,
      day_cities: input.day_cities ?? existing?.day_cities ?? {},
    };
    this.upsert(this.dataset.trips, saved);
    this.notify();
    return saved;
  }

  async deleteTrip(tripId: string): Promise<void> {
    this.softDelete(this.dataset.trips, tripId);
    const now = new Date().toISOString();
    for (const att of this.dataset.attachments) {
      if (att.trip_id === tripId && att.deleted_at === null) {
        att.deleted_at = now;
        this.dataset.blobs.delete(att.id);
      }
    }
    this.notify();
  }

  async saveAccommodation(input: SaveAccommodationInput): Promise<Accommodation> {
    const existing = input.id
      ? this.dataset.accommodations.find((a) => a.id === input.id)
      : undefined;
    const saved: Accommodation = {
      ...this.nextMeta(existing),
      trip_id: input.trip_id,
      name: input.name,
      city: input.city !== undefined ? input.city : (existing?.city ?? null),
      accommodation_type: input.accommodation_type ?? existing?.accommodation_type ?? 'hotel',
      status: input.status ?? existing?.status ?? 'confirmed',
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      maps_url: input.maps_url,
      check_in_date: input.check_in_date,
      check_in_time: input.check_in_time,
      check_out_date: input.check_out_date,
      check_out_time: input.check_out_time,
      booking_ref: input.booking_ref,
      provider: input.provider,
      phone: input.phone,
      notes: input.notes,
      sort_order: input.sort_order,
    };
    this.upsert(this.dataset.accommodations, saved);
    this.notify();
    return saved;
  }

  async deleteAccommodation(id: string): Promise<void> {
    this.softDelete(this.dataset.accommodations, id);
    this.softDeleteAttachmentsForEntity(id);
    this.notify();
  }

  async saveAccommodationLeg(input: SaveAccommodationLegInput): Promise<AccommodationLeg> {
    const existing = input.id
      ? this.dataset.accommodationLegs.find((l) => l.id === input.id)
      : this.dataset.accommodationLegs.find(
          (l) =>
            l.trip_id === input.trip_id &&
            l.from_accommodation_id === input.from_accommodation_id &&
            l.to_accommodation_id === input.to_accommodation_id &&
            l.deleted_at === null,
        );
    const saved: AccommodationLeg = {
      ...this.nextMeta(existing),
      trip_id: input.trip_id,
      from_accommodation_id: input.from_accommodation_id,
      to_accommodation_id: input.to_accommodation_id,
      travel_date: input.travel_date,
      transport_mode: input.transport_mode,
      distance_km: input.distance_km,
      duration_minutes: input.duration_minutes,
      maps_directions_url: input.maps_directions_url,
      notes: input.notes,
    };
    this.upsert(this.dataset.accommodationLegs, saved);
    this.notify();
    return saved;
  }

  async deleteAccommodationLeg(id: string): Promise<void> {
    this.softDelete(this.dataset.accommodationLegs, id);
    this.notify();
  }

  async saveBooking(input: SaveBookingInput): Promise<Booking> {
    const existing = input.id ? this.dataset.bookings.find((b) => b.id === input.id) : undefined;
    const saved: Booking = {
      ...this.nextMeta(existing),
      trip_id: input.trip_id,
      type: input.type,
      status: input.status ?? existing?.status ?? 'confirmed',
      title: input.title,
      provider: input.provider,
      booking_ref: input.booking_ref,
      start_local_datetime: input.start_local_datetime,
      start_timezone: input.start_timezone,
      end_local_datetime: input.end_local_datetime,
      end_timezone: input.end_timezone,
      departure_location: input.departure_location,
      arrival_location: input.arrival_location,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      maps_url: input.maps_url,
      notes: input.notes,
    };
    this.upsert(this.dataset.bookings, saved);
    this.notify();
    return saved;
  }

  async deleteBooking(id: string): Promise<void> {
    this.softDelete(this.dataset.bookings, id);
    this.softDeleteAttachmentsForEntity(id);
    this.notify();
  }

  async savePlaceActivity(input: SavePlaceActivityInput): Promise<PlaceActivity> {
    const existing = input.id ? this.dataset.places.find((p) => p.id === input.id) : undefined;
    const saved: PlaceActivity = {
      ...this.nextMeta(existing),
      trip_id: input.trip_id,
      day_date: input.day_date,
      start_local_time: input.start_local_time,
      title: input.title,
      category: input.category,
      description: input.description,
      address: input.address,
      lat: input.lat,
      lng: input.lng,
      maps_url: input.maps_url,
      status: input.status,
      booking_ref: input.booking_ref !== undefined ? input.booking_ref : (existing?.booking_ref ?? null),
      provider: input.provider !== undefined ? input.provider : (existing?.provider ?? null),
      sort_order: input.sort_order ?? existing?.sort_order ?? 0,
      notes: input.notes,
    };
    this.upsert(this.dataset.places, saved);
    this.notify();
    return saved;
  }

  async deletePlaceActivity(id: string): Promise<void> {
    this.softDelete(this.dataset.places, id);
    this.softDeleteAttachmentsForEntity(id);
    this.notify();
  }

  private softDeleteAttachmentsForEntity(entityId: string): void {
    const now = new Date().toISOString();
    for (const att of this.dataset.attachments) {
      if (att.entity_id === entityId && att.deleted_at === null) {
        att.deleted_at = now;
        this.dataset.blobs.delete(att.id);
      }
    }
  }

  async saveBudgetItem(input: SaveBudgetItemInput): Promise<BudgetItem> {
    const existing = input.id
      ? this.dataset.budgetItems.find((b) => b.id === input.id)
      : undefined;
    const saved: BudgetItem = {
      ...this.nextMeta(existing),
      trip_id: input.trip_id,
      category: input.category,
      label: input.label,
      planned_eur_cents: input.planned_eur_cents,
      actual_eur_cents: input.actual_eur_cents,
      expense_date: input.expense_date,
      linked_entity_type: input.linked_entity_type,
      linked_entity_id: input.linked_entity_id,
      notes: input.notes,
    };
    this.upsert(this.dataset.budgetItems, saved);
    this.notify();
    return saved;
  }

  async deleteBudgetItem(id: string): Promise<void> {
    this.softDelete(this.dataset.budgetItems, id);
    this.notify();
  }

  async addAttachment(
    tripId: string,
    entityType: LinkableEntityType,
    entityId: string,
    file: AttachmentUploadInput,
  ): Promise<Attachment> {
    const id = createUuid();
    this.seqCounter += 1;
    const sha256 = await computeBlobSha256(file.blob);
    const ext =
      file.mimeType === 'application/pdf'
        ? 'pdf'
        : file.mimeType === 'image/png'
          ? 'png'
          : file.mimeType === 'image/webp'
            ? 'webp'
            : 'jpg';
    const attachment: Attachment = {
      id,
      trip_id: tripId,
      entity_type: entityType,
      entity_id: entityId,
      filename: file.filename,
      mime_type: file.mimeType,
      size_bytes: file.blob.size,
      sha256,
      storage_path: `/data/files/${id}.${ext}`,
      server_seq: this.seqCounter,
      created_at: new Date().toISOString(),
      deleted_at: null,
    };
    this.dataset.attachments.push(attachment);
    this.dataset.blobs.set(id, file.blob);
    this.notify();
    return attachment;
  }

  async deleteAttachment(attachmentId: string): Promise<void> {
    const target = this.dataset.attachments.find((att) => att.id === attachmentId);
    if (target) {
      target.deleted_at = new Date().toISOString();
      this.dataset.blobs.delete(attachmentId);
      this.notify();
    }
  }

  async getAttachmentBlob(attachmentId: string): Promise<Blob | null> {
    return this.dataset.blobs.get(attachmentId) ?? null;
  }

  async getTripOfflinePdfState(tripId: string): Promise<TripOfflinePdfState> {
    const activeAttachments = this.dataset.attachments.filter(
      (att) => att.trip_id === tripId && att.deleted_at === null,
    );
    if (activeAttachments.length === 0) {
      return {
        totalAttachments: 0,
        cachedAttachments: 0,
        missingAttachments: 0,
        cachedBytes: 0,
        status: 'none',
      };
    }

    let cachedAttachments = 0;
    let cachedBytes = 0;
    for (const att of activeAttachments) {
      const blob = this.dataset.blobs.get(att.id);
      if (blob) {
        cachedAttachments += 1;
        cachedBytes += blob.size;
      }
    }
    const missingAttachments = activeAttachments.length - cachedAttachments;
    return {
      totalAttachments: activeAttachments.length,
      cachedAttachments,
      missingAttachments,
      cachedBytes,
      status: missingAttachments === 0 ? 'ready' : 'update_required',
    };
  }

  async prepareTripOffline(tripId: string): Promise<TripOfflinePdfState> {
    const activeAttachments = this.dataset.attachments.filter(
      (att) => att.trip_id === tripId && att.deleted_at === null,
    );
    for (const att of activeAttachments) {
      if (!this.dataset.blobs.has(att.id)) {
        this.dataset.blobs.set(
          att.id,
          new Blob([`Mock content for ${att.filename}`], { type: att.mime_type }),
        );
      }
    }
    this.notify();
    return this.getTripOfflinePdfState(tripId);
  }

  async freeTripOfflineStorage(tripId: string): Promise<TripOfflinePdfState> {
    const activeAttachments = this.dataset.attachments.filter(
      (att) => att.trip_id === tripId && att.deleted_at === null,
    );
    for (const att of activeAttachments) {
      this.dataset.blobs.delete(att.id);
    }
    this.notify();
    return this.getTripOfflinePdfState(tripId);
  }

  async exportTripZip(tripId: string): Promise<{ blob: Blob; filename: string }> {
    const bundle = await this.getTripBundle(tripId);
    if (!bundle) {
      throw new Error('Voyage introuvable');
    }
    const json = JSON.stringify(bundle, null, 2);
    return {
      blob: new Blob([json], { type: 'application/json' }),
      filename: `${bundle.trip.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-export-mock.json`,
    };
  }

  async getSyncState(): Promise<SyncStateSummary> {
    return {
      mode: 'mock',
      status: this.conflicts.length > 0 ? 'conflict' : 'mock',
      pendingCount: 0,
      conflictCount: this.conflicts.length,
      lastSyncedAt: new Date().toISOString(),
      deviceLabel: this.deviceLabel,
    };
  }

  async syncNow(): Promise<SyncStateSummary> {
    this.notify();
    return this.getSyncState();
  }

  async getDeviceLabel(): Promise<string> {
    return this.deviceLabel;
  }

  async setDeviceLabel(label: string): Promise<void> {
    const trimmed = label.trim();
    if (trimmed) {
      this.deviceLabel = trimmed;
      this.notify();
    }
  }

  async listConflicts(): Promise<SyncConflictItem[]> {
    return this.conflicts.slice();
  }

  async resolveConflict(conflictId: string, choice: 'keep_local' | 'keep_server'): Promise<void> {
    const conflict = this.conflicts.find((c) => c.id === conflictId);
    if (!conflict) {
      return;
    }

    const chosen = choice === 'keep_local' ? conflict.local_record : conflict.server_record;
    if (conflict.entity_type === 'accommodations') {
      this.upsert(this.dataset.accommodations, chosen as unknown as Accommodation);
    } else if (conflict.entity_type === 'places_activities') {
      const place = chosen as unknown as PlaceActivity;
      if (choice === 'keep_local' && conflict.server_deleted) {
        this.upsert(this.dataset.places, { ...place, deleted_at: null });
      } else {
        this.upsert(this.dataset.places, place);
      }
    }

    this.conflicts = this.conflicts.filter((c) => c.id !== conflictId);
    this.notify();
  }

  async simulateConflict(): Promise<void> {
    const acc = this.dataset.accommodations.find((a) => a.id === MOCK_ACC_MILAN_ID);
    const place = this.dataset.places.find((p) => p.id === MOCK_PLACE_DUOMO_ID);
    const now = new Date().toISOString();

    const nextConflicts: SyncConflictItem[] = [];
    if (acc) {
      nextConflicts.push({
        id: createUuid(),
        entity_type: 'accommodations',
        entity_id: acc.id,
        local_record: {
          ...acc,
          check_in_time: '15:30',
          notes: 'Arrivée tardive signalée à la réception.',
          updated_by_device: this.deviceLabel,
        },
        server_record: {
          ...acc,
          version: acc.version + 1,
          check_in_time: '14:00',
          notes: 'Chambre prête dès 14h selon email hôtel.',
          updated_by_device: 'Tablette',
        },
        local_deleted: false,
        server_deleted: false,
        server_device: 'Tablette',
        detected_at: now,
      });
    }

    if (place) {
      nextConflicts.push({
        id: createUuid(),
        entity_type: 'places_activities',
        entity_id: place.id,
        local_record: {
          ...place,
          start_local_time: '17:00',
          notes: 'Billets réservés pour 17h.',
          updated_by_device: this.deviceLabel,
        },
        server_record: {
          ...place,
          version: place.version + 1,
          deleted_at: now,
          updated_by_device: 'Tablette',
        },
        local_deleted: false,
        server_deleted: true,
        server_device: 'Tablette',
        detected_at: now,
      });
    }

    this.conflicts = nextConflicts;
    this.notify();
  }

  private upsert<T extends { id: string }>(list: T[], item: T): void {
    const idx = list.findIndex((existing) => existing.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
  }

  private softDelete<T extends { id: string; deleted_at: string | null }>(
    list: T[],
    id: string,
  ): void {
    const target = list.find((item) => item.id === id);
    if (target) {
      target.deleted_at = new Date().toISOString();
    }
  }
}
