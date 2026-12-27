import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../config.js';
import type { SqliteDb } from '../db/database.js';

export function registerHealthRoutes(
  app: FastifyInstance,
  db: SqliteDb,
  config: ServerConfig,
): void {
  app.get('/api/health', async (_request, reply) => {
    const mode = db.pragma('journal_mode', { simple: true });
    return reply.code(200).send({
      status: 'ok',
      version: config.appVersion,
      sqlite: String(mode),
    });
  });
}
