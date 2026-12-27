import type {
  Accommodation,
  AccommodationLeg,
  Attachment,
  AttachmentMimeType,
  BlobOutboxAction,
  Booking,
  BudgetItem,
  LinkableEntityType,
  PlaceActivity,
  SyncEntityType,
  Trip,
} from '@carnet-de-route/shared';
import Dexie, { type Table } from 'dexie';
import type { SyncConflictItem } from './repository.js';

export interface LocalOutboxEntry {
  entity_id: string;
  entity_type: SyncEntityType;
  base_version: number;
  payload: Record<string, unknown>;
  deleted: boolean;
  queued_at: string;
}

export interface LocalBlobOutboxEntry {
  attachment_id: string;
  trip_id: string;
  entity_type: LinkableEntityType;
  entity_id: string;
  filename: string;
  mime_type: AttachmentMimeType;
  sha256: string;
  action: BlobOutboxAction;
  queued_at: string;
}

export interface LocalBlobRecord {
  attachment_id: string;
  trip_id: string;
  bytes: Uint8Array;
  mime_type: AttachmentMimeType;
  size_bytes: number;
  cached_at: string;
}

export interface SyncStateMetaRecord {
  key: 'meta';
  last_server_seq: number;
  device_label: string;
  last_synced_at: string | null;
}

export class CarnetDeRouteDb extends Dexie {
  trips!: Table<Trip, string>;
  accommodations!: Table<Accommodation, string>;
  accommodation_legs!: Table<AccommodationLeg, string>;
  bookings!: Table<Booking, string>;
  places_activities!: Table<PlaceActivity, string>;
  budget_items!: Table<BudgetItem, string>;
  attachments!: Table<Attachment, string>;
  local_outbox!: Table<LocalOutboxEntry, string>;
  local_blob_outbox!: Table<LocalBlobOutboxEntry, string>;
  local_blobs!: Table<LocalBlobRecord, string>;
  local_conflicts!: Table<SyncConflictItem, string>;
  sync_state!: Table<SyncStateMetaRecord, string>;

  constructor(name = 'carnet-de-route-db') {
    super(name);
    this.version(1).stores({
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
  }
}
