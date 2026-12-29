import {
  ENTITY_SCHEMA_MAP,
  ENTITY_SYNC_ORDER,
  type Accommodation,
  type AccommodationLeg,
  type Attachment,
  type Booking,
  type BudgetItem,
  type PlaceActivity,
  type SyncChangesResponse,
  type SyncEntityType,
  type SyncMutation,
  type SyncPushItemResult,
  type SyncPushResponse,
  type Trip,
} from '@carnet-de-route/shared';
import { getCurrentServerSeq, nextServerSeq, type SqliteDb } from '../db/database.js';

export class SyncValidationError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'SyncValidationError';
  }
}

const TABLE_COLUMNS: Record<SyncEntityType, readonly string[]> = {
  trips: [
    'id',
    'version',
    'server_seq',
    'updated_at',
    'updated_by_device',
    'deleted_at',
    'title',
    'start_date',
    'end_date',
    'notes',
    'day_cities',
  ],
  accommodations: [
    'id',
    'version',
    'server_seq',
    'updated_at',
    'updated_by_device',
    'deleted_at',
    'trip_id',
    'name',
    'city',
    'accommodation_type',
    'status',
    'address',
    'lat',
    'lng',
    'maps_url',
    'check_in_date',
    'check_in_time',
    'check_out_date',
    'check_out_time',
    'booking_ref',
    'provider',
    'phone',
    'notes',
    'sort_order',
  ],
  bookings: [
    'id',
    'version',
    'server_seq',
    'updated_at',
    'updated_by_device',
    'deleted_at',
    'trip_id',
    'type',
    'status',
    'title',
    'provider',
    'booking_ref',
    'start_local_datetime',
    'start_timezone',
    'end_local_datetime',
    'end_timezone',
    'departure_location',
    'arrival_location',
    'address',
    'lat',
    'lng',
    'maps_url',
    'notes',
  ],
  places_activities: [
    'id',
    'version',
    'server_seq',
    'updated_at',
    'updated_by_device',
    'deleted_at',
    'trip_id',
    'day_date',
    'start_local_time',
    'title',
    'category',
    'description',
    'address',
    'lat',
    'lng',
    'maps_url',
    'status',
    'sort_order',
    'notes',
  ],
  accommodation_legs: [
    'id',
    'version',
    'server_seq',
    'updated_at',
    'updated_by_device',
    'deleted_at',
    'trip_id',
    'from_accommodation_id',
    'to_accommodation_id',
    'travel_date',
    'transport_mode',
    'distance_km',
    'duration_minutes',
    'maps_directions_url',
    'notes',
  ],
  budget_items: [
    'id',
    'version',
    'server_seq',
    'updated_at',
    'updated_by_device',
    'deleted_at',
    'trip_id',
    'category',
    'label',
    'planned_eur_cents',
    'actual_eur_cents',
    'expense_date',
    'linked_entity_type',
    'linked_entity_id',
    'notes',
  ],
};

function getParentReferenceIds(
  entityType: SyncEntityType,
  payload: Record<string, unknown>,
  existing?: Record<string, unknown>,
): string[] {
  const source = existing ? { ...existing, ...payload } : payload;
  const refs: string[] = [];
  if (entityType !== 'trips' && typeof source.trip_id === 'string') {
    refs.push(source.trip_id);
  }
  if (entityType === 'accommodation_legs') {
    if (typeof source.from_accommodation_id === 'string') {
      refs.push(source.from_accommodation_id);
    }
    if (typeof source.to_accommodation_id === 'string') {
      refs.push(source.to_accommodation_id);
    }
  }
  if (entityType === 'budget_items' && typeof source.linked_entity_id === 'string') {
    refs.push(source.linked_entity_id);
  }
  return refs;
}

function serializeColumnValue(table: SyncEntityType, col: string, value: unknown): unknown {
  if (table === 'trips' && col === 'day_cities') {
    return JSON.stringify(value && typeof value === 'object' ? value : {});
  }
  return value === undefined ? null : value;
}

