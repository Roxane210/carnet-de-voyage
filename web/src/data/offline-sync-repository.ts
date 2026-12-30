import {
  ENTITY_SYNC_ORDER,
  type Accommodation,
  type AccommodationLeg,
  type Attachment,
  type AttachmentMimeType,
  type Booking,
  type BudgetItem,
  type LinkableEntityType,
  type PlaceActivity,
  type SyncChangesResponse,
  type SyncEntityType,
  type SyncMutation,
  type SyncPushResponse,
  type Trip,
} from '@carnet-de-route/shared';
import type { Table } from 'dexie';
import { CarnetDeRouteDb, type SyncStateMetaRecord } from './indexeddb.js';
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

export interface OfflineSyncRepositoryOptions {
  dbName?: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  binaryTimeoutMs?: number;
  defaultDeviceLabel?: string;
}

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

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsArrayBuffer(blob);
    });
    return new Uint8Array(buffer);
  }
  return new Uint8Array(await new Response(blob).arrayBuffer());
}

async function computeBytesSha256(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '0'.repeat(64);
}

function bytesToBlob(bytes: Uint8Array, mimeType: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: mimeType });
}

function mimeToExtension(mimeType: AttachmentMimeType): string {
  switch (mimeType) {
    case 'application/pdf':
      return 'pdf';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
      return 'jpg';
  }
}

export class OfflineSyncRepository implements DataRepository {
  private readonly db: CarnetDeRouteDb;
  private readonly apiBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly binaryTimeoutMs: number;
  private readonly defaultDeviceLabel: string;
  private readonly listeners = new Set<() => void>();
  private activeSync: Promise<SyncStateSummary> | null = null;
  private resyncRequested = false;
  private lastNasUnreachable = false;

