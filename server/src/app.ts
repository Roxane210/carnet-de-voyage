import fs from 'node:fs';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ServerConfig } from './config.js';
import type { SqliteDb } from './db/database.js';
import { registerAttachmentRoutes } from './routes/attachments.js';
import { registerExportRoutes } from './routes/export.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerSyncRoutes } from './routes/sync.js';

export function buildApp(config: ServerConfig, db: SqliteDb): FastifyInstance {
  const app = Fastify({ logger: false });

  void app.register(fastifyMultipart, {
    limits: {
      fileSize: config.maxUploadBytes,
      files: 1,
    },
  });

  registerHealthRoutes(app, db, config);
  registerSyncRoutes(app, db);
  registerAttachmentRoutes(app, db, config);
  registerExportRoutes(app, db, config);

  if (fs.existsSync(config.webDistDir)) {
    void app.register(fastifyStatic, {
      root: config.webDistDir,
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Route introuvable' });
      }
      if (request.method === 'GET' || request.method === 'HEAD') {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'Méthode non supportée' });
    });
  }

  return app;
}