function deserializeRowFromSqlite(
  table: SyncEntityType,
  row: Record<string, unknown>,
): Record<string, unknown> {
  if (table === 'trips') {
    let dayCities: Record<string, string> = {};
    if (typeof row.day_cities === 'string') {
      try {
        const parsed = JSON.parse(row.day_cities) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          dayCities = parsed as Record<string, string>;
        }
      } catch {
        dayCities = {};
      }
    }
    return { ...row, day_cities: dayCities };
  }
  return row;
}

function insertRecord(
  db: SqliteDb,
  table: SyncEntityType,
  record: Record<string, unknown>,
): void {
  const cols = TABLE_COLUMNS[table];
  const placeholders = cols.map(() => '?').join(', ');
  const values = cols.map((c) => serializeColumnValue(table, c, record[c]));
  db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`).run(...values);
}

function updateRecord(
  db: SqliteDb,
  table: SyncEntityType,
  id: string,
  record: Record<string, unknown>,
): void {
  const cols = TABLE_COLUMNS[table].filter((c) => c !== 'id');
  const setClause = cols.map((c) => `${c} = ?`).join(', ');
  const values = cols.map((c) => serializeColumnValue(table, c, record[c]));
  db.prepare(`UPDATE ${table} SET ${setClause} WHERE id = ?`).run(...values, id);
}

function resolveNextDeletedAt(
  mutation: SyncMutation,
  existing: Record<string, unknown> | undefined,
  nowUtc: string,
): string | null {
  if (mutation.deleted === true) {
    return nowUtc;
  }
  if (mutation.deleted === false) {
    return null;
  }
  if ('deleted_at' in mutation.payload) {
    if (mutation.payload.deleted_at === null) {
      return null;
    }
    if (typeof mutation.payload.deleted_at === 'string') {
      return mutation.payload.deleted_at;
    }
  }
  if (existing && typeof existing.deleted_at === 'string') {
    return existing.deleted_at;
  }
  return null;
}

export function pushMutations(db: SqliteDb, mutations: readonly SyncMutation[]): SyncPushResponse {
  const orderMap = new Map<SyncEntityType, number>(
    ENTITY_SYNC_ORDER.map((type, index) => [type, index]),
  );

  const sortedMutations = mutations
    .map((mutation, originalIndex) => ({ mutation, originalIndex }))
    .sort((a, b) => {
      const diff =
        (orderMap.get(a.mutation.entity_type) ?? 99) -
        (orderMap.get(b.mutation.entity_type) ?? 99);
      return diff !== 0 ? diff : a.originalIndex - b.originalIndex;
    });

  const runTransaction = db.transaction((): SyncPushResponse => {
    const nowUtc = new Date().toISOString();
    const rejectedParentIds = new Set<string>();
    const results: SyncPushItemResult[] = [];

    for (const { mutation } of sortedMutations) {
      const { entity_type, entity_id, base_version, payload, device_label } = mutation;
      const rawExisting = db
        .prepare(`SELECT * FROM ${entity_type} WHERE id = ?`)
        .get(entity_id) as Record<string, unknown> | undefined;
      const existing = rawExisting ? deserializeRowFromSqlite(entity_type, rawExisting) : undefined;

      const parentRefs = getParentReferenceIds(entity_type, payload, existing);
      const blockedParent = parentRefs.find((parentId) => rejectedParentIds.has(parentId));
      if (blockedParent) {
        rejectedParentIds.add(entity_id);
        results.push({
          entity_type,
          entity_id,
          status: 'DEFERRED_PARENT_CONFLICT',
          parent_entity_id: blockedParent,
        });
        continue;
      }

      if (!existing) {
        if (base_version !== 0) {
          rejectedParentIds.add(entity_id);
          results.push({
            entity_type,
            entity_id,
            status: 'CONFLICT',
            server_record: {
              id: entity_id,
              version: 1,
              server_seq: getCurrentServerSeq(db),
              updated_at: nowUtc,
              updated_by_device: 'Serveur',
              deleted_at: nowUtc,
            },
          });
          continue;
        }

        const candidate = {
          ...payload,
          id: entity_id,
          version: 1,
          server_seq: 0,
          updated_at: nowUtc,
          updated_by_device: device_label,
          deleted_at: resolveNextDeletedAt(mutation, undefined, nowUtc),
        };

        const parsed = ENTITY_SCHEMA_MAP[entity_type].safeParse(candidate);
        if (!parsed.success) {
          throw new SyncValidationError(
            `Payload invalide pour ${entity_type} (${entity_id}) : ${parsed.error.issues[0]?.message ?? 'erreur schéma'}`,
          );
        }

        const seq = nextServerSeq(db);
        const record = { ...(parsed.data as Record<string, unknown>), server_seq: seq };
        insertRecord(db, entity_type, record);
        results.push({
          entity_type,
          entity_id,
          status: 'APPLIED',
          version: 1,
          server_seq: seq,
          record,
        });
        continue;
      }

      const currentVersion = Number(existing.version);
      if (currentVersion !== base_version) {
        rejectedParentIds.add(entity_id);
        results.push({
          entity_type,
          entity_id,
          status: 'CONFLICT',
          server_record: existing,
        });
        continue;
      }

      const nextVersion = currentVersion + 1;
      const candidate = {
        ...existing,
        ...payload,
        id: entity_id,
        version: nextVersion,
        server_seq: 0,
        updated_at: nowUtc,
        updated_by_device: device_label,
        deleted_at: resolveNextDeletedAt(mutation, existing, nowUtc),
      };

      const parsed = ENTITY_SCHEMA_MAP[entity_type].safeParse(candidate);
      if (!parsed.success) {
        throw new SyncValidationError(
          `Payload invalide pour ${entity_type} (${entity_id}) : ${parsed.error.issues[0]?.message ?? 'erreur schéma'}`,
        );
      }

      const seq = nextServerSeq(db);
      const record = { ...(parsed.data as Record<string, unknown>), server_seq: seq };
      updateRecord(db, entity_type, entity_id, record);
      results.push({
        entity_type,
        entity_id,
        status: 'APPLIED',
        version: nextVersion,
        server_seq: seq,
        record,
      });
    }

    return {
      results,
      latest_server_seq: getCurrentServerSeq(db),
    };
  });

  return runTransaction();
}

export function getChangesSince(db: SqliteDb, sinceSeq: number): SyncChangesResponse {
  const readSnapshot = db.transaction((): SyncChangesResponse => {
    const safeSince = Number.isFinite(sinceSeq) && sinceSeq >= 0 ? Math.floor(sinceSeq) : 0;

    return {
      changes: {
        trips: (
          db
            .prepare('SELECT * FROM trips WHERE server_seq > ? ORDER BY server_seq ASC')
            .all(safeSince) as Record<string, unknown>[]
        ).map((row) => deserializeRowFromSqlite('trips', row) as Trip),
        accommodations: db
          .prepare('SELECT * FROM accommodations WHERE server_seq > ? ORDER BY server_seq ASC')
          .all(safeSince) as Accommodation[],
        accommodation_legs: db
          .prepare('SELECT * FROM accommodation_legs WHERE server_seq > ? ORDER BY server_seq ASC')
          .all(safeSince) as AccommodationLeg[],
        bookings: db
          .prepare('SELECT * FROM bookings WHERE server_seq > ? ORDER BY server_seq ASC')
          .all(safeSince) as Booking[],
        places_activities: db
          .prepare('SELECT * FROM places_activities WHERE server_seq > ? ORDER BY server_seq ASC')
          .all(safeSince) as PlaceActivity[],
        budget_items: db
          .prepare('SELECT * FROM budget_items WHERE server_seq > ? ORDER BY server_seq ASC')
          .all(safeSince) as BudgetItem[],
        attachments: db
          .prepare('SELECT * FROM attachments WHERE server_seq > ? ORDER BY server_seq ASC')
          .all(safeSince) as Attachment[],
      },
      latest_server_seq: getCurrentServerSeq(db),
    };
  });

  return readSnapshot();
}