  constructor(options: OfflineSyncRepositoryOptions = {}) {
    this.db = new CarnetDeRouteDb(options.dbName ?? 'carnet-de-route-db');
    this.apiBaseUrl = (options.apiBaseUrl ?? '').replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.binaryTimeoutMs = options.binaryTimeoutMs ?? 45_000;
    this.defaultDeviceLabel = options.defaultDeviceLabel ?? 'Pixel 8';
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private getEntityTable(entityType: SyncEntityType): Table<Record<string, unknown>, string> {
    switch (entityType) {
      case 'trips':
        return this.db.trips as unknown as Table<Record<string, unknown>, string>;
      case 'accommodations':
        return this.db.accommodations as unknown as Table<Record<string, unknown>, string>;
      case 'bookings':
        return this.db.bookings as unknown as Table<Record<string, unknown>, string>;
      case 'places_activities':
        return this.db.places_activities as unknown as Table<Record<string, unknown>, string>;
      case 'accommodation_legs':
        return this.db.accommodation_legs as unknown as Table<Record<string, unknown>, string>;
      case 'budget_items':
        return this.db.budget_items as unknown as Table<Record<string, unknown>, string>;
    }
  }

  private async ensureMeta(): Promise<SyncStateMetaRecord> {
    const existing = await this.db.sync_state.get('meta');
    if (existing) {
      return existing;
    }
    const created: SyncStateMetaRecord = {
      key: 'meta',
      last_server_seq: 0,
      device_label: this.defaultDeviceLabel,
      last_synced_at: null,
    };
    await this.db.sync_state.put(created);
    return created;
  }

  private async fetchWithTimeout(
    path: string,
    init?: RequestInit,
    timeoutMs = this.timeoutMs,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await this.fetchImpl(`${this.apiBaseUrl}${path}`, {
        ...init,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async deleteAttachmentsForEntity(entityId: string): Promise<void> {
    const linked = (
      await this.db.attachments.where('entity_id').equals(entityId).toArray()
    ).filter((att) => att.deleted_at === null);
    for (const att of linked) {
      await this.deleteAttachment(att.id);
    }
  }

  private async deleteAttachmentsForTrip(tripId: string): Promise<void> {
    const linked = (
      await this.db.attachments.where('trip_id').equals(tripId).toArray()
    ).filter((att) => att.deleted_at === null);
    for (const att of linked) {
      await this.deleteAttachment(att.id);
    }
    await this.db.local_blobs.where('trip_id').equals(tripId).delete();
  }

  private async saveEntityLocally<T extends { id: string; version: number; server_seq: number; updated_at: string; updated_by_device: string; deleted_at: string | null }>(
    entityType: SyncEntityType,
    id: string | undefined,
    buildPayload: (meta: {
      id: string;
      version: number;
      server_seq: number;
      updated_at: string;
      updated_by_device: string;
      deleted_at: null;
    }) => T,
  ): Promise<T> {
    const syncMeta = await this.ensureMeta();
    const targetId = id ?? createUuid();
    const table = this.getEntityTable(entityType);
    const nowIso = new Date().toISOString();

    let saved!: T;
    await this.db.transaction('rw', [table, this.db.local_outbox], async () => {
      const existing = (await table.get(targetId)) as T | undefined;
      const existingOutbox = await this.db.local_outbox.get(targetId);
      const baseVersion = existingOutbox
        ? existingOutbox.base_version
        : existing
          ? existing.version
          : 0;

      saved = buildPayload({
        id: targetId,
        version: existing ? existing.version : 1,
        server_seq: existing ? existing.server_seq : 0,
        updated_at: nowIso,
        updated_by_device: syncMeta.device_label,
        deleted_at: null,
      });

      await table.put(saved as unknown as Record<string, unknown>);
      await this.db.local_outbox.put({
        entity_id: targetId,
        entity_type: entityType,
        base_version: baseVersion,
        payload: saved as unknown as Record<string, unknown>,
        deleted: false,
        queued_at: nowIso,
      });
    });

    this.notify();
    void this.syncNow();
    return saved;
  }

  private async softDeleteEntityLocally(entityType: SyncEntityType, id: string): Promise<void> {
    const syncMeta = await this.ensureMeta();
    const table = this.getEntityTable(entityType);
    const nowIso = new Date().toISOString();

    await this.db.transaction('rw', [table, this.db.local_outbox], async () => {
      const existing = await table.get(id);
      if (!existing) {
        return;
      }
      const existingOutbox = await this.db.local_outbox.get(id);
      const baseVersion = existingOutbox
        ? existingOutbox.base_version
        : Number(existing.version ?? 1);

      const updated = {
        ...existing,
        updated_at: nowIso,
        updated_by_device: syncMeta.device_label,
        deleted_at: nowIso,
      };
      await table.put(updated);
      await this.db.local_outbox.put({
        entity_id: id,
        entity_type: entityType,
        base_version: baseVersion,
        payload: updated,
        deleted: true,
        queued_at: nowIso,
      });
    });

    this.notify();
    void this.syncNow();
  }

  async listTrips(): Promise<Trip[]> {
    const all = await this.db.trips.toArray();
    return all
      .filter((t) => t.deleted_at === null)
      .map((t) => ({ ...t, day_cities: t.day_cities ?? {} }))
      .sort((a, b) => b.start_date.localeCompare(a.start_date));
  }

  async getTripBundle(tripId: string): Promise<TripBundle | null> {
    const trip = await this.db.trips.get(tripId);
    if (!trip || trip.deleted_at !== null) {
      return null;
    }

    const [accommodations, accommodationLegs, bookings, places, budgetItems, attachments] =
      await Promise.all([
        this.db.accommodations.where('trip_id').equals(tripId).toArray(),
        this.db.accommodation_legs.where('trip_id').equals(tripId).toArray(),
        this.db.bookings.where('trip_id').equals(tripId).toArray(),
        this.db.places_activities.where('trip_id').equals(tripId).toArray(),
        this.db.budget_items.where('trip_id').equals(tripId).toArray(),
        this.db.attachments.where('trip_id').equals(tripId).toArray(),
      ]);

    return {
      trip: { ...trip, day_cities: trip.day_cities ?? {} },
      accommodations: accommodations
        .filter((a) => a.deleted_at === null)
        .map((a) => ({
          ...a,
          city: a.city ?? null,
          accommodation_type: a.accommodation_type ?? 'hotel',
          status: a.status ?? 'confirmed',
        })),
      accommodationLegs: accommodationLegs.filter((l) => l.deleted_at === null),
      bookings: bookings
        .filter((b) => b.deleted_at === null)
        .map((b) => ({ ...b, status: b.status ?? 'confirmed' })),
      places: places
        .filter((p) => p.deleted_at === null)
        .map((p) => ({
          ...p,
          booking_ref: p.booking_ref ?? null,
          provider: p.provider ?? null,
          sort_order: p.sort_order ?? 0,
        })),
      budgetItems: budgetItems.filter((b) => b.deleted_at === null),
      attachments: attachments.filter((att) => att.deleted_at === null),
    };
  }

  async saveTrip(input: SaveTripInput): Promise<Trip> {
    const existing = input.id ? await this.db.trips.get(input.id) : undefined;
    return this.saveEntityLocally('trips', input.id, (meta) => ({
      ...meta,
      title: input.title,
      start_date: input.start_date,
      end_date: input.end_date,
      notes: input.notes,
      day_cities: input.day_cities ?? existing?.day_cities ?? {},
    }));
  }

  async deleteTrip(tripId: string): Promise<void> {
    await this.deleteAttachmentsForTrip(tripId);
    await this.softDeleteEntityLocally('trips', tripId);
  }

  async saveAccommodation(input: SaveAccommodationInput): Promise<Accommodation> {
    const existing = input.id ? await this.db.accommodations.get(input.id) : undefined;
    return this.saveEntityLocally('accommodations', input.id, (meta) => ({
      ...meta,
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
    }));
  }

  async deleteAccommodation(id: string): Promise<void> {
    await this.deleteAttachmentsForEntity(id);
    await this.softDeleteEntityLocally('accommodations', id);
  }

  async saveAccommodationLeg(input: SaveAccommodationLegInput): Promise<AccommodationLeg> {
    let targetId = input.id;
    if (!targetId) {
      const existing = await this.db.accommodation_legs
        .where('trip_id')
        .equals(input.trip_id)
        .filter(
          (l) =>
            l.from_accommodation_id === input.from_accommodation_id &&
            l.to_accommodation_id === input.to_accommodation_id &&
            l.deleted_at === null,
        )
        .first();
      targetId = existing?.id;
    }

    return this.saveEntityLocally('accommodation_legs', targetId, (meta) => ({
      ...meta,
      trip_id: input.trip_id,
      from_accommodation_id: input.from_accommodation_id,
      to_accommodation_id: input.to_accommodation_id,
      travel_date: input.travel_date,
      transport_mode: input.transport_mode,
      distance_km: input.distance_km,
      duration_minutes: input.duration_minutes,
      maps_directions_url: input.maps_directions_url,
      notes: input.notes,
    }));
  }

  async deleteAccommodationLeg(id: string): Promise<void> {
    await this.softDeleteEntityLocally('accommodation_legs', id);
  }

  async saveBooking(input: SaveBookingInput): Promise<Booking> {
    const existing = input.id ? await this.db.bookings.get(input.id) : undefined;
    return this.saveEntityLocally('bookings', input.id, (meta) => ({
      ...meta,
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
    }));
  }

  async deleteBooking(id: string): Promise<void> {
    await this.deleteAttachmentsForEntity(id);
    await this.softDeleteEntityLocally('bookings', id);
  }

  async savePlaceActivity(input: SavePlaceActivityInput): Promise<PlaceActivity> {
    const existing = input.id ? await this.db.places_activities.get(input.id) : undefined;
    return this.saveEntityLocally('places_activities', input.id, (meta) => ({
      ...meta,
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
    }));
  }

  async deletePlaceActivity(id: string): Promise<void> {
    await this.deleteAttachmentsForEntity(id);
    await this.softDeleteEntityLocally('places_activities', id);
  }

  async saveBudgetItem(input: SaveBudgetItemInput): Promise<BudgetItem> {
    return this.saveEntityLocally('budget_items', input.id, (meta) => ({
      ...meta,
      trip_id: input.trip_id,
      category: input.category,
      label: input.label,
      planned_eur_cents: input.planned_eur_cents,
      actual_eur_cents: input.actual_eur_cents,
      expense_date: input.expense_date,
      linked_entity_type: input.linked_entity_type,
      linked_entity_id: input.linked_entity_id,
      notes: input.notes,
    }));
  }

  async deleteBudgetItem(id: string): Promise<void> {
    await this.softDeleteEntityLocally('budget_items', id);
  }

  async addAttachment(
    tripId: string,
    entityType: LinkableEntityType,
    entityId: string,
    file: AttachmentUploadInput,
  ): Promise<Attachment> {
    const id = createUuid();
    const bytes = await blobToUint8Array(file.blob);
    const sha256 = await computeBytesSha256(bytes);
    const nowIso = new Date().toISOString();
    const ext = mimeToExtension(file.mimeType);

    const attachment: Attachment = {
      id,
      trip_id: tripId,
      entity_type: entityType,
      entity_id: entityId,
      filename: file.filename,
      mime_type: file.mimeType,
      size_bytes: bytes.byteLength,
      sha256,
      storage_path: `/data/files/${id}.${ext}`,
      server_seq: 0,
      created_at: nowIso,
      deleted_at: null,
    };

    await this.db.transaction(
      'rw',
      [this.db.attachments, this.db.local_blobs, this.db.local_blob_outbox],
      async () => {
        await this.db.attachments.put(attachment);
        await this.db.local_blobs.put({
          attachment_id: id,
          trip_id: tripId,
          bytes,
          mime_type: file.mimeType,
          size_bytes: bytes.byteLength,
          cached_at: nowIso,
        });
        await this.db.local_blob_outbox.put({
          attachment_id: id,
          trip_id: tripId,
          entity_type: entityType,
          entity_id: entityId,
          filename: file.filename,
          mime_type: file.mimeType,
          sha256,
          action: 'upload',
          queued_at: nowIso,
        });
      },
    );

    this.notify();
    void this.syncNow();
    return attachment;
  }

  async deleteAttachment(attachmentId: string): Promise<void> {
    const nowIso = new Date().toISOString();
    await this.db.transaction(
      'rw',
      [this.db.attachments, this.db.local_blobs, this.db.local_blob_outbox],
      async () => {
        const existing = await this.db.attachments.get(attachmentId);
        if (!existing) {
          return;
        }
        await this.db.attachments.put({ ...existing, deleted_at: nowIso });
        await this.db.local_blobs.delete(attachmentId);

        const pending = await this.db.local_blob_outbox.get(attachmentId);
        if (pending?.action === 'upload') {
          await this.db.local_blob_outbox.delete(attachmentId);
        } else {
          await this.db.local_blob_outbox.put({
            attachment_id: attachmentId,
            trip_id: existing.trip_id,
            entity_type: existing.entity_type,
            entity_id: existing.entity_id,
            filename: existing.filename,
            mime_type: existing.mime_type,
            sha256: existing.sha256,
            action: 'delete',
            queued_at: nowIso,
          });
        }
      },
    );

    this.notify();
    void this.syncNow();
  }

  async getAttachmentBlob(attachmentId: string): Promise<Blob | null> {
    const cached = await this.db.local_blobs.get(attachmentId);
    if (cached) {
      return bytesToBlob(cached.bytes, cached.mime_type);
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return null;
    }

    try {
      const response = await this.fetchWithTimeout(
        `/api/attachments/${attachmentId}/content`,
        undefined,
        this.binaryTimeoutMs,
      );
      if (!response.ok) {
        return null;
      }
      return await response.blob();
    } catch {
      return null;
    }
  }

  async getTripOfflinePdfState(tripId: string): Promise<TripOfflinePdfState> {
    const activeAttachments = (
      await this.db.attachments.where('trip_id').equals(tripId).toArray()
    ).filter((att) => att.deleted_at === null);

    if (activeAttachments.length === 0) {
      return {
        totalAttachments: 0,
        cachedAttachments: 0,
        missingAttachments: 0,
        cachedBytes: 0,
        status: 'none',
      };
    }

    const cachedRows = await this.db.local_blobs.where('trip_id').equals(tripId).toArray();
    const cachedMap = new Map(cachedRows.map((row) => [row.attachment_id, row]));

    let cachedAttachments = 0;
    let cachedBytes = 0;
    for (const att of activeAttachments) {
      const cached = cachedMap.get(att.id);
      if (cached) {
        cachedAttachments += 1;
        cachedBytes += cached.size_bytes;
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
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      try {
        await navigator.storage.persist();
      } catch {
        // Ignore si refusé par le navigateur
      }
    }

    const activeAttachments = (
      await this.db.attachments.where('trip_id').equals(tripId).toArray()
    ).filter((att) => att.deleted_at === null);

    for (const att of activeAttachments) {
      const alreadyCached = await this.db.local_blobs.get(att.id);
      if (alreadyCached) {
        continue;
      }
      try {
        const res = await this.fetchWithTimeout(
          `/api/attachments/${att.id}/content`,
          undefined,
          this.binaryTimeoutMs,
        );
        if (!res.ok) {
          continue;
        }
        const blob = await res.blob();
        const bytes = await blobToUint8Array(blob);
        await this.db.local_blobs.put({
          attachment_id: att.id,
          trip_id: tripId,
          bytes,
          mime_type: att.mime_type,
          size_bytes: bytes.byteLength,
          cached_at: new Date().toISOString(),
        });
      } catch {
        // Laisse l'état indiquer les fichiers manquants
      }
    }

    this.notify();
    return this.getTripOfflinePdfState(tripId);
  }

  async freeTripOfflineStorage(tripId: string): Promise<TripOfflinePdfState> {
    const pendingUploads = new Set(
      (await this.db.local_blob_outbox.where('trip_id').equals(tripId).toArray())
        .filter((entry) => entry.action === 'upload')
        .map((entry) => entry.attachment_id),
    );

    const blobs = await this.db.local_blobs.where('trip_id').equals(tripId).toArray();
    for (const item of blobs) {
      if (!pendingUploads.has(item.attachment_id)) {
        await this.db.local_blobs.delete(item.attachment_id);
      }
    }

    this.notify();
    return this.getTripOfflinePdfState(tripId);
  }

  async exportTripZip(tripId: string): Promise<{ blob: Blob; filename: string }> {
    try {
      const response = await this.fetchWithTimeout(
        `/api/trips/${tripId}/export`,
        undefined,
        this.binaryTimeoutMs,
      );
      if (response.ok) {
        const blob = await response.blob();
        return {
          blob,
          filename: `voyage-${tripId.slice(0, 8)}-export.zip`,
        };
      }
    } catch {
      // Fallback hors-ligne en JSON local
    }

    const bundle = await this.getTripBundle(tripId);
    if (!bundle) {
      throw new Error('Voyage introuvable');
    }
    return {
      blob: new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }),
      filename: `${bundle.trip.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-local.json`,
    };
  }

  async getSyncState(): Promise<SyncStateSummary> {
    const [meta, outboxCount, blobOutboxCount, conflictCount] = await Promise.all([
      this.ensureMeta(),
      this.db.local_outbox.count(),
      this.db.local_blob_outbox.count(),
      this.db.local_conflicts.count(),
    ]);

    const pendingCount = outboxCount + blobOutboxCount;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    const status =
      conflictCount > 0
        ? 'conflict'
        : isOffline
          ? 'offline_pending'
          : this.lastNasUnreachable
            ? 'local_nas_unreachable'
            : pendingCount > 0
              ? 'offline_pending'
              : 'synced';

    return {
      mode: 'sync',
      status,
      pendingCount,
      conflictCount,
      lastSyncedAt: meta.last_synced_at,
      deviceLabel: meta.device_label,
    };
  }

  async getDeviceLabel(): Promise<string> {
    const meta = await this.ensureMeta();
    return meta.device_label;
  }

  async setDeviceLabel(label: string): Promise<void> {
    const trimmed = label.trim();
    if (!trimmed) return;
    const meta = await this.ensureMeta();
    await this.db.sync_state.put({ ...meta, device_label: trimmed });
    this.notify();
  }

  async listConflicts(): Promise<SyncConflictItem[]> {
    return this.db.local_conflicts.toArray();
  }

  async resolveConflict(conflictId: string, choice: 'keep_local' | 'keep_server'): Promise<void> {
    const conflict = await this.db.local_conflicts.get(conflictId);
    if (!conflict) {
      return;
    }

    const meta = await this.ensureMeta();
    const table = this.getEntityTable(conflict.entity_type);
    const nowIso = new Date().toISOString();

    await this.db.transaction(
      'rw',
      [table, this.db.local_outbox, this.db.local_conflicts, this.db.local_blob_outbox, this.db.local_blobs, this.db.attachments],
      async () => {
        if (choice === 'keep_server') {
          await table.put(conflict.server_record);
          if (conflict.server_deleted) {
            const linkedUploads = await this.db.local_blob_outbox
              .where('entity_id')
              .equals(conflict.entity_id)
              .toArray();
            for (const upload of linkedUploads) {
              if (upload.action === 'upload') {
                await this.db.local_blob_outbox.delete(upload.attachment_id);
                await this.db.local_blobs.delete(upload.attachment_id);
                await this.db.attachments.delete(upload.attachment_id);
              }
            }
          }
        } else {
          const restoredRecord: Record<string, unknown> = {
            ...conflict.local_record,
            updated_at: nowIso,
            updated_by_device: meta.device_label,
            deleted_at: conflict.local_deleted ? conflict.local_record.deleted_at : null,
          };
          await table.put(restoredRecord);
          await this.db.local_outbox.put({
            entity_id: conflict.entity_id,
            entity_type: conflict.entity_type,
            base_version: Number(conflict.server_record.version ?? 1),
            payload: restoredRecord,
            deleted: conflict.local_deleted,
            queued_at: nowIso,
          });
        }

        await this.db.local_conflicts.delete(conflictId);
      },
    );

    this.notify();
    await this.syncNow();
  }

  async syncNow(): Promise<SyncStateSummary> {
    if (this.activeSync) {
      this.resyncRequested = true;
      await this.activeSync;
      return this.syncNow();
    }

    const runner = (async (): Promise<SyncStateSummary> => {
      let summary = await this.runSyncCycle();
      while (this.resyncRequested) {
        this.resyncRequested = false;
        summary = await this.runSyncCycle();
      }
      return summary;
    })();

    this.activeSync = runner;
    try {
      return await runner;
    } finally {
      this.activeSync = null;
      this.resyncRequested = false;
    }
  }

  private async runSyncCycle(): Promise<SyncStateSummary> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.lastNasUnreachable = false;
      this.notify();
      return this.getSyncState();
    }

    const meta = await this.ensureMeta();
    const orderMap = new Map<SyncEntityType, number>(
      ENTITY_SYNC_ORDER.map((type, idx) => [type, idx]),
    );

    try {
      // Phase 1 : Push ordonné des entités
      const outbox = (await this.db.local_outbox.toArray()).sort(
        (a, b) =>
          (orderMap.get(a.entity_type) ?? 99) - (orderMap.get(b.entity_type) ?? 99) ||
          a.queued_at.localeCompare(b.queued_at),
      );

      if (outbox.length > 0) {
        const mutations: SyncMutation[] = outbox.map((entry) => ({
          entity_type: entry.entity_type,
          entity_id: entry.entity_id,
          base_version: entry.base_version,
          payload: entry.payload,
          device_label: meta.device_label,
          deleted: entry.deleted,
        }));

        const pushResponse = await this.fetchWithTimeout('/api/sync/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mutations }),
        });

        if (!pushResponse.ok) {
          throw new Error(`HTTP ${pushResponse.status} lors du push`);
        }

        const pushJson = (await pushResponse.json()) as SyncPushResponse;
        await this.applyPushResults(pushJson);
      }

      // Phase 2 : Traitement idempotent de local_blob_outbox
      await this.processBlobOutbox();

      // Phase 3 : Pull incrémental + mise à jour curseur dans UNE seule transaction IndexedDB
      const currentMeta = await this.ensureMeta();
      const changesResponse = await this.fetchWithTimeout(
        `/api/sync/changes?since=${currentMeta.last_server_seq}`,
      );
      if (!changesResponse.ok) {
        throw new Error(`HTTP ${changesResponse.status} lors du pull`);
      }

      const changesJson = (await changesResponse.json()) as SyncChangesResponse;
      await this.applyIncrementalChanges(changesJson);

      this.lastNasUnreachable = false;
    } catch {
      this.lastNasUnreachable = true;
    }

    this.notify();
    return this.getSyncState();
  }

