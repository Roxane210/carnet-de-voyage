import { z } from 'zod';

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export const ALLOWED_ATTACHMENT_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const BOOKING_TYPES = [
  'flight',
  'train',
  'car_rental',
  'other_rental',
  'ticket',
] as const;

export const TRANSPORT_MODES = [
  'car',
  'train',
  'flight',
  'ferry',
  'bus',
  'walk',
] as const;

export const BUDGET_CATEGORIES = [
  'accommodation',
  'transport',
  'rental',
  'food',
  'activity',
  'other',
] as const;

export const PLACE_CATEGORIES = [
  'sight',
  'show',
  'restaurant',
  'activity',
  'note',
  'other',
] as const;

export const PLACE_STATUSES = ['planned', 'confirmed', 'idea', 'done', 'cancelled'] as const;

export const ACCOMMODATION_TYPES = [
  'hotel',
  'airbnb',
  'family',
  'camping',
  'other',
] as const;

export const RESERVATION_STATUSES = ['confirmed', 'planned', 'cancelled'] as const;

export const SYNC_ENTITY_TYPES = [
  'trips',
  'accommodations',
  'bookings',
  'places_activities',
  'accommodation_legs',
  'budget_items',
] as const;

export const LINKABLE_ENTITY_TYPES = [
  'accommodations',
  'bookings',
  'places_activities',
  'accommodation_legs',
  'trips',
] as const;

export const BookingTypeSchema = z.enum(BOOKING_TYPES);
export const TransportModeSchema = z.enum(TRANSPORT_MODES);
export const BudgetCategorySchema = z.enum(BUDGET_CATEGORIES);
export const PlaceCategorySchema = z.enum(PLACE_CATEGORIES);
export const PlaceStatusSchema = z.enum(PLACE_STATUSES);
export const AccommodationTypeSchema = z.enum(ACCOMMODATION_TYPES);
export const ReservationStatusSchema = z.enum(RESERVATION_STATUSES);
export const AttachmentMimeTypeSchema = z.enum(ALLOWED_ATTACHMENT_MIMES);
export const SyncEntityTypeSchema = z.enum(SYNC_ENTITY_TYPES);
export const LinkableEntityTypeSchema = z.enum(LINKABLE_ENTITY_TYPES);

export type BookingType = z.infer<typeof BookingTypeSchema>;
export type TransportMode = z.infer<typeof TransportModeSchema>;
export type BudgetCategory = z.infer<typeof BudgetCategorySchema>;
export type PlaceCategory = z.infer<typeof PlaceCategorySchema>;
export type PlaceStatus = z.infer<typeof PlaceStatusSchema>;
export type AccommodationType = z.infer<typeof AccommodationTypeSchema>;
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;
export type AttachmentMimeType = z.infer<typeof AttachmentMimeTypeSchema>;
export type SyncEntityType = z.infer<typeof SyncEntityTypeSchema>;
export type LinkableEntityType = z.infer<typeof LinkableEntityTypeSchema>;

export const UuidSchema = z.string().uuid();
export const LocalDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format de date locale attendu : YYYY-MM-DD');
export const LocalTimeSchema = z
  .string()
  .regex(/^\d{2}:\d{2}$/, 'Format heure locale attendu : HH:mm');
export const LocalDateTimeSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
    'Format date-heure locale attendu : YYYY-MM-DDTHH:mm',
  );
export const IsoUtcTimestampSchema = z.string().datetime();

export const SyncMetadataSchema = z.object({
  id: UuidSchema,
  version: z.number().int().min(1),
  server_seq: z.number().int().min(0),
  updated_at: IsoUtcTimestampSchema,
  updated_by_device: z.string().min(1),
  deleted_at: IsoUtcTimestampSchema.nullable(),
});

export type SyncMetadata = z.infer<typeof SyncMetadataSchema>;

export const TripSchema = SyncMetadataSchema.extend({
  title: z.string().min(1),
  start_date: LocalDateSchema,
  end_date: LocalDateSchema,
  notes: z.string().nullable(),
  day_cities: z.record(LocalDateSchema, z.string()).default({}),
});

