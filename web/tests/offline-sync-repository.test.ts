import 'fake-indexeddb/auto';
import {
  ENTITY_SYNC_ORDER,
  type Attachment,
  type SyncChangesResponse,
  type SyncPushRequest,
  type SyncPushResponse,
} from '@carnet-de-route/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CarnetDeRouteDb } from '../src/data/indexeddb.js';
import { OfflineSyncRepository } from '../src/data/offline-sync-repository.js';

function uniqueDbName(): string {
  return `cdr-test-${Math.random().toString(36).slice(2)}`;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OfflineSyncRepository', () => {
  it('démarre en strict local-first et bascule en mode local sur timeout court si Tailscale est coupé', async () => {
    const hangingFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted', 'AbortError'));
        });
      });

    const repo = new OfflineSyncRepository({
      dbName: uniqueDbName(),
      fetchImpl: hangingFetch,
      timeoutMs: 30,
      defaultDeviceLabel: 'Pixel 8',
    });

    const trip = await repo.saveTrip({
      title: 'Bretagne hors-ligne',
      start_date: '2026-08-10',
      end_date: '2026-08-14',
      notes: 'Sans Tailscale',
    });

    // Lecture immédiate depuis IndexedDB malgré le NAS injoignable
    const trips = await repo.listTrips();
    expect(trips).toHaveLength(1);
    expect(trips[0]?.id).toBe(trip.id);

    const state = await repo.syncNow();
    expect(state.mode).toBe('sync');
    expect(state.status).toBe('local_nas_unreachable');
    expect(state.pendingCount).toBe(1);
    expect(await repo.getDeviceLabel()).toBe('Pixel 8');

    await repo.setDeviceLabel('Pixel 8 Pro');
    expect(await repo.getDeviceLabel()).toBe('Pixel 8 Pro');
  });

  it('exécute les 3 phases ordonnées (push parents->enfants, PUT/DELETE Blobs, pull atomique)', async () => {
    const dbName = uniqueDbName();
    const callOrder: string[] = [];
    let pushBody: SyncPushRequest | null = null;
    let serverSeq = 0;
    const storedRecords = new Map<string, Record<string, unknown>>();
    const storedAttachments = new Map<string, Attachment>();
    let failPull = false;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/sync/push')) {
        callOrder.push('push');
        pushBody = JSON.parse(String(init?.body)) as SyncPushRequest;
        const results = pushBody.mutations.map((m) => {
          serverSeq += 1;
          const rec = {
            ...m.payload,
            id: m.entity_id,
            version: m.base_version + 1,
            server_seq: serverSeq,
            deleted_at: m.deleted ? new Date().toISOString() : null,
          };
          storedRecords.set(m.entity_id, rec);
          return {
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            status: 'APPLIED' as const,
            version: m.base_version + 1,
            server_seq: serverSeq,
            record: rec,
          };
        });
        const resp: SyncPushResponse = { results, latest_server_seq: serverSeq };
        return new Response(JSON.stringify(resp), { status: 200 });
      }

      if (url.includes('/api/trips/') && url.includes('/attachments/') && init?.method === 'PUT') {
        callOrder.push('blob_put');
        const attId = url.split('/').pop()!;
        const fd = init.body as FormData;
        serverSeq += 1;
        const att: Attachment = {
          id: attId,
          trip_id: url.split('/')[3]!,
          entity_type: String(fd.get('entity_type')) as Attachment['entity_type'],
          entity_id: String(fd.get('entity_id')),
          filename: String(fd.get('filename')),
          mime_type: String(fd.get('mime_type')) as Attachment['mime_type'],
          size_bytes: 12,
          sha256: String(fd.get('sha256')),
          storage_path: `/data/files/${attId}.pdf`,
          server_seq: serverSeq,
          created_at: new Date().toISOString(),
          deleted_at: null,
        };
        storedAttachments.set(attId, att);
        return new Response(JSON.stringify(att), { status: 201 });
      }

      if (url.includes('/api/attachments/') && init?.method === 'DELETE') {
        callOrder.push('blob_delete');
        return new Response(JSON.stringify({ deleted: true }), { status: 200 });
      }

      if (url.includes('/api/sync/changes')) {
        callOrder.push('pull');
        if (failPull) {
          return new Response('err', { status: 500 });
        }
        const empty: SyncChangesResponse = {
          changes: {
            trips: [],
            accommodations: [],
            accommodation_legs: [],
            bookings: [],
            places_activities: [],
            budget_items: [],
            attachments: Array.from(storedAttachments.values()),
          },
          latest_server_seq: serverSeq,
        };
        return new Response(JSON.stringify(empty), { status: 200 });
      }

      return new Response('not found', { status: 404 });
    };

    const repo = new OfflineSyncRepository({
      dbName,
      fetchImpl: mockFetch,
      timeoutMs: 1000,
    });

    // Mise hors-ligne simulée pour accumuler tout un lot hétérogène avant synchro
    const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const trip = await repo.saveTrip({
      title: 'Alpes',
      start_date: '2026-09-01',
      end_date: '2026-09-04',
      notes: null,
    });
    const acc1 = await repo.saveAccommodation({
      trip_id: trip.id,
      name: 'Chamonix',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-09-01',
      check_in_time: '15:00',
      check_out_date: '2026-09-02',
      check_out_time: '10:00',
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 0,
    });
    const acc2 = await repo.saveAccommodation({
      trip_id: trip.id,
      name: 'Annecy',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-09-02',
      check_in_time: '15:00',
      check_out_date: '2026-09-04',
      check_out_time: '10:00',
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 1,
    });
    await repo.saveAccommodationLeg({
      trip_id: trip.id,
      from_accommodation_id: acc1.id,
      to_accommodation_id: acc2.id,
      travel_date: '2026-09-02',
      transport_mode: 'car',
      distance_km: 98,
      duration_minutes: 75,
      maps_directions_url: null,
      notes: null,
    });
    const booking = await repo.saveBooking({
      trip_id: trip.id,
      type: 'train',
      title: 'TER Alpes',
      provider: 'SNCF',
      booking_ref: 'TER99',
      start_local_datetime: '2026-09-01T09:10',
      start_timezone: 'Europe/Paris',
      end_local_datetime: null,
      end_timezone: null,
      departure_location: 'Lyon',
      arrival_location: 'Chamonix',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      notes: null,
    });
    await repo.savePlaceActivity({
      trip_id: trip.id,
      day_date: '2026-09-01',
      start_local_time: '16:00',
      title: 'Aiguille du Midi',
      category: 'sight',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'planned',
      booking_ref: null,
      provider: null,
      sort_order: 0,
      notes: null,
    });
    await repo.saveBudgetItem({
      trip_id: trip.id,
      category: 'transport',
      label: 'Billets TER',
      planned_eur_cents: 6000,
      actual_eur_cents: 5800,
      expense_date: '2026-09-01',
      linked_entity_type: 'bookings',
      linked_entity_id: booking.id,
      notes: null,
    });

    const att = await repo.addAttachment(trip.id, 'bookings', booking.id, {
      filename: 'billet.pdf',
      mimeType: 'application/pdf',
      blob: new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }),
    });
    // Annule att avant toute synchro -> ne doit jamais être uploadé
    await repo.deleteAttachment(att.id);
    const att2 = await repo.addAttachment(trip.id, 'bookings', booking.id, {
      filename: 'billet2.pdf',
      mimeType: 'application/pdf',
      blob: new Blob(['%PDF-1.4 test2'], { type: 'application/pdf' }),
    });
    expect((await repo.getSyncState()).status).toBe('offline_pending');

    // Passage en ligne avec échec Phase 3 d'abord : last_server_seq ne doit PAS avancer
    onlineSpy.mockReturnValue(true);
    failPull = true;
    const failedState = await repo.syncNow();
    expect(failedState.status).toBe('local_nas_unreachable');

    const dbCheck = new CarnetDeRouteDb(dbName);
    expect((await dbCheck.sync_state.get('meta'))?.last_server_seq).toBe(0);
    dbCheck.close();

    // Reprise réussie (att2 déjà uploadé lors du failedState, donc pull uniquement;
    // ajout d'un 3e document pour vérifier l'ordre blob_put -> pull)
    failPull = false;
    callOrder.length = 0;
    const att3 = await repo.addAttachment(trip.id, 'bookings', booking.id, {
      filename: 'billet3.pdf',
      mimeType: 'application/pdf',
      blob: new Blob(['%PDF-1.4 test3'], { type: 'application/pdf' }),
    });

    const okState = await repo.syncNow();
    expect(okState.status).toBe('synced');
    expect(okState.pendingCount).toBe(0);
    expect(callOrder.slice(0, 2)).toEqual(['blob_put', 'pull']);
    expect(storedAttachments.has(att.id)).toBe(false);
    expect(storedAttachments.has(att2.id)).toBe(true);
    expect(storedAttachments.has(att3.id)).toBe(true);

    // Vérifier l'ordre ENTITY_SYNC_ORDER du premier push
    const sentTypes = pushBody!.mutations.map((m) => m.entity_type);
    const indices = sentTypes.map((t) => ENTITY_SYNC_ORDER.indexOf(t));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));

    // Suppression d'une pièce jointe déjà synchronisée -> action delete en Phase 2
    callOrder.length = 0;
    await repo.deleteAttachment(att2.id);
    await repo.syncNow();
    expect(callOrder.slice(0, 2)).toEqual(['blob_delete', 'pull']);

    onlineSpy.mockRestore();
  });

  it('gère conflits concurrents, suppression vs modification, arbitrage et cycle PDF hors-ligne', async () => {
    const dbName = uniqueDbName();
    let seq = 10;
    let resolveToRestore = false;

    const TRIP_ID = '11111111-1111-4111-8111-111111111111';
    const ACC_ID = '22222222-2222-4222-8222-222222222221';
    const PLACE_ID = '44444444-4444-4444-8444-444444444441';
    const ATT_1_ID = '77777777-7777-4777-8777-777777777701';
    const ATT_2_ID = '77777777-7777-4777-8777-777777777702';

    const serverAttachments: Attachment[] = [
      {
        id: ATT_1_ID,
        trip_id: TRIP_ID,
        entity_type: 'trips',
        entity_id: TRIP_ID,
        filename: 'doc1.pdf',
        mime_type: 'application/pdf',
        size_bytes: 9,
        sha256: 'a'.repeat(64),
        storage_path: `/data/files/${ATT_1_ID}.pdf`,
        server_seq: 10,
        created_at: '2026-12-27T10:00:00.000Z',
        deleted_at: null,
      },
    ];

    let pullCount = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/sync/push')) {
        const body = JSON.parse(String(init?.body)) as SyncPushRequest;
        const results = body.mutations.map((m) => {
          if (m.entity_id === ACC_ID) {
            return {
              entity_type: m.entity_type,
              entity_id: m.entity_id,
              status: 'CONFLICT' as const,
              server_record: {
                ...m.payload,
                id: ACC_ID,
                version: 2,
                server_seq: 12,
                name: 'Hôtel NAS v2',
                updated_by_device: 'Tablette',
                deleted_at: null,
              },
            };
          }
          if (m.entity_id === PLACE_ID && !resolveToRestore) {
            return {
              entity_type: m.entity_type,
              entity_id: m.entity_id,
              status: 'CONFLICT' as const,
              server_record: {
                ...m.payload,
                id: PLACE_ID,
                version: 2,
                server_seq: 13,
                updated_by_device: 'Tablette',
                deleted_at: '2026-12-27T11:00:00.000Z',
              },
            };
          }
          seq += 1;
          return {
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            status: 'APPLIED' as const,
            version: m.base_version + 1,
            server_seq: seq,
            record: {
              ...m.payload,
              id: m.entity_id,
              version: m.base_version + 1,
              server_seq: seq,
              deleted_at: null,
            },
          };
        });
        return new Response(JSON.stringify({ results, latest_server_seq: seq }), { status: 200 });
      }

      if (url.includes('/api/sync/changes')) {
        pullCount += 1;
        if (pullCount === 1) {
          return new Response(
            JSON.stringify({
              changes: {
                trips: [
                  {
                    id: TRIP_ID,
                    version: 1,
                    server_seq: 10,
                    updated_at: '2026-12-27T10:00:00.000Z',
                    updated_by_device: 'PC',
                    deleted_at: null,
                    title: 'Voyage Serveur',
                    start_date: '2026-07-10',
                    end_date: '2026-07-15',
                    notes: null,
                  },
                ],
                accommodations: [
                  {
                    id: ACC_ID,
                    version: 1,
                    server_seq: 10,
                    updated_at: '2026-12-27T10:00:00.000Z',
                    updated_by_device: 'PC',
                    deleted_at: null,
                    trip_id: TRIP_ID,
                    name: 'Hôtel Initial',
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
                ],
                accommodation_legs: [],
                bookings: [],
                places_activities: [
                  {
                    id: PLACE_ID,
                    version: 1,
                    server_seq: 10,
                    updated_at: '2026-12-27T10:00:00.000Z',
                    updated_by_device: 'PC',
                    deleted_at: null,
                    trip_id: TRIP_ID,
                    day_date: '2026-07-10',
                    start_local_time: '15:00',
                    title: 'Visite',
                    category: 'sight',
                    description: null,
                    address: null,
                    lat: null,
                    lng: null,
                    maps_url: null,
                    status: 'planned',
                    notes: null,
                  },
                ],
                budget_items: [],
                attachments: serverAttachments,
              },
              latest_server_seq: 10,
            }),
            { status: 200 },
          );
        }

        const extraAtts =
          pullCount >= 3
            ? [
                {
                  id: ATT_2_ID,
                  trip_id: TRIP_ID,
                  entity_type: 'trips' as const,
                  entity_id: TRIP_ID,
                  filename: 'doc2.png',
                  mime_type: 'image/png' as const,
                  size_bytes: 5,
                  sha256: 'b'.repeat(64),
                  storage_path: `/data/files/${ATT_2_ID}.png`,
                  server_seq: 15,
                  created_at: '2026-12-27T12:00:00.000Z',
                  deleted_at: null,
                },
              ]
            : [];

        return new Response(
          JSON.stringify({
            changes: {
              trips: [],
              accommodations: [],
              accommodation_legs: [],
              bookings: [],
              places_activities: [],
              budget_items: [],
              attachments: extraAtts,
            },
            latest_server_seq: 15,
          }),
          { status: 200 },
        );
      }

      if (url.includes(`/api/attachments/${ATT_1_ID}/content`)) {
        return new Response(new Blob(['pdf-bytes'], { type: 'application/pdf' }), { status: 200 });
      }

      return new Response('err', { status: 404 });
    };

    const repo = new OfflineSyncRepository({ dbName, fetchImpl: mockFetch, timeoutMs: 1000 });

    // Pull initial : doc1.pdf connu mais non téléchargé -> update_required
    await repo.syncNow();
    expect((await repo.getTripOfflinePdfState(TRIP_ID)).status).toBe('update_required');

    // Préparer les PDF hors-ligne -> ready
    const prepared = await repo.prepareTripOffline(TRIP_ID);
    expect(prepared.status).toBe('ready');
    expect(prepared.cachedAttachments).toBe(1);
    expect(await repo.getAttachmentBlob(ATT_1_ID)).not.toBeNull();

    // Modifications locales offline déclenchant 2 conflits (dont 1 suppression vs modif)
    const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const bundle = await repo.getTripBundle(TRIP_ID);
    await repo.saveAccommodation({ ...bundle!.accommodations[0]!, name: 'Hôtel Pixel 8' });
    await repo.savePlaceActivity({ ...bundle!.places[0]!, title: 'Visite Pixel 8' });

    onlineSpy.mockReturnValue(true);
    const conflictState = await repo.syncNow();
    expect(conflictState.status).toBe('conflict');
    expect(conflictState.conflictCount).toBe(2);

    const conflicts = await repo.listConflicts();
    expect(conflicts).toHaveLength(2);

    // Arbitrage 1 : Garder version NAS sur hébergement
    await repo.resolveConflict(ACC_ID, 'keep_server');
    // Arbitrage 2 : Restaurer et garder ma version sur activité supprimée sur Tablette
    resolveToRestore = true;
    await repo.resolveConflict(PLACE_ID, 'keep_local');

    const finalBundle = await repo.getTripBundle(TRIP_ID);
    expect(finalBundle?.accommodations[0]?.name).toBe('Hôtel NAS v2');
    expect(finalBundle?.places[0]?.title).toBe('Visite Pixel 8');

    // Un 2e PDF arrive lors du 3e pull -> repasse en update_required !
    expect((await repo.getTripOfflinePdfState(TRIP_ID)).status).toBe('update_required');

    // Libérer l'espace des PDF : supprime le Blob mais préserve les textes et export fallback JSON hors-ligne
    const freed = await repo.freeTripOfflineStorage(TRIP_ID);
    expect(freed.cachedAttachments).toBe(0);
    expect((await repo.getTripBundle(TRIP_ID))?.trip.title).toBe('Voyage Serveur');

    const exported = await repo.exportTripZip(TRIP_ID);
    expect(exported.filename).toContain('-local.json');

    onlineSpy.mockRestore();
  });

  it('couvre subscribe, suppressions douces, téléchargement blob distant, purge conflits et export ZIP en ligne', async () => {
    const dbName = uniqueDbName();
    let seq = 0;
    const TRIP_ID = '11111111-1111-4111-8111-111111111199';
    const PLACE_ID = '44444444-4444-4444-8444-444444444499';
    const REMOTE_ATT_ID = '77777777-7777-4777-8777-777777777799';
    let blobStatus = 200;
    let putStatus = 201;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/sync/push')) {
        const body = JSON.parse(String(init?.body)) as SyncPushRequest;
        const results = body.mutations.map((m) => {
          if (m.entity_id === PLACE_ID && m.base_version === 1) {
            return {
              entity_type: m.entity_type,
              entity_id: m.entity_id,
              status: 'CONFLICT' as const,
              server_record: {
                ...m.payload,
                id: PLACE_ID,
                version: 2,
                server_seq: 99,
                deleted_at: '2026-12-27T12:00:00.000Z',
                updated_by_device: 'Tablette',
              },
            };
          }
          seq += 1;
          return {
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            status: 'APPLIED' as const,
            version: m.base_version + 1,
            server_seq: seq,
            record: {
              ...m.payload,
              id: m.entity_id,
              version: m.base_version + 1,
              server_seq: seq,
              deleted_at: m.deleted ? new Date().toISOString() : null,
            },
          };
        });
        return new Response(JSON.stringify({ results, latest_server_seq: seq }), { status: 200 });
      }
      if (url.includes('/api/trips/') && url.includes('/attachments/')) {
        if (putStatus !== 201) {
          return new Response('err', { status: putStatus });
        }
        return new Response(
          JSON.stringify({
            id: url.split('/').pop()!,
            trip_id: TRIP_ID,
            entity_type: 'trips',
            entity_id: TRIP_ID,
            filename: 'img.png',
            mime_type: 'image/png',
            size_bytes: 3,
            sha256: 'c'.repeat(64),
            storage_path: '/data/files/x.png',
            server_seq: ++seq,
            created_at: new Date().toISOString(),
            deleted_at: null,
          }),
          { status: 201 },
        );
      }
      if (url.endsWith(`/api/attachments/${REMOTE_ATT_ID}/content`)) {
        if (blobStatus !== 200) {
          return new Response('not found', { status: blobStatus });
        }
        return new Response(new Blob(['remote-data'], { type: 'image/webp' }), { status: 200 });
      }
      if (/\/api\/trips\/[^/]+\/export$/.test(url) && !url.includes('missing-id')) {
        return new Response(new Blob(['PK-zip'], { type: 'application/zip' }), { status: 200 });
      }
      if (url.includes('/api/sync/changes')) {
        return new Response(
          JSON.stringify({
            changes: {
              trips: [],
              accommodations: [],
              accommodation_legs: [],
              bookings: [],
              places_activities: [],
              budget_items: [],
              attachments: [],
            },
            latest_server_seq: seq,
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    };

    const repo = new OfflineSyncRepository({ dbName, fetchImpl: mockFetch, timeoutMs: 1000 });
    const listener = vi.fn();
    const unsubscribe = repo.subscribe(listener);

    expect(await repo.getTripBundle(TRIP_ID)).toBeNull();
    expect((await repo.getTripOfflinePdfState(TRIP_ID)).status).toBe('none');
    await expect(repo.exportTripZip('missing-id')).rejects.toThrow();
    await repo.setDeviceLabel('   ');
    await repo.resolveConflict('nonexistent', 'keep_server');
    await repo.deleteTrip('nonexistent');

    const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const trip = await repo.saveTrip({
      title: 'Test complet',
      start_date: '2026-10-01',
      end_date: '2026-10-03',
      notes: null,
    });
    const acc1 = await repo.saveAccommodation({
      trip_id: trip.id,
      name: 'A1',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-10-01',
      check_in_time: null,
      check_out_date: '2026-10-02',
      check_out_time: null,
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 0,
    });
    const acc2 = await repo.saveAccommodation({
      trip_id: trip.id,
      name: 'A2',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-10-02',
      check_in_time: null,
      check_out_date: '2026-10-03',
      check_out_time: null,
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 1,
    });
    const leg = await repo.saveAccommodationLeg({
      trip_id: trip.id,
      from_accommodation_id: acc1.id,
      to_accommodation_id: acc2.id,
      travel_date: '2026-10-02',
      transport_mode: 'car',
      distance_km: 50,
      duration_minutes: 40,
      maps_directions_url: null,
      notes: null,
    });
    // Mise à jour d'un trajet existant sans repasser son id explicite
    await repo.saveAccommodationLeg({
      trip_id: trip.id,
      from_accommodation_id: acc1.id,
      to_accommodation_id: acc2.id,
      travel_date: '2026-10-02',
      transport_mode: 'car',
      distance_km: 55,
      duration_minutes: 45,
      maps_directions_url: null,
      notes: 'Mis à jour',
    });
    const bk = await repo.saveBooking({
      trip_id: trip.id,
      type: 'flight',
      title: 'Vol',
      provider: null,
      booking_ref: null,
      start_local_datetime: '2026-10-01T10:00',
      start_timezone: null,
      end_local_datetime: null,
      end_timezone: null,
      departure_location: null,
      arrival_location: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      notes: null,
    });
    const bgt = await repo.saveBudgetItem({
      trip_id: trip.id,
      category: 'food',
      label: 'Café',
      planned_eur_cents: 500,
      actual_eur_cents: 400,
      expense_date: null,
      linked_entity_type: null,
      linked_entity_id: null,
      notes: null,
    });

    // Suppressions douces de chaque type
    await repo.deleteAccommodationLeg(leg.id);
    await repo.deleteAccommodation(acc1.id);
    await repo.deleteBooking(bk.id);
    await repo.deleteBudgetItem(bgt.id);

    // Ajouts de pièces jointes PNG, JPEG, WEBP (uploads en attente préservés par freeTripOfflineStorage)
    const pngAtt = await repo.addAttachment(trip.id, 'trips', trip.id, {
      filename: 'a.png',
      mimeType: 'image/png',
      blob: new Blob(['png'], { type: 'image/png' }),
    });
    await repo.addAttachment(trip.id, 'trips', trip.id, {
      filename: 'b.jpg',
      mimeType: 'image/jpeg',
      blob: new Blob(['jpg'], { type: 'image/jpeg' }),
    });
    await repo.addAttachment(trip.id, 'trips', trip.id, {
      filename: 'c.webp',
      mimeType: 'image/webp',
      blob: new Blob(['webp'], { type: 'image/webp' }),
    });
    const freedWhilePending = await repo.freeTripOfflineStorage(trip.id);
    expect(freedWhilePending.cachedAttachments).toBe(3);

    // Téléchargement distant quand hors-ligne -> null
    expect(await repo.getAttachmentBlob(REMOTE_ATT_ID)).toBeNull();

    // Retour en ligne : export ZIP, téléchargement distant OK puis 404, rejet 409 upload nettoyé
    onlineSpy.mockReturnValue(true);
    putStatus = 409;
    await repo.syncNow();
    expect(await repo.getAttachmentBlob(pngAtt.id)).toBeNull();

    const remoteBlob = await repo.getAttachmentBlob(REMOTE_ATT_ID);
    expect(remoteBlob).not.toBeNull();
    blobStatus = 404;
    expect(await repo.getAttachmentBlob(REMOTE_ATT_ID)).toBeNull();

    const zipRes = await repo.exportTripZip(trip.id);
    expect(zipRes.filename).toContain('.zip');

    // prepareTripOffline avec document déjà en cache + document distant en 404
    const dbPrep = new CarnetDeRouteDb(dbName);
    await dbPrep.attachments.put({
      id: REMOTE_ATT_ID,
      trip_id: trip.id,
      entity_type: 'trips',
      entity_id: trip.id,
      filename: 'remote.webp',
      mime_type: 'image/webp',
      size_bytes: 11,
      sha256: 'd'.repeat(64),
      storage_path: `/data/files/${REMOTE_ATT_ID}.webp`,
      server_seq: 5,
      created_at: new Date().toISOString(),
      deleted_at: null,
    });
    dbPrep.close();
    const prepWith404 = await repo.prepareTripOffline(trip.id);
    expect(prepWith404.status).toBe('update_required');

    // Conflit server_deleted + upload lié -> keep_server purge l'upload orphelin
    onlineSpy.mockReturnValue(false);
    const dbDirect = new CarnetDeRouteDb(dbName);
    await dbDirect.places_activities.put({
      id: PLACE_ID,
      version: 1,
      server_seq: 1,
      updated_at: new Date().toISOString(),
      updated_by_device: 'PC',
      deleted_at: null,
      trip_id: trip.id,
      day_date: '2026-10-01',
      start_local_time: null,
      title: 'Place',
      category: 'sight',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'planned',
      booking_ref: null,
      provider: null,
      sort_order: 0,
      notes: null,
    });
    dbDirect.close();

    await repo.savePlaceActivity({
      id: PLACE_ID,
      trip_id: trip.id,
      day_date: '2026-10-01',
      start_local_time: null,
      title: 'Place modifiée',
      category: 'sight',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'planned',
      booking_ref: null,
      provider: null,
      sort_order: 0,
      notes: null,
    });
    await repo.addAttachment(trip.id, 'places_activities', PLACE_ID, {
      filename: 'orphan.pdf',
      mimeType: 'application/pdf',
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
    });

    onlineSpy.mockReturnValue(true);
    await repo.syncNow();
    await repo.resolveConflict(PLACE_ID, 'keep_server');
    expect(await repo.listConflicts()).toHaveLength(0);

    await repo.deletePlaceActivity(PLACE_ID);
    await repo.deleteTrip(trip.id);
    expect(await repo.listTrips()).toHaveLength(0);

    expect(listener).toHaveBeenCalled();
    unsubscribe();
    onlineSpy.mockRestore();
  });

  it('normalise proprement d’anciens enregistrements v1.0 en IndexedDB (day_cities, status, sort_order)', async () => {
    const dbName = uniqueDbName();
    const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const tripId = '11111111-1111-4111-8111-111111111199';
    const accId = '22222222-2222-4222-8222-222222222299';
    const bkId = '33333333-3333-4333-8333-333333333399';
    const plId = '44444444-4444-4444-8444-444444444499';
    const now = new Date().toISOString();

    const rawDb = new CarnetDeRouteDb(dbName);
    await rawDb.trips.put({
      id: tripId,
      version: 1,
      server_seq: 1,
      updated_at: now,
      updated_by_device: 'PC',
      deleted_at: null,
      title: 'Legacy',
      start_date: '2026-08-01',
      end_date: '2026-08-03',
      notes: null,
    } as never);
    await rawDb.accommodations.put({
      id: accId,
      version: 1,
      server_seq: 1,
      updated_at: now,
      updated_by_device: 'PC',
      deleted_at: null,
      trip_id: tripId,
      name: 'Legacy Hotel',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-08-01',
      check_in_time: null,
      check_out_date: '2026-08-03',
      check_out_time: null,
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 0,
    } as never);
    await rawDb.bookings.put({
      id: bkId,
      version: 1,
      server_seq: 1,
      updated_at: now,
      updated_by_device: 'PC',
      deleted_at: null,
      trip_id: tripId,
      type: 'flight',
      title: 'Legacy Flight',
      provider: null,
      booking_ref: null,
      start_local_datetime: '2026-08-01T08:00',
      start_timezone: null,
      end_local_datetime: null,
      end_timezone: null,
      departure_location: null,
      arrival_location: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      notes: null,
    } as never);
    await rawDb.places_activities.put({
      id: plId,
      version: 1,
      server_seq: 1,
      updated_at: now,
      updated_by_device: 'PC',
      deleted_at: null,
      trip_id: tripId,
      day_date: '2026-08-01',
      start_local_time: null,
      title: 'Legacy Place',
      category: 'sight',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'planned',
      notes: null,
    } as never);
    rawDb.close();

    const repo = new OfflineSyncRepository({ dbName });
    const trips = await repo.listTrips();
    expect(trips[0]?.day_cities).toEqual({});

    const bundle = await repo.getTripBundle(tripId);
    expect(bundle?.trip.day_cities).toEqual({});
    expect(bundle?.accommodations[0]?.city).toBeNull();
    expect(bundle?.accommodations[0]?.accommodation_type).toBe('hotel');
    expect(bundle?.accommodations[0]?.status).toBe('confirmed');
    expect(bundle?.bookings[0]?.status).toBe('confirmed');
    expect(bundle?.places[0]?.sort_order).toBe(0);
    expect(bundle?.places[0]?.booking_ref).toBeNull();
    expect(bundle?.places[0]?.provider).toBeNull();

    // Sauvegarde sans préciser les champs optionnels conserve les valeurs existantes / défauts
    await repo.saveTrip({
      id: tripId,
      title: 'Legacy Updated',
      start_date: '2026-08-01',
      end_date: '2026-08-03',
      notes: null,
    });
    await repo.saveAccommodation({
      id: accId,
      trip_id: tripId,
      name: 'Legacy Hotel Updated',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-08-01',
      check_in_time: null,
      check_out_date: '2026-08-03',
      check_out_time: null,
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 0,
    });
    await repo.saveBooking({
      id: bkId,
      trip_id: tripId,
      type: 'flight',
      title: 'Legacy Flight Updated',
      provider: null,
      booking_ref: null,
      start_local_datetime: '2026-08-01T08:00',
      start_timezone: null,
      end_local_datetime: null,
      end_timezone: null,
      departure_location: null,
      arrival_location: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      notes: null,
    });
    await repo.savePlaceActivity({
      id: plId,
      trip_id: tripId,
      day_date: '2026-08-01',
      start_local_time: null,
      title: 'Legacy Place Updated',
      category: 'show',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'confirmed',
      booking_ref: 'SHOW-LEGACY',
      provider: 'Opéra',
      notes: null,
    });

    const updated = await repo.getTripBundle(tripId);
    expect(updated?.accommodations[0]?.status).toBe('confirmed');
    expect(updated?.bookings[0]?.status).toBe('confirmed');
    expect(updated?.places[0]?.sort_order).toBe(0);
    expect(updated?.places[0]?.booking_ref).toBe('SHOW-LEGACY');
    expect(updated?.places[0]?.provider).toBe('Opéra');

    onlineSpy.mockRestore();
  });

  it('nettoie les pièces jointes lors de la suppression d’entité/voyage et purge les uploads rejetés 400/409', async () => {
    const dbName = uniqueDbName();
    const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/sync/push')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          mutations?: Array<{
            entity_type: string;
            entity_id: string;
            payload?: Record<string, unknown>;
          }>;
        };
        const nowIso = new Date().toISOString();
        const results = (parsed.mutations ?? []).map((m, idx) => ({
          entity_type: m.entity_type,
          entity_id: m.entity_id,
          status: 'APPLIED',
          record: {
            ...(m.payload ?? {}),
            server_seq: idx + 1,
            updated_at: nowIso,
          },
        }));
        return new Response(
          JSON.stringify({ results, latest_server_seq: results.length || 1 }),
          { status: 200 },
        );
      }
      if (url.includes('/api/trips/') && url.includes('/attachments/') && init?.method === 'PUT') {
        return new Response(JSON.stringify({ error: 'Parent supprimé' }), { status: 409 });
      }
      if (url.includes('/api/sync/changes')) {
        return new Response(
          JSON.stringify({
            changes: {
              trips: [],
              accommodations: [],
              accommodation_legs: [],
              bookings: [],
              places_activities: [],
              budget_items: [],
              attachments: [],
            },
            latest_server_seq: 1,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    };

    const repo = new OfflineSyncRepository({
      dbName,
      fetchImpl: mockFetch,
      timeoutMs: 2000,
      binaryTimeoutMs: 10000,
    });

    const trip = await repo.saveTrip({
      title: 'Test orphelins',
      start_date: '2026-09-01',
      end_date: '2026-09-02',
      notes: null,
    });
    const place = await repo.savePlaceActivity({
      trip_id: trip.id,
      day_date: '2026-09-01',
      start_local_time: '20:00',
      title: 'Spectacle',
      category: 'show',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'confirmed',
      booking_ref: 'REF-1',
      provider: 'Opéra',
      notes: null,
    });
    await repo.addAttachment(trip.id, 'places_activities', place.id, {
      filename: 'billet.pdf',
      mimeType: 'application/pdf',
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
    });
    expect((await repo.getTripOfflinePdfState(trip.id)).totalAttachments).toBe(1);

    // Supprimer le spectacle nettoie la PJ et son blob local
    await repo.deletePlaceActivity(place.id);
    const bundleAfterPlaceDel = await repo.getTripBundle(trip.id);
    expect(bundleAfterPlaceDel?.attachments).toHaveLength(0);
    expect((await repo.getTripOfflinePdfState(trip.id)).totalAttachments).toBe(0);

    // Créer un hébergement + PJ et simuler un rejet 409 lors de la synchro -> purge complète du fantôme
    const acc = await repo.saveAccommodation({
      trip_id: trip.id,
      name: 'Hôtel',
      city: 'Lyon',
      accommodation_type: 'hotel',
      status: 'confirmed',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-09-01',
      check_in_time: '15:00',
      check_out_date: '2026-09-02',
      check_out_time: '10:00',
      booking_ref: null,
      provider: null,
      phone: null,
      notes: null,
      sort_order: 0,
    });
    const rejectedAtt = await repo.addAttachment(trip.id, 'accommodations', acc.id, {
      filename: 'rejet.pdf',
      mimeType: 'application/pdf',
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
    });

    onlineSpy.mockReturnValue(true);
    await repo.syncNow();

    const dbCheck = new CarnetDeRouteDb(dbName);
    expect(await dbCheck.attachments.get(rejectedAtt.id)).toBeUndefined();
    expect(await dbCheck.local_blobs.get(rejectedAtt.id)).toBeUndefined();
    expect(await dbCheck.local_blob_outbox.get(rejectedAtt.id)).toBeUndefined();
    dbCheck.close();

    // Attacher un PDF sur le voyage et supprimer le voyage -> tout est purgé
    onlineSpy.mockReturnValue(false);
    await repo.addAttachment(trip.id, 'trips', trip.id, {
      filename: 'trip.pdf',
      mimeType: 'application/pdf',
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
    });
    await repo.deleteTrip(trip.id);
    expect((await repo.getTripOfflinePdfState(trip.id)).totalAttachments).toBe(0);
  });
});