  private async applyPushResults(pushJson: SyncPushResponse): Promise<void> {
    const allTables = ENTITY_SYNC_ORDER.map((type) => this.getEntityTable(type));

    await this.db.transaction(
      'rw',
      [...allTables, this.db.local_outbox, this.db.local_conflicts],
      async () => {
        for (const result of pushJson.results) {
          if (result.status === 'APPLIED') {
            await this.db.local_outbox.delete(result.entity_id);
            await this.getEntityTable(result.entity_type).put(result.record);
          } else if (result.status === 'CONFLICT') {
            await this.db.local_outbox.delete(result.entity_id);
            const localRecord =
              (await this.getEntityTable(result.entity_type).get(result.entity_id)) ?? {};
            await this.db.local_conflicts.put({
              id: result.entity_id,
              entity_type: result.entity_type,
              entity_id: result.entity_id,
              local_record: localRecord,
              server_record: result.server_record,
              local_deleted: localRecord.deleted_at !== null && localRecord.deleted_at !== undefined,
              server_deleted:
                result.server_record.deleted_at !== null &&
                result.server_record.deleted_at !== undefined,
              server_device: String(result.server_record.updated_by_device ?? 'NAS'),
              detected_at: new Date().toISOString(),
            });
          }
          // DEFERRED_PARENT_CONFLICT reste dans local_outbox
        }
      },
    );
  }

