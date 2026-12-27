import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_ATTACHMENT_BYTES } from '@carnet-de-route/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  openDatabase,
  purgeExpiredDeletedAttachments,
  runConsistentBackup,
  type SqliteDb,
} from '../src/db/database.js';
import {
  AttachmentError,
  deleteAttachment,
  getAttachmentContent,
  putAttachment,
} from '../src/services/attachment-service.js';
import { createTripExportArchive } from '../src/services/export-service.js';
import { pushMutations } from '../src/services/sync-service.js';

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const BOOKING_ID = '33333333-3333-4333-8333-333333333301';
const ATT_ID = '77777777-7777-4777-8777-777777777701';
const ATT_2_ID = '77777777-7777-4777-8777-777777777702';

const tempDirs: string[] = [];
const dbs: SqliteDb[] = [];

function setupEnv(): { db: SqliteDb; dataDir: string } {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdr-att-test-'));
  tempDirs.push(dataDir);
  const db = openDatabase(path.join(dataDir, 'voyage.db'), dataDir);
  dbs.push(db);

  pushMutations(db, [
    {
      entity_type: 'trips',
      entity_id: TRIP_ID,
      base_version: 0,
      device_label: 'PC',
      payload: {
        title: 'Roadtrip Test',
        start_date: '2026-07-10',
        end_date: '2026-07-15',
        notes: null,
      },
    },
    {
      entity_type: 'bookings',
      entity_id: BOOKING_ID,
      base_version: 0,
      device_label: 'PC',
      payload: {
        trip_id: TRIP_ID,
        type: 'flight',
        title: 'Vol AF123',
        provider: 'Air France',
        booking_ref: 'PNR123',
        start_local_datetime: '2026-07-10T08:15',
        start_timezone: 'Europe/Paris',
        end_local_datetime: null,
        end_timezone: null,
        departure_location: 'CDG',
        arrival_location: 'MXP',
        address: null,
        lat: null,
        lng: null,
        maps_url: null,
        notes: null,
      },
    },
  ]);

  return { db, dataDir };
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

describe('attachment-service & export-service', () => {
  it('stocke un PDF, garantit l’idempotence PUT par (UUID, sha256) et détecte un conflit de hash', () => {
    const { db, dataDir } = setupEnv();
    const pdfBytes = Buffer.from('%PDF-1.4 sample ticket');
    const sha256 = crypto.createHash('sha256').update(pdfBytes).digest('hex');

    const first = putAttachment(db, dataDir, {
      tripId: TRIP_ID,
      attachmentId: ATT_ID,
      entityType: 'bookings',
      entityId: BOOKING_ID,
      filename: '../../etc/passwd/billet.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBytes,
      expectedSha256: sha256,
    });

    expect(first.created).toBe(true);
    expect(first.attachment.filename).toBe('billet.pdf');
    expect(first.attachment.storage_path).toBe(`/data/files/${ATT_ID}.pdf`);

    // Ré-upload identique -> idempotent
    const second = putAttachment(db, dataDir, {
      tripId: TRIP_ID,
      attachmentId: ATT_ID,
      entityType: 'bookings',
      entityId: BOOKING_ID,
      filename: 'billet.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBytes,
      expectedSha256: sha256,
    });
    expect(second.created).toBe(false);
    expect(second.attachment.id).toBe(ATT_ID);

    // Même UUID mais contenu différent -> 409 Conflict
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'autre.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4 modified'),
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 409 }));

    const content = getAttachmentContent(db, dataDir, ATT_ID);
    expect(fs.readFileSync(content.filePath)).toEqual(pdfBytes);
  });

  it('rejette MIME interdit, fichier vide ou > 20 Mo, UUID invalide et parent absent/supprimé', () => {
    const { db, dataDir } = setupEnv();
    const buf = Buffer.from('abc');

    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: '../evil',
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'x.pdf',
        mimeType: 'application/pdf',
        buffer: buf,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 400 }));

    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_2_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'script.sh',
        mimeType: 'application/x-sh',
        buffer: buf,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 400 }));

    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_2_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'empty.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(0),
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 400 }));

    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_2_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'huge.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.alloc(MAX_ATTACHMENT_BYTES + 1),
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 413 }));

    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_2_ID,
        entityType: 'bookings',
        entityId: '99999999-9999-4999-8999-999999999999',
        filename: 'ok.webp',
        mimeType: 'image/webp',
        buffer: buf,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 404 }));

    // Parent supprimé -> 409
    pushMutations(db, [
      {
        entity_type: 'bookings',
        entity_id: BOOKING_ID,
        base_version: 1,
        device_label: 'PC',
        payload: {},
        deleted: true,
      },
    ]);
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_2_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'ok.png',
        mimeType: 'image/png',
        buffer: buf,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 409 }));
  });

  it('gère la suppression logique idempotente, la purge > 30 jours, le backup VACUUM INTO et l’export ZIP', async () => {
    const { db, dataDir } = setupEnv();
    const imgBytes = Buffer.from('fake-png-content');

    putAttachment(db, dataDir, {
      tripId: TRIP_ID,
      attachmentId: ATT_ID,
      entityType: 'trips',
      entityId: TRIP_ID,
      filename: 'couverture.png',
      mimeType: 'image/png',
      buffer: imgBytes,
    });

    // Export ZIP valide avant suppression
    const { archive, filename } = createTripExportArchive(db, dataDir, TRIP_ID);
    expect(filename).toBe('roadtrip-test-export.zip');
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      archive.on('data', (chunk: Buffer) => chunks.push(chunk));
      archive.on('end', () => resolve());
      archive.on('error', (err) => reject(err));
    });
    const zipBuffer = Buffer.concat(chunks);
    expect(zipBuffer.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(zipBuffer.byteLength).toBeGreaterThan(100);

    // Backup cohérent VACUUM INTO + rétention
    const oldBackup = path.join(dataDir, 'backups', 'voyage-old.db');
    fs.writeFileSync(oldBackup, 'old');
    const oldTime = new Date(Date.now() - 10 * 86_400_000);
    fs.utimesSync(oldBackup, oldTime, oldTime);

    const backupFile = runConsistentBackup(db, dataDir, 7);
    expect(fs.existsSync(backupFile)).toBe(true);
    expect(fs.existsSync(oldBackup)).toBe(false);

    // Suppression logique idempotente (conserve le fichier physique)
    const del1 = deleteAttachment(db, ATT_ID);
    expect(del1.deleted).toBe(true);
    const del2 = deleteAttachment(db, ATT_ID);
    expect(del2.deleted).toBe(true);
    const delUnknown = deleteAttachment(db, ATT_2_ID);
    expect(delUnknown.deleted).toBe(false);

    const physicalPath = path.join(dataDir, 'files', `${ATT_ID}.png`);
    expect(fs.existsSync(physicalPath)).toBe(true);

    // Accès contenu refusé après suppression (404)
    expect(() => getAttachmentContent(db, dataDir, ATT_ID)).toThrow(AttachmentError);

    // Purge physique après 30 jours
    const purgedNow = purgeExpiredDeletedAttachments(db, dataDir, 30, new Date());
    expect(purgedNow).toBe(0);

    const futureDate = new Date(Date.now() + 31 * 86_400_000);
    const purgedLater = purgeExpiredDeletedAttachments(db, dataDir, 30, futureDate);
    expect(purgedLater).toBe(1);
    expect(fs.existsSync(physicalPath)).toBe(false);
  });

  it('couvre les erreurs de validation parent/hash/ré-upload supprimé et les cas limites export ZIP', async () => {
    const { db, dataDir } = setupEnv();
    const OTHER_TRIP_ID = '11111111-1111-4111-8111-111111111999';
    const ATT_3_ID = '77777777-7777-4777-8777-777777777703';
    const ATT_4_ID = '77777777-7777-4777-8777-777777777704';

    const jpgBytes = Buffer.from('fake-jpg');
    const badSha = 'f'.repeat(64);

    // Type entité invalide -> 400
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_ID,
        entityType: 'unknown_type',
        entityId: BOOKING_ID,
        filename: 'a.jpg',
        mimeType: 'image/jpeg',
        buffer: jpgBytes,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 400 }));

    // SHA-256 non conforme -> 400
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'a.jpg',
        mimeType: 'image/jpeg',
        buffer: jpgBytes,
        expectedSha256: badSha,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 400 }));

    // entity_type=trips avec entityId != tripId -> 400
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_ID,
        entityType: 'trips',
        entityId: OTHER_TRIP_ID,
        filename: 'a.jpg',
        mimeType: 'image/jpeg',
        buffer: jpgBytes,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 400 }));

    // Voyage inexistant -> 404
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: OTHER_TRIP_ID,
        attachmentId: ATT_ID,
        entityType: 'trips',
        entityId: OTHER_TRIP_ID,
        filename: 'a.jpg',
        mimeType: 'image/jpeg',
        buffer: jpgBytes,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 404 }));

    // Deux fichiers avec le même nom + 1 fichier absent du disque lors de l'export ZIP
    putAttachment(db, dataDir, {
      tripId: TRIP_ID,
      attachmentId: ATT_ID,
      entityType: 'bookings',
      entityId: BOOKING_ID,
      filename: 'meme-nom.jpg',
      mimeType: 'image/jpeg',
      buffer: jpgBytes,
    });
    putAttachment(db, dataDir, {
      tripId: TRIP_ID,
      attachmentId: ATT_2_ID,
      entityType: 'bookings',
      entityId: BOOKING_ID,
      filename: 'meme-nom.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('fake-jpg-2'),
    });
    putAttachment(db, dataDir, {
      tripId: TRIP_ID,
      attachmentId: ATT_3_ID,
      entityType: 'bookings',
      entityId: BOOKING_ID,
      filename: 'orphelin.webp',
      mimeType: 'image/webp',
      buffer: Buffer.from('fake-webp'),
    });
    fs.unlinkSync(path.join(dataDir, 'files', `${ATT_3_ID}.webp`));

    const { archive } = createTripExportArchive(db, dataDir, TRIP_ID);
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      archive.on('data', (chunk: Buffer) => chunks.push(chunk));
      archive.on('end', () => resolve());
      archive.on('error', (err) => reject(err));
    });
    expect(Buffer.concat(chunks).byteLength).toBeGreaterThan(100);

    // Export sur UUID invalide / inexistant
    expect(() => createTripExportArchive(db, dataDir, 'bad-id')).toThrowError(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(() => createTripExportArchive(db, dataDir, OTHER_TRIP_ID)).toThrowError(
      expect.objectContaining({ statusCode: 404 }),
    );

    // Ré-upload d'une pièce jointe déjà supprimée -> 409
    deleteAttachment(db, ATT_ID);
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: TRIP_ID,
        attachmentId: ATT_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'meme-nom.jpg',
        mimeType: 'image/jpeg',
        buffer: jpgBytes,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 409 }));

    // Fiche parente appartenant à un autre voyage -> 400
    pushMutations(db, [
      {
        entity_type: 'trips',
        entity_id: OTHER_TRIP_ID,
        base_version: 0,
        device_label: 'PC',
        payload: { title: 'Autre', start_date: '2026-08-01', end_date: '2026-08-05', notes: null },
      },
    ]);
    expect(() =>
      putAttachment(db, dataDir, {
        tripId: OTHER_TRIP_ID,
        attachmentId: ATT_4_ID,
        entityType: 'bookings',
        entityId: BOOKING_ID,
        filename: 'x.png',
        mimeType: 'image/png',
        buffer: jpgBytes,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 400 }));
  });
});
