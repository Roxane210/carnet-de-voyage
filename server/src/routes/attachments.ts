import fs from 'node:fs';
import '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config.js';
import type { SqliteDb } from '../db/database.js';
import {
  AttachmentError,
  deleteAttachment,
  getAttachmentContent,
  putAttachment,
} from '../services/attachment-service.js';

export function registerAttachmentRoutes(
  app: FastifyInstance,
  db: SqliteDb,
  config: ServerConfig,
): void {
  app.put<{ Params: { tripId: string; attachmentId: string } }>(
    '/api/trips/:tripId/attachments/:attachmentId',
    async (request, reply) => {
      const { tripId, attachmentId } = request.params;
      const fields: Record<string, string> = {};
      let fileBuffer: Buffer | null = null;
      let fileMime = '';
      let originalFilename = '';

      try {
        for await (const part of request.parts()) {
          if (part.type === 'file') {
            fileMime = part.mimetype;
            originalFilename = part.filename;
            fileBuffer = await part.toBuffer();
          } else if (typeof part.value === 'string') {
            fields[part.fieldname] = part.value;
          }
        }
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 413) {
          return reply.code(413).send({ error: 'Fichier supérieur à la limite de 20 Mo' });
        }
        return reply.code(400).send({ error: 'Contenu multipart invalide' });
      }

      if (!fileBuffer) {
        return reply.code(400).send({ error: 'Champ fichier manquant' });
      }

      try {
        const result = putAttachment(db, config.dataDir, {
          tripId,
          attachmentId,
          entityType: fields.entity_type ?? '',
          entityId: fields.entity_id ?? '',
          filename: fields.filename || originalFilename || 'document',
          mimeType: fields.mime_type || fileMime,
          buffer: fileBuffer,
          expectedSha256: fields.sha256,
        });
        return reply.code(result.created ? 201 : 200).send(result.attachment);
      } catch (err) {
        if (err instanceof AttachmentError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.get<{ Params: { attachmentId: string } }>(
    '/api/attachments/:attachmentId/content',
    async (request, reply) => {
      try {
        const { attachment, filePath } = getAttachmentContent(
          db,
          config.dataDir,
          request.params.attachmentId,
        );
        reply.header('Content-Type', attachment.mime_type);
        const safeAscii = attachment.filename.replace(/["\\\r\n]/g, '_');
        reply.header(
          'Content-Disposition',
          `inline; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
        );
        return reply.send(fs.createReadStream(filePath));
      } catch (err) {
        if (err instanceof AttachmentError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.delete<{ Params: { attachmentId: string } }>(
    '/api/attachments/:attachmentId',
    async (request, reply) => {
      try {
        const result = deleteAttachment(db, request.params.attachmentId);
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof AttachmentError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );
}
