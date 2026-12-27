import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AttachmentMimeTypeSchema,
  LinkableEntityTypeSchema,
  MAX_ATTACHMENT_BYTES,
  UuidSchema,
  type Attachment,
  type AttachmentMimeType,
  type LinkableEntityType,
} from '@carnet-de-route/shared';
import { nextServerSeq, type SqliteDb } from '../db/database.js';

export class AttachmentError extends Error {
  readonly statusCode: 400 | 404 | 409 | 413;

  constructor(statusCode: 400 | 404 | 409 | 413, message: string) {
    super(message);
    this.name = 'AttachmentError';
    this.statusCode = statusCode;
  }
}

const MIME_TO_EXT: Record<AttachmentMimeType, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface SaveAttachmentParams {
  tripId: string;
  attachmentId: string;
  entityType: string;
  entityId: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  expectedSha256?: string;
}

export interface SaveAttachmentResult {
  attachment: Attachment;
  created: boolean;
}

function assertUuid(value: string, label: string): void {
  if (!UuidSchema.safeParse(value).success) {
    throw new AttachmentError(400, `Identifiant UUID invalide pour ${label}`);
  }
}

function verifyParentActive(
  db: SqliteDb,
  tripId: string,
  entityType: LinkableEntityType,
  entityId: string,
): void {
  const trip = db
    .prepare('SELECT id, deleted_at FROM trips WHERE id = ?')
    .get(tripId) as { id: string; deleted_at: string | null } | undefined;

  if (!trip) {
    throw new AttachmentError(404, 'Voyage parent introuvable');
  }
  if (trip.deleted_at !== null) {
    throw new AttachmentError(409, 'Voyage parent supprimé');
  }

  if (entityType === 'trips') {
    if (entityId !== tripId) {
      throw new AttachmentError(400, 'entity_id doit correspondre à trip_id pour entity_type=trips');
    }
    return;
  }

  const row = db
    .prepare(`SELECT id, trip_id, deleted_at FROM ${entityType} WHERE id = ?`)
    .get(entityId) as { id: string; trip_id: string; deleted_at: string | null } | undefined;

  if (!row) {
    throw new AttachmentError(404, 'Fiche parente introuvable');
  }
  if (row.trip_id !== tripId) {
    throw new AttachmentError(400, 'La fiche parente n’appartient pas à ce voyage');
  }
  if (row.deleted_at !== null) {
    throw new AttachmentError(409, 'Fiche parente supprimée');
  }
}

export function putAttachment(
  db: SqliteDb,
  dataDir: string,
  params: SaveAttachmentParams,
): SaveAttachmentResult {
  assertUuid(params.tripId, 'tripId');
  assertUuid(params.attachmentId, 'attachmentId');
  assertUuid(params.entityId, 'entityId');

  const parsedEntityType = LinkableEntityTypeSchema.safeParse(params.entityType);
  if (!parsedEntityType.success) {
    throw new AttachmentError(400, 'Type d’entité parente invalide');
  }

  const parsedMime = AttachmentMimeTypeSchema.safeParse(params.mimeType);
  if (!parsedMime.success) {
    throw new AttachmentError(400, `Type MIME non autorisé : ${params.mimeType}`);
  }

  if (params.buffer.byteLength <= 0) {
    throw new AttachmentError(400, 'Fichier vide non autorisé');
  }
  if (params.buffer.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new AttachmentError(413, 'Fichier supérieur à la limite de 20 Mo');
  }

  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  if (params.expectedSha256 && params.expectedSha256.toLowerCase() !== sha256) {
    throw new AttachmentError(400, 'Empreinte SHA-256 non conforme');
  }

  const ext = MIME_TO_EXT[parsedMime.data];
  const safeDisplayName = path.basename(params.filename).trim() || `document.${ext}`;
  const filesDir = path.resolve(path.join(dataDir, 'files'));
  fs.mkdirSync(filesDir, { recursive: true });
  const targetFile = path.resolve(path.join(filesDir, `${params.attachmentId}.${ext}`));
  if (!targetFile.startsWith(filesDir + path.sep)) {
    throw new AttachmentError(400, 'Chemin de stockage invalide');
  }

  const runTx = db.transaction((): SaveAttachmentResult => {
    const existing = db
      .prepare('SELECT * FROM attachments WHERE id = ?')
      .get(params.attachmentId) as Attachment | undefined;

    if (existing) {
      if (existing.deleted_at !== null) {
        throw new AttachmentError(409, 'Pièce jointe déjà supprimée');
      }
      if (existing.sha256.toLowerCase() === sha256) {
        return { attachment: existing, created: false };
      }
      throw new AttachmentError(409, 'Conflit : cet identifiant contient un autre fichier');
    }

    verifyParentActive(db, params.tripId, parsedEntityType.data, params.entityId);

    fs.writeFileSync(targetFile, params.buffer);
    const seq = nextServerSeq(db);
    const createdAt = new Date().toISOString();
    const storagePath = `/data/files/${params.attachmentId}.${ext}`;

    db.prepare(
      `INSERT INTO attachments (
        id, trip_id, entity_type, entity_id, filename, mime_type,
        size_bytes, sha256, storage_path, server_seq, created_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).run(
      params.attachmentId,
      params.tripId,
      parsedEntityType.data,
      params.entityId,
      safeDisplayName,
      parsedMime.data,
      params.buffer.byteLength,
      sha256,
      storagePath,
      seq,
      createdAt,
    );

    const inserted = db
      .prepare('SELECT * FROM attachments WHERE id = ?')
      .get(params.attachmentId) as Attachment;
    return { attachment: inserted, created: true };
  });

  return runTx();
}

export function getAttachmentContent(
  db: SqliteDb,
  dataDir: string,
  attachmentId: string,
): { attachment: Attachment; filePath: string } {
  assertUuid(attachmentId, 'attachmentId');

  const attachment = db
    .prepare('SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL')
    .get(attachmentId) as Attachment | undefined;

  if (!attachment) {
    throw new AttachmentError(404, 'Pièce jointe introuvable');
  }

  const filesDir = path.resolve(path.join(dataDir, 'files'));
  const filePath = path.resolve(path.join(filesDir, path.basename(attachment.storage_path)));
  if (!filePath.startsWith(filesDir + path.sep) || !fs.existsSync(filePath)) {
    throw new AttachmentError(404, 'Fichier physique introuvable');
  }

  return { attachment, filePath };
}

export function deleteAttachment(
  db: SqliteDb,
  attachmentId: string,
): { deleted: boolean; attachment?: Attachment } {
  assertUuid(attachmentId, 'attachmentId');

  const existing = db
    .prepare('SELECT * FROM attachments WHERE id = ?')
    .get(attachmentId) as Attachment | undefined;

  if (!existing) {
    return { deleted: false };
  }

  if (existing.deleted_at !== null) {
    return { deleted: true, attachment: existing };
  }

  const deletedAt = new Date().toISOString();
  const seq = nextServerSeq(db);
  db.prepare('UPDATE attachments SET deleted_at = ?, server_seq = ? WHERE id = ?').run(
    deletedAt,
    seq,
    attachmentId,
  );

  const updated = db
    .prepare('SELECT * FROM attachments WHERE id = ?')
    .get(attachmentId) as Attachment;
  return { deleted: true, attachment: updated };
}
