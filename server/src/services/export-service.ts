import fs from 'node:fs';
import path from 'node:path';
import {
  UuidSchema,
  type Accommodation,
  type AccommodationLeg,
  type Attachment,
  type Booking,
  type BudgetItem,
  type PlaceActivity,
  type Trip,
} from '@carnet-de-route/shared';
import archiver from 'archiver';
import { deserializeTripRow, type SqliteDb } from '../db/database.js';
import { AttachmentError } from './attachment-service.js';

export interface TripExportResult {
  archive: archiver.Archiver;
  filename: string;
}

export function createTripExportArchive(
  db: SqliteDb,
  dataDir: string,
  tripId: string,
): TripExportResult {
  if (!UuidSchema.safeParse(tripId).success) {
    throw new AttachmentError(400, 'Identifiant voyage UUID invalide');
  }

  const rawTrip = db
    .prepare('SELECT * FROM trips WHERE id = ? AND deleted_at IS NULL')
    .get(tripId) as Record<string, unknown> | undefined;

  if (!rawTrip) {
    throw new AttachmentError(404, 'Voyage introuvable');
  }
  const trip = deserializeTripRow(rawTrip) as unknown as Trip;

  const accommodations = db
    .prepare('SELECT * FROM accommodations WHERE trip_id = ? AND deleted_at IS NULL')
    .all(tripId) as Accommodation[];
  const accommodationLegs = db
    .prepare('SELECT * FROM accommodation_legs WHERE trip_id = ? AND deleted_at IS NULL')
    .all(tripId) as AccommodationLeg[];
  const bookings = db
    .prepare('SELECT * FROM bookings WHERE trip_id = ? AND deleted_at IS NULL')
    .all(tripId) as Booking[];
  const places = db
    .prepare('SELECT * FROM places_activities WHERE trip_id = ? AND deleted_at IS NULL')
    .all(tripId) as PlaceActivity[];
  const budgetItems = db
    .prepare('SELECT * FROM budget_items WHERE trip_id = ? AND deleted_at IS NULL')
    .all(tripId) as BudgetItem[];
  const attachments = db
    .prepare('SELECT * FROM attachments WHERE trip_id = ? AND deleted_at IS NULL')
    .all(tripId) as Attachment[];

  const archive = archiver('zip', { zlib: { level: 6 } });
  const exportPayload = {
    exported_at: new Date().toISOString(),
    trip,
    accommodations,
    accommodation_legs: accommodationLegs,
    bookings,
    places_activities: places,
    budget_items: budgetItems,
    attachments,
  };

  archive.append(JSON.stringify(exportPayload, null, 2), { name: 'trip-export.json' });

  const filesDir = path.resolve(path.join(dataDir, 'files'));
  const usedNames = new Set<string>();
  for (const att of attachments) {
    const filePath = path.resolve(path.join(filesDir, path.basename(att.storage_path)));
    if (!filePath.startsWith(filesDir + path.sep) || !fs.existsSync(filePath)) {
      continue;
    }
    let entryName = path.basename(att.filename) || path.basename(filePath);
    if (usedNames.has(entryName)) {
      entryName = `${att.id.slice(0, 8)}-${entryName}`;
    }
    usedNames.add(entryName);
    archive.file(filePath, { name: `documents/${entryName}` });
  }

  void archive.finalize();

  const slug = trip.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return {
    archive,
    filename: `${slug || 'voyage'}-export.zip`,
  };
}
