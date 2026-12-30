import type {
  Accommodation,
  AccommodationLeg,
  AccommodationType,
  Attachment,
  AttachmentMimeType,
  Booking,
  BookingType,
  BudgetCategory,
  BudgetItem,
  LinkableEntityType,
  PlaceActivity,
  PlaceCategory,
  PlaceStatus,
  ReservationStatus,
  SyncEntityType,
  TransportMode,
  Trip,
} from '@carnet-de-route/shared';

export type SyncStatusKind =
  | 'synced'
  | 'offline_pending'
  | 'local_nas_unreachable'
  | 'conflict'
  | 'mock';

export interface SyncStateSummary {
  mode: 'mock' | 'sync';
  status: SyncStatusKind;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  deviceLabel: string;
}

export interface TripOfflinePdfState {
  totalAttachments: number;
  cachedAttachments: number;
  missingAttachments: number;
  cachedBytes: number;
  status: 'none' | 'ready' | 'update_required';
}

export interface SyncConflictItem {
  id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  local_record: Record<string, unknown>;
  server_record: Record<string, unknown>;
  local_deleted: boolean;
  server_deleted: boolean;
  server_device: string;
  detected_at: string;
}

export interface TripBundle {
  trip: Trip;
  accommodations: Accommodation[];
  accommodationLegs: AccommodationLeg[];
  bookings: Booking[];
  places: PlaceActivity[];
  budgetItems: BudgetItem[];
  attachments: Attachment[];
}

export interface SaveTripInput {
  id?: string;
  title: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  day_cities?: Record<string, string>;
}

export interface SaveAccommodationInput {
  id?: string;
  trip_id: string;
  name: string;
  city?: string | null;
  accommodation_type?: AccommodationType;
  status?: ReservationStatus;
  address: string | null;
  lat: number | null;
  lng: number | null;
  maps_url: string | null;
  check_in_date: string;
  check_in_time: string | null;
  check_out_date: string;
  check_out_time: string | null;
  booking_ref: string | null;
  provider: string | null;
  phone: string | null;
  notes: string | null;
  sort_order: number;
}

export interface SaveAccommodationLegInput {
  id?: string;
  trip_id: string;
  from_accommodation_id: string;
  to_accommodation_id: string;
  travel_date: string;
  transport_mode: TransportMode;
  distance_km: number | null;
  duration_minutes: number | null;
  maps_directions_url: string | null;
  notes: string | null;
}

export interface SaveBookingInput {
  id?: string;
  trip_id: string;
  type: BookingType;
  status?: ReservationStatus;
  title: string;
  provider: string | null;
  booking_ref: string | null;
  start_local_datetime: string;
  start_timezone: string | null;
  end_local_datetime: string | null;
  end_timezone: string | null;
  departure_location: string | null;
  arrival_location: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  maps_url: string | null;
  notes: string | null;
}

export interface SavePlaceActivityInput {
  id?: string;
  trip_id: string;
  day_date: string | null;
  start_local_time: string | null;
  title: string;
  category: PlaceCategory;
  description: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  maps_url: string | null;
  status: PlaceStatus;
  booking_ref?: string | null;
  provider?: string | null;
  sort_order?: number;
  notes: string | null;
}

export interface SaveBudgetItemInput {
  id?: string;
  trip_id: string;
  category: BudgetCategory;
  label: string;
  planned_eur_cents: number;
  actual_eur_cents: number;
  expense_date: string | null;
  linked_entity_type: LinkableEntityType | null;
  linked_entity_id: string | null;
  notes: string | null;
}

export interface AttachmentUploadInput {
  filename: string;
  mimeType: AttachmentMimeType;
  blob: Blob;
}

export interface DataRepository {
  listTrips(): Promise<Trip[]>;
  getTripBundle(tripId: string): Promise<TripBundle | null>;
  saveTrip(input: SaveTripInput): Promise<Trip>;
  deleteTrip(tripId: string): Promise<void>;

  saveAccommodation(input: SaveAccommodationInput): Promise<Accommodation>;
  deleteAccommodation(id: string): Promise<void>;

  saveAccommodationLeg(input: SaveAccommodationLegInput): Promise<AccommodationLeg>;
  deleteAccommodationLeg(id: string): Promise<void>;

  saveBooking(input: SaveBookingInput): Promise<Booking>;
  deleteBooking(id: string): Promise<void>;

  savePlaceActivity(input: SavePlaceActivityInput): Promise<PlaceActivity>;
  deletePlaceActivity(id: string): Promise<void>;

  saveBudgetItem(input: SaveBudgetItemInput): Promise<BudgetItem>;
  deleteBudgetItem(id: string): Promise<void>;

  addAttachment(
    tripId: string,
    entityType: LinkableEntityType,
    entityId: string,
    file: AttachmentUploadInput,
  ): Promise<Attachment>;
  deleteAttachment(attachmentId: string): Promise<void>;
  getAttachmentBlob(attachmentId: string): Promise<Blob | null>;

  getTripOfflinePdfState(tripId: string): Promise<TripOfflinePdfState>;
  prepareTripOffline(tripId: string): Promise<TripOfflinePdfState>;
  freeTripOfflineStorage(tripId: string): Promise<TripOfflinePdfState>;

  exportTripZip(tripId: string): Promise<{ blob: Blob; filename: string }>;

  getSyncState(): Promise<SyncStateSummary>;
  syncNow(): Promise<SyncStateSummary>;
  getDeviceLabel(): Promise<string>;
  setDeviceLabel(label: string): Promise<void>;

  listConflicts(): Promise<SyncConflictItem[]>;
  resolveConflict(conflictId: string, choice: 'keep_local' | 'keep_server'): Promise<void>;
  simulateConflict?(): Promise<void>;

  subscribe(listener: () => void): () => void;
}
