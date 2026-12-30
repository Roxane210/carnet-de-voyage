import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type SqliteDb } from '../src/db/database.js';
import { createTripExportArchive } from '../src/services/export-service.js';
import {
  getChangesSince,
  pushMutations,
  SyncValidationError,
} from '../src/services/sync-service.js';

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const ACC_1_ID = '22222222-2222-4222-8222-222222222221';
const ACC_2_ID = '22222222-2222-4222-8222-222222222222';
const LEG_ID = '33333333-3333-4333-8333-333333333331';
const PLACE_ID = '44444444-4444-4444-8444-444444444441';

const tempDirs: string[] = [];
const dbs: SqliteDb[] = [];

function setupTestDb(): SqliteDb {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdr-sync-test-'));
  tempDirs.push(dir);
  const db = openDatabase(path.join(dir, 'voyage.db'), dir);
  dbs.push(db);
  return db;
}

afterEach(() => {
  while (dbs.length > 0) {
    dbs.pop()?.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('sync-service', () => {
  it('ordonne automatiquement parents -> enfants et retourne les changements incrémentaux', () => {
    const db = setupTestDb();

    // Envoi volontaire de l'enfant avant le parent
    const pushRes = pushMutations(db, [
      {
        entity_type: 'accommodations',
        entity_id: ACC_1_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          name: 'Hôtel Milan',
          address: 'Via Solferino',
          lat: 45.47,
          lng: 9.18,
          maps_url: null,
          check_in_date: '2026-07-10',
          check_in_time: '15:00',
          check_out_date: '2026-07-12',
          check_out_time: '10:00',
          booking_ref: 'REF-1',
          provider: 'Booking',
          phone: null,
          notes: null,
          sort_order: 0,
        },
      },
      {
        entity_type: 'trips',
        entity_id: TRIP_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          title: 'Italie du Nord',
          start_date: '2026-07-10',
          end_date: '2026-07-15',
          notes: null,
        },
      },
    ]);

    expect(pushRes.results).toHaveLength(2);
    expect(pushRes.results.every((r) => r.status === 'APPLIED')).toBe(true);
    expect(pushRes.latest_server_seq).toBe(2);

    const changesAll = getChangesSince(db, 0);
    expect(changesAll.changes.trips).toHaveLength(1);
    expect(changesAll.changes.accommodations).toHaveLength(1);
    expect(changesAll.latest_server_seq).toBe(2);

    const changesDelta = getChangesSince(db, 2);
    expect(changesDelta.changes.trips).toHaveLength(0);
    expect(changesDelta.changes.accommodations).toHaveLength(0);
  });

  it('applique les mutations valides sans rollback global lors d’un conflit et reporte les enfants dépendants', () => {
    const db = setupTestDb();

    // Création initiale depuis PC (version 1)
    pushMutations(db, [
      {
        entity_type: 'trips',
        entity_id: TRIP_ID,
        base_version: 0,
        device_label: 'PC',
        payload: { title: 'Voyage v1', start_date: '2026-07-10', end_date: '2026-07-15', notes: null },
      },
      {
        entity_type: 'accommodations',
        entity_id: ACC_1_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          name: 'Hôtel 1',
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          check_in_date: '2026-07-10',
          check_in_time: null,
          check_out_date: '2026-07-12',
          check_out_time: null,
          booking_ref: null,
          provider: null,
          phone: null,
          notes: null,
          sort_order: 0,
        },
      },
      {
        entity_type: 'accommodations',
        entity_id: ACC_2_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          name: 'Hôtel 2',
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          check_in_date: '2026-07-12',
          check_in_time: null,
          check_out_date: '2026-07-15',
          check_out_time: null,
          booking_ref: null,
          provider: null,
          phone: null,
          notes: null,
          sort_order: 1,
        },
      },
    ]);

    // Tablette modifie ACC_1 (passe en version 2)
    pushMutations(db, [
      {
        entity_type: 'accommodations',
        entity_id: ACC_1_ID,
        base_version: 1,
        device_label: 'Tablette',
        payload: { name: 'Hôtel 1 (modifié Tablette)' },
      },
    ]);

    // Pixel 8 envoie en même temps :
    // 1) une modification conflictuelle sur ACC_1 (base_version=1)
    // 2) un trajet enfant dépendant de ACC_1 -> doit recevoir DEFERRED_PARENT_CONFLICT
    // 3) une nouvelle activité valide sur TRIP_ID -> doit être APPLIED (pas de rollback global)
    const batchRes = pushMutations(db, [
      {
        entity_type: 'accommodations',
        entity_id: ACC_1_ID,
        base_version: 1,
        device_label: 'Pixel 8',
        payload: { name: 'Hôtel 1 (modifié Pixel 8)' },
      },
      {
        entity_type: 'accommodation_legs',
        entity_id: LEG_ID,
        base_version: 0,
        device_label: 'Pixel 8',
        payload: {
          trip_id: TRIP_ID,
          from_accommodation_id: ACC_1_ID,
          to_accommodation_id: ACC_2_ID,
          travel_date: '2026-07-12',
          transport_mode: 'car',
          distance_km: 80,
          duration_minutes: 60,
          maps_directions_url: null,
          notes: null,
        },
      },
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 0,
        device_label: 'Pixel 8',
        payload: {
          trip_id: TRIP_ID,
          day_date: '2026-07-10',
          start_local_time: '18:00',
          title: 'Dîner valide',
          category: 'restaurant',
          description: null,
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          status: 'planned',
          notes: null,
        },
      },
    ]);

    const conflictItem = batchRes.results.find((r) => r.entity_id === ACC_1_ID);
    const deferredItem = batchRes.results.find((r) => r.entity_id === LEG_ID);
    const appliedItem = batchRes.results.find((r) => r.entity_id === PLACE_ID);

    expect(conflictItem?.status).toBe('CONFLICT');
    expect(deferredItem).toEqual({
      entity_type: 'accommodation_legs',
      entity_id: LEG_ID,
      status: 'DEFERRED_PARENT_CONFLICT',
      parent_entity_id: ACC_1_ID,
    });
    expect(appliedItem?.status).toBe('APPLIED');
  });

  it('détecte les conflits suppression vs modification et permet la restauration', () => {
    const db = setupTestDb();

    pushMutations(db, [
      {
        entity_type: 'trips',
        entity_id: TRIP_ID,
        base_version: 0,
        device_label: 'PC',
        payload: { title: 'Voyage', start_date: '2026-07-10', end_date: '2026-07-15', notes: null },
      },
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          day_date: '2026-07-10',
          start_local_time: '16:00',
          title: 'Duomo',
          category: 'sight',
          description: null,
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          status: 'planned',
          notes: null,
        },
      },
    ]);

    // Tablette supprime l'activité (version -> 2, deleted_at != null)
    const delRes = pushMutations(db, [
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 1,
        device_label: 'Tablette',
        payload: {},
        deleted: true,
      },
    ]);
    expect(delRes.results[0]?.status).toBe('APPLIED');

    // Pixel 8 tente une modification sur base_version=1 -> CONFLICT avec server_record supprimé
    const conflictRes = pushMutations(db, [
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 1,
        device_label: 'Pixel 8',
        payload: { start_local_time: '17:00' },
      },
    ]);
    expect(conflictRes.results[0]?.status).toBe('CONFLICT');
    if (conflictRes.results[0]?.status === 'CONFLICT') {
      expect(conflictRes.results[0].server_record.deleted_at).not.toBeNull();
    }

    // Arbitrage : restaurer et garder la version Pixel 8 (base_version=2, deleted=false)
    const restoreRes = pushMutations(db, [
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 2,
        device_label: 'Pixel 8',
        payload: { start_local_time: '17:00' },
        deleted: false,
      },
    ]);
    expect(restoreRes.results[0]?.status).toBe('APPLIED');
    if (restoreRes.results[0]?.status === 'APPLIED') {
      expect(restoreRes.results[0].record.deleted_at).toBeNull();
      expect(restoreRes.results[0].record.start_local_time).toBe('17:00');
      expect(restoreRes.results[0].version).toBe(3);
    }
  });

  it('rejette un payload invalide et signale un conflit si base_version > 0 sur entité inexistante', () => {
    const db = setupTestDb();

    const missingConflict = pushMutations(db, [
      {
        entity_type: 'trips',
        entity_id: TRIP_ID,
        base_version: 2,
        device_label: 'Pixel 8',
        payload: { title: 'Inexistant' },
      },
    ]);
    expect(missingConflict.results[0]?.status).toBe('CONFLICT');

    expect(() =>
      pushMutations(db, [
        {
          entity_type: 'trips',
          entity_id: TRIP_ID,
          base_version: 0,
          device_label: 'Pixel 8',
          payload: { title: '', start_date: 'bad-date', end_date: '2026-07-15' },
        },
      ]),
    ).toThrow(SyncValidationError);

    // Création valide puis mise à jour invalide + budget lié à un parent en conflit
    pushMutations(db, [
      {
        entity_type: 'trips',
        entity_id: TRIP_ID,
        base_version: 0,
        device_label: 'PC',
        payload: { title: 'Valide', start_date: '2026-07-10', end_date: '2026-07-15', notes: null },
      },
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          day_date: '2026-07-10',
          start_local_time: '10:00',
          title: 'Musée',
          category: 'sight',
          description: null,
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          status: 'planned',
          notes: null,
        },
      },
    ]);

    expect(() =>
      pushMutations(db, [
        {
          entity_type: 'trips',
          entity_id: TRIP_ID,
          base_version: 1,
          device_label: 'PC',
          payload: { start_date: 'invalide' },
        },
      ]),
    ).toThrow(SyncValidationError);

    // Conflit sur PLACE_ID (version 1 -> 2 côté PC, puis Pixel 8 pousse base_version=1 + budget lié)
    pushMutations(db, [
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 1,
        device_label: 'PC',
        payload: { title: 'Musée v2' },
      },
    ]);
    const BUDGET_ID = '55555555-5555-4555-8555-555555555501';
    const deferredBudgetRes = pushMutations(db, [
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 1,
        device_label: 'Pixel 8',
        payload: { title: 'Musée Pixel' },
      },
      {
        entity_type: 'budget_items',
        entity_id: BUDGET_ID,
        base_version: 0,
        device_label: 'Pixel 8',
        payload: {
          trip_id: TRIP_ID,
          category: 'activity',
          label: 'Billet',
          planned_eur_cents: 1500,
          actual_eur_cents: 1500,
          expense_date: '2026-07-10',
          linked_entity_type: 'places_activities',
          linked_entity_id: PLACE_ID,
          notes: null,
        },
      },
    ]);
    expect(deferredBudgetRes.results[1]?.status).toBe('DEFERRED_PARENT_CONFLICT');
    expect(getChangesSince(db, -5).changes.trips).toHaveLength(1);
  });

  it('synchronise day_cities, city, accommodation_type, status annulé et sort_order', () => {
    const db = setupTestDb();

    const pushRes = pushMutations(db, [
      {
        entity_type: 'trips',
        entity_id: TRIP_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          title: 'Italie v1.1',
          start_date: '2026-07-10',
          end_date: '2026-07-13',
          notes: null,
          day_cities: { '2026-07-10': 'Milan', '2026-07-11': 'Côme' },
        },
      },
      {
        entity_type: 'accommodations',
        entity_id: ACC_1_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          name: 'Appartement Côme',
          city: 'Côme',
          accommodation_type: 'airbnb',
          status: 'planned',
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          check_in_date: '2026-07-11',
          check_in_time: '15:00',
          check_out_date: '2026-07-13',
          check_out_time: '10:00',
          booking_ref: null,
          provider: 'Airbnb',
          phone: null,
          notes: null,
          sort_order: 0,
        },
      },
    ]);

    expect(pushRes.results.every((r) => r.status === 'APPLIED')).toBe(true);
    const changes = getChangesSince(db, 0);
    expect(changes.changes.trips[0]?.day_cities).toEqual({
      '2026-07-10': 'Milan',
      '2026-07-11': 'Côme',
    });
    expect(changes.changes.accommodations[0]?.city).toBe('Côme');
    expect(changes.changes.accommodations[0]?.accommodation_type).toBe('airbnb');
    expect(changes.changes.accommodations[0]?.status).toBe('planned');
  });

  it('migre automatiquement une base v1.0 vers v1.1 avec sauvegarde VACUUM INTO et exporte day_cities en objet', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdr-mig-v10-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'voyage.db');

    // Construire une base strictement v1.0 (sans les colonnes 002_v1_1_planning)
    const legacyDb = new Database(dbPath);
    legacyDb.exec(`
      CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
      CREATE TABLE sync_meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
      INSERT INTO sync_meta (key, value) VALUES ('server_seq', 1);
      INSERT INTO schema_migrations (id, applied_at) VALUES ('001_initial', '2026-12-27T00:00:00.000Z');
      CREATE TABLE trips (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, title TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, notes TEXT);
      CREATE TABLE accommodations (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, name TEXT NOT NULL, address TEXT, lat REAL, lng REAL, maps_url TEXT, check_in_date TEXT NOT NULL, check_in_time TEXT, check_out_date TEXT NOT NULL, check_out_time TEXT, booking_ref TEXT, provider TEXT, phone TEXT, notes TEXT, sort_order INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE accommodation_legs (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, from_accommodation_id TEXT NOT NULL, to_accommodation_id TEXT NOT NULL, travel_date TEXT NOT NULL, transport_mode TEXT NOT NULL, distance_km REAL, duration_minutes INTEGER, maps_directions_url TEXT, notes TEXT);
      CREATE TABLE bookings (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL, provider TEXT, booking_ref TEXT, start_local_datetime TEXT NOT NULL, start_timezone TEXT, end_local_datetime TEXT, end_timezone TEXT, departure_location TEXT, arrival_location TEXT, address TEXT, lat REAL, lng REAL, maps_url TEXT, notes TEXT);
      CREATE TABLE places_activities (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, day_date TEXT, start_local_time TEXT, title TEXT NOT NULL, category TEXT NOT NULL, description TEXT, address TEXT, lat REAL, lng REAL, maps_url TEXT, status TEXT NOT NULL, notes TEXT);
      CREATE TABLE budget_items (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, category TEXT NOT NULL, label TEXT NOT NULL, planned_eur_cents INTEGER NOT NULL DEFAULT 0, actual_eur_cents INTEGER NOT NULL DEFAULT 0, expense_date TEXT, linked_entity_type TEXT, linked_entity_id TEXT, notes TEXT);
      CREATE TABLE attachments (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, storage_path TEXT NOT NULL, server_seq INTEGER NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT);
      INSERT INTO trips VALUES ('${TRIP_ID}', 1, 1, '2026-12-27T10:00:00.000Z', 'PC', NULL, 'Voyage Legacy', '2026-07-10', '2026-07-12', NULL);
    `);
    legacyDb.close();

    // Ouvrir via openDatabase -> doit sauvegarder puis migrer en 002_v1_1_planning
    const migrated = openDatabase(dbPath, dir);
    dbs.push(migrated);

    const backups = fs.readdirSync(path.join(dir, 'backups'));
    expect(backups.some((f) => f.startsWith('pre-migration-002_v1_1_planning-'))).toBe(true);

    const initialChanges = getChangesSince(migrated, 0);
    expect(initialChanges.changes.trips[0]?.day_cities).toEqual({});

    // Mettre à jour day_cities puis vérifier l'export ZIP
    pushMutations(migrated, [
      {
        entity_type: 'trips',
        entity_id: TRIP_ID,
        base_version: 1,
        device_label: 'PC',
        payload: { day_cities: { '2026-07-10': 'Lyon' } },
      },
    ]);

    const { archive } = createTripExportArchive(migrated, dir, TRIP_ID);
    const chunks: Buffer[] = [];
    for await (const chunk of archive) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    const zipBuffer = Buffer.concat(chunks);
    expect(zipBuffer.subarray(0, 2).toString('utf8')).toBe('PK');

    // Vérifier migration 003 et synchronisation de spectacle avec booking_ref + provider
    const has003 = migrated
      .prepare("SELECT id FROM schema_migrations WHERE id = '003_v1_2_place_bookings'")
      .get();
    expect(has003).toBeTruthy();

    const showPush = pushMutations(migrated, [
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          day_date: '2026-07-10',
          start_local_time: '20:30',
          title: 'Concert Symphonique',
          category: 'show',
          description: 'Salle Pleyel',
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          status: 'confirmed',
          booking_ref: 'SHOW-2026',
          provider: 'Billetterie Officielle',
          sort_order: 0,
          notes: null,
        },
      },
    ]);
    expect(showPush.results[0]?.status).toBe('APPLIED');
    const syncedShow = getChangesSince(migrated, 0).changes.places_activities[0];
    expect(syncedShow?.category).toBe('show');
    expect(syncedShow?.booking_ref).toBe('SHOW-2026');
    expect(syncedShow?.provider).toBe('Billetterie Officielle');
    expect(syncedShow?.status).toBe('confirmed');
  });

  it('migre directement une base v1.1 vers v1.2 avec backup pre-migration-003_v1_2_place_bookings', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdr-mig-v11-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'voyage.db');

    const v11Db = new Database(dbPath);
    v11Db.exec(`
      CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
      CREATE TABLE sync_meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
      INSERT INTO sync_meta (key, value) VALUES ('server_seq', 1);
      INSERT INTO schema_migrations (id, applied_at) VALUES ('001_initial', '2026-12-27T00:00:00.000Z');
      INSERT INTO schema_migrations (id, applied_at) VALUES ('002_v1_1_planning', '2026-12-29T00:00:00.000Z');
      CREATE TABLE trips (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, title TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, notes TEXT, day_cities TEXT NOT NULL DEFAULT '{}');
      CREATE TABLE accommodations (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, name TEXT NOT NULL, city TEXT, accommodation_type TEXT NOT NULL DEFAULT 'hotel', status TEXT NOT NULL DEFAULT 'confirmed', address TEXT, lat REAL, lng REAL, maps_url TEXT, check_in_date TEXT NOT NULL, check_in_time TEXT, check_out_date TEXT NOT NULL, check_out_time TEXT, booking_ref TEXT, provider TEXT, phone TEXT, notes TEXT, sort_order INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE accommodation_legs (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, from_accommodation_id TEXT NOT NULL, to_accommodation_id TEXT NOT NULL, travel_date TEXT NOT NULL, transport_mode TEXT NOT NULL, distance_km REAL, duration_minutes INTEGER, maps_directions_url TEXT, notes TEXT);
      CREATE TABLE bookings (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed', title TEXT NOT NULL, provider TEXT, booking_ref TEXT, start_local_datetime TEXT NOT NULL, start_timezone TEXT, end_local_datetime TEXT, end_timezone TEXT, departure_location TEXT, arrival_location TEXT, address TEXT, lat REAL, lng REAL, maps_url TEXT, notes TEXT);
      CREATE TABLE places_activities (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, day_date TEXT, start_local_time TEXT, title TEXT NOT NULL, category TEXT NOT NULL, description TEXT, address TEXT, lat REAL, lng REAL, maps_url TEXT, status TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, notes TEXT);
      CREATE TABLE budget_items (id TEXT PRIMARY KEY, version INTEGER NOT NULL, server_seq INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by_device TEXT NOT NULL, deleted_at TEXT, trip_id TEXT NOT NULL, category TEXT NOT NULL, label TEXT NOT NULL, planned_eur_cents INTEGER NOT NULL DEFAULT 0, actual_eur_cents INTEGER NOT NULL DEFAULT 0, expense_date TEXT, linked_entity_type TEXT, linked_entity_id TEXT, notes TEXT);
      CREATE TABLE attachments (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, storage_path TEXT NOT NULL, server_seq INTEGER NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT);
      INSERT INTO trips VALUES ('${TRIP_ID}', 1, 1, '2026-12-29T10:00:00.000Z', 'PC', NULL, 'Voyage v1.1', '2026-07-10', '2026-07-12', NULL, '{}');
    `);
    v11Db.close();

    const migrated = openDatabase(dbPath, dir);
    dbs.push(migrated);

    const backups = fs.readdirSync(path.join(dir, 'backups'));
    expect(backups.some((f) => f.startsWith('pre-migration-003_v1_2_place_bookings-'))).toBe(true);

    const has003 = migrated
      .prepare("SELECT id FROM schema_migrations WHERE id = '003_v1_2_place_bookings'")
      .get();
    expect(has003).toBeTruthy();

    const res = pushMutations(migrated, [
      {
        entity_type: 'places_activities',
        entity_id: PLACE_ID,
        base_version: 0,
        device_label: 'PC',
        payload: {
          trip_id: TRIP_ID,
          day_date: '2026-07-10',
          start_local_time: '21:00',
          title: 'Spectacle v1.2',
          category: 'show',
          description: null,
          address: null,
          lat: null,
          lng: null,
          maps_url: null,
          status: 'confirmed',
          booking_ref: 'V12-REF',
          provider: 'Billetterie',
          sort_order: 0,
          notes: null,
        },
      },
    ]);
    expect(res.results[0]?.status).toBe('APPLIED');
  });
});
