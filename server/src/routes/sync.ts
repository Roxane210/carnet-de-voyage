import { SyncPushRequestSchema } from '@carnet-de-route/shared';
import type { FastifyInstance } from 'fastify';
import type { SqliteDb } from '../db/database.js';
import { getChangesSince, pushMutations, SyncValidationError } from '../services/sync-service.js';

export function registerSyncRoutes(app: FastifyInstance, db: SqliteDb): void {
  app.post('/api/sync/push', async (request, reply) => {
    const parsed = SyncPushRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Requête de synchronisation invalide',
        details: parsed.error.issues,
      });
    }

    try {
      const response = pushMutations(db, parsed.data.mutations);
      return reply.code(200).send(response);
    } catch (err) {
      if (err instanceof SyncValidationError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  app.get<{ Querystring: { since?: string } }>('/api/sync/changes', async (request, reply) => {
    const rawSince = request.query.since;
    const since = rawSince !== undefined ? Number(rawSince) : 0;
    if (!Number.isFinite(since) || since < 0) {
      return reply.code(400).send({ error: 'Paramètre since invalide' });
    }
    const response = getChangesSince(db, since);
    return reply.code(200).send(response);
  });
}