  private async processBlobOutbox(): Promise<void> {
    const [blobQueue, remainingOutbox, conflicts] = await Promise.all([
      this.db.local_blob_outbox.orderBy('queued_at').toArray(),
      this.db.local_outbox.toArray(),
      this.db.local_conflicts.toArray(),
    ]);

    const blockedIds = new Set([
      ...remainingOutbox.map((item) => item.entity_id),
      ...conflicts.map((item) => item.entity_id),
    ]);

    for (const item of blobQueue) {
      if (item.action === 'upload') {
        if (blockedIds.has(item.trip_id) || blockedIds.has(item.entity_id)) {
          continue;
        }
        const blobRecord = await this.db.local_blobs.get(item.attachment_id);
        if (!blobRecord) {
          await this.db.local_blob_outbox.delete(item.attachment_id);
          continue;
        }

        const formData = new FormData();
        formData.append('entity_type', item.entity_type);
        formData.append('entity_id', item.entity_id);
        formData.append('filename', item.filename);
        formData.append('mime_type', item.mime_type);
        formData.append('sha256', item.sha256);
        const uploadBlob = bytesToBlob(blobRecord.bytes, item.mime_type);
        formData.append('file', uploadBlob, item.filename);

        const res = await this.fetchWithTimeout(
          `/api/trips/${item.trip_id}/attachments/${item.attachment_id}`,
          {
            method: 'PUT',
            body: formData,
          },
          this.binaryTimeoutMs,
        );
        if (res.ok) {
          const savedAtt = (await res.json()) as Attachment;
          await this.db.attachments.put(savedAtt);
          await this.db.local_blob_outbox.delete(item.attachment_id);
        } else if (res.status === 400 || res.status === 404 || res.status === 409 || res.status === 413) {
          await this.db.transaction(
            'rw',
            [this.db.attachments, this.db.local_blobs, this.db.local_blob_outbox],
            async () => {
              await this.db.local_blob_outbox.delete(item.attachment_id);
              await this.db.attachments.delete(item.attachment_id);
              await this.db.local_blobs.delete(item.attachment_id);
            },
          );
        } else {
          throw new Error(`HTTP ${res.status} lors de l'upload de pièce jointe`);
        }
      } else {
        const res = await this.fetchWithTimeout(
          `/api/attachments/${item.attachment_id}`,
          {
            method: 'DELETE',
          },
          this.binaryTimeoutMs,
        );
        if (res.ok) {
          await this.db.local_blob_outbox.delete(item.attachment_id);
        } else {
          throw new Error(`HTTP ${res.status} lors de la suppression de pièce jointe`);
        }
      }
    }
  }

