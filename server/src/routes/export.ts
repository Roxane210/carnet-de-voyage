import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config.js';
import type { SqliteDb } from '../db/database.js';
import { AttachmentError } from '../services/attachment-service.js';
import { createTripExportArchive } from '../services/export-service.js';

export function registerExportRoutes(
  app: FastifyInstance,
  db: SqliteDb,
  config: ServerConfig,
): void {
  app.get<{ Params: { tripId: string } }>('/api/trips/:tripId/export', async (request, reply) => {
    try {
      const { archive, filename } = createTripExportArchive(
        db,
        config.dataDir,
        request.params.tripId,
      );
      reply.header('Content-Type', 'application/zip');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(archive);
    } catch (err) {
      if (err instanceof AttachmentError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });
}
