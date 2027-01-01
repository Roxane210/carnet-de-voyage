import { z } from 'zod';
import {
  AccommodationLegSchema,
  AccommodationSchema,
  AttachmentSchema,
  BookingSchema,
  BudgetItemSchema,
  PlaceActivitySchema,
  SyncEntityTypeSchema,
  TripSchema,
  UuidSchema,
} from './models.js';

export const ENTITY_SYNC_ORDER = [
  'trips',
  'accommodations',
  'bookings',
  'places_activities',
  'accommodation_legs',
  'budget_items',
] as const;

export const ENTITY_SCHEMA_MAP = {
  trips: TripSchema,
  accommodations: AccommodationSchema,
  bookings: BookingSchema,
  places_activities: PlaceActivitySchema,
  accommodation_legs: AccommodationLegSchema,
  budget_items: BudgetItemSchema,
} as const;

export const SyncPushStatusSchema = z.enum([
  'APPLIED',
  'CONFLICT',
  'DEFERRED_PARENT_CONFLICT',
]);

export type SyncPushStatus = z.infer<typeof SyncPushStatusSchema>;

export const SyncMutationSchema = z.object({
  entity_type: SyncEntityTypeSchema,
  entity_id: UuidSchema,
  base_version: z.number().int().min(0),
  payload: z.record(z.string(), z.unknown()),
  device_label: z.string().min(1),
  deleted: z.boolean().optional(),
});

export type SyncMutation = z.infer<typeof SyncMutationSchema>;

export const SyncPushRequestSchema = z.object({
  mutations: z.array(SyncMutationSchema),
});

export type SyncPushRequest = z.infer<typeof SyncPushRequestSchema>;

export const SyncPushAppliedResultSchema = z.object({
  entity_type: SyncEntityTypeSchema,
  entity_id: UuidSchema,
  status: z.literal('APPLIED'),
  version: z.number().int().min(1),
  server_seq: z.number().int().min(0),
  record: z.record(z.string(), z.unknown()),
});

export const SyncPushConflictResultSchema = z.object({
  entity_type: SyncEntityTypeSchema,
  entity_id: UuidSchema,
  status: z.literal('CONFLICT'),
  server_record: z.record(z.string(), z.unknown()),
});

export const SyncPushDeferredResultSchema = z.object({
  entity_type: SyncEntityTypeSchema,
  entity_id: UuidSchema,
  status: z.literal('DEFERRED_PARENT_CONFLICT'),
  parent_entity_id: UuidSchema,
});

export const SyncPushItemResultSchema = z.discriminatedUnion('status', [
  SyncPushAppliedResultSchema,
  SyncPushConflictResultSchema,
  SyncPushDeferredResultSchema,
]);

export type SyncPushItemResult = z.infer<typeof SyncPushItemResultSchema>;

export const SyncPushResponseSchema = z.object({
  results: z.array(SyncPushItemResultSchema),
  latest_server_seq: z.number().int().min(0),
});

export type SyncPushResponse = z.infer<typeof SyncPushResponseSchema>;

export const SyncChangesPayloadSchema = z.object({
  trips: z.array(TripSchema),
  accommodations: z.array(AccommodationSchema),
  accommodation_legs: z.array(AccommodationLegSchema),
  bookings: z.array(BookingSchema),
  places_activities: z.array(PlaceActivitySchema),
  budget_items: z.array(BudgetItemSchema),
  attachments: z.array(AttachmentSchema),
});

export type SyncChangesPayload = z.infer<typeof SyncChangesPayloadSchema>;

export const SyncChangesResponseSchema = z.object({
  changes: SyncChangesPayloadSchema,
  latest_server_seq: z.number().int().min(0),
});

export type SyncChangesResponse = z.infer<typeof SyncChangesResponseSchema>;

export const BlobOutboxActionSchema = z.enum(['upload', 'delete']);
export type BlobOutboxAction = z.infer<typeof BlobOutboxActionSchema>;