  private async applyIncrementalChanges(changesJson: SyncChangesResponse): Promise<void> {
    await this.db.transaction(
      'rw',
      [
        this.db.trips,
        this.db.accommodations,
        this.db.accommodation_legs,
        this.db.bookings,
        this.db.places_activities,
        this.db.budget_items,
        this.db.attachments,
        this.db.local_outbox,
        this.db.local_blob_outbox,
        this.db.local_conflicts,
        this.db.sync_state,
      ],
      async () => {
        const [outboxRows, conflictRows, blobOutboxRows, meta] = await Promise.all([
          this.db.local_outbox.toArray(),
          this.db.local_conflicts.toArray(),
          this.db.local_blob_outbox.toArray(),
          this.db.sync_state.get('meta'),
        ]);

        const protectedEntityIds = new Set([
          ...outboxRows.map((o) => o.entity_id),
          ...conflictRows.map((c) => c.entity_id),
        ]);
        const protectedBlobIds = new Set(blobOutboxRows.map((b) => b.attachment_id));

        const mergeTable = async <T extends { id: string }>(
          table: Table<T, string>,
          rows: readonly T[],
        ) => {
          for (const row of rows) {
            if (!protectedEntityIds.has(row.id)) {
              await table.put(row);
            }
          }
        };

        await mergeTable(this.db.trips, changesJson.changes.trips);
        await mergeTable(this.db.accommodations, changesJson.changes.accommodations);
        await mergeTable(this.db.accommodation_legs, changesJson.changes.accommodation_legs);
        await mergeTable(this.db.bookings, changesJson.changes.bookings);
        await mergeTable(this.db.places_activities, changesJson.changes.places_activities);
        await mergeTable(this.db.budget_items, changesJson.changes.budget_items);

        for (const att of changesJson.changes.attachments) {
          if (!protectedBlobIds.has(att.id)) {
            await this.db.attachments.put(att);
          }
        }

        await this.db.sync_state.put({
          key: 'meta',
          last_server_seq: changesJson.latest_server_seq,
          device_label: meta?.device_label ?? this.defaultDeviceLabel,
          last_synced_at: new Date().toISOString(),
        });
      },
    );
  }
}