export type Trip = z.infer<typeof TripSchema>;

export const AccommodationSchema = SyncMetadataSchema.extend({
  trip_id: UuidSchema,
  name: z.string().min(1),
  city: z.string().nullable().default(null),
  accommodation_type: AccommodationTypeSchema.default('hotel'),
  status: ReservationStatusSchema.default('confirmed'),
  address: z.string().nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  maps_url: z.string().nullable(),
  check_in_date: LocalDateSchema,
  check_in_time: LocalTimeSchema.nullable(),
  check_out_date: LocalDateSchema,
  check_out_time: LocalTimeSchema.nullable(),
  booking_ref: z.string().nullable(),
  provider: z.string().nullable(),
  phone: z.string().nullable(),
  notes: z.string().nullable(),
  sort_order: z.number().int().min(0),
});

export type Accommodation = z.infer<typeof AccommodationSchema>;

export const AccommodationLegSchema = SyncMetadataSchema.extend({
  trip_id: UuidSchema,
  from_accommodation_id: UuidSchema,
  to_accommodation_id: UuidSchema,
  travel_date: LocalDateSchema,
  transport_mode: TransportModeSchema,
  distance_km: z.number().min(0).nullable(),
  duration_minutes: z.number().int().min(0).nullable(),
  maps_directions_url: z.string().nullable(),
  notes: z.string().nullable(),
});

export type AccommodationLeg = z.infer<typeof AccommodationLegSchema>;

export const BookingSchema = SyncMetadataSchema.extend({
  trip_id: UuidSchema,
  type: BookingTypeSchema,
  status: ReservationStatusSchema.default('confirmed'),
  title: z.string().min(1),
  provider: z.string().nullable(),
  booking_ref: z.string().nullable(),
  start_local_datetime: LocalDateTimeSchema,
  start_timezone: z.string().nullable(),
  end_local_datetime: LocalDateTimeSchema.nullable(),
  end_timezone: z.string().nullable(),
  departure_location: z.string().nullable(),
  arrival_location: z.string().nullable(),
  address: z.string().nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  maps_url: z.string().nullable(),
  notes: z.string().nullable(),
});

export type Booking = z.infer<typeof BookingSchema>;

export const PlaceActivitySchema = SyncMetadataSchema.extend({
  trip_id: UuidSchema,
  day_date: LocalDateSchema.nullable(),
  start_local_time: LocalTimeSchema.nullable(),
  title: z.string().min(1),
  category: PlaceCategorySchema,
  description: z.string().nullable(),
  address: z.string().nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  maps_url: z.string().nullable(),
  status: PlaceStatusSchema,
  booking_ref: z.string().nullable().default(null),
  provider: z.string().nullable().default(null),
  sort_order: z.number().int().min(0).default(0),
  notes: z.string().nullable(),
});

export type PlaceActivity = z.infer<typeof PlaceActivitySchema>;

export const BudgetItemSchema = SyncMetadataSchema.extend({
  trip_id: UuidSchema,
  category: BudgetCategorySchema,
  label: z.string().min(1),
  planned_eur_cents: z.number().int().min(0),
  actual_eur_cents: z.number().int().min(0),
  expense_date: LocalDateSchema.nullable(),
  linked_entity_type: LinkableEntityTypeSchema.nullable(),
  linked_entity_id: UuidSchema.nullable(),
  notes: z.string().nullable(),
});

export type BudgetItem = z.infer<typeof BudgetItemSchema>;

export const AttachmentSchema = z.object({
  id: UuidSchema,
  trip_id: UuidSchema,
  entity_type: LinkableEntityTypeSchema,
  entity_id: UuidSchema,
  filename: z.string().min(1),
  mime_type: AttachmentMimeTypeSchema,
  size_bytes: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i, 'Empreinte SHA-256 invalide'),
  storage_path: z.string().min(1),
  server_seq: z.number().int().min(0),
  created_at: IsoUtcTimestampSchema,
  deleted_at: IsoUtcTimestampSchema.nullable(),
});

export type Attachment = z.infer<typeof AttachmentSchema>;
