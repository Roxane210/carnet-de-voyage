import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ServerConfig } from '../src/config.js';
import { openDatabase, type SqliteDb } from '../src/db/database.js';

const tempDirs: string[] = [];
const dbs: SqliteDb[] = [];
const apps: FastifyInstance[] = [];

afterEach(async () => {
  while (apps.length > 0) {
    await apps.pop()?.close();
  }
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

describe('buildApp + @fastify/static v11', () => {
  it('sert index.html, les assets statiques, le fallback SPA et renvoie 404 sur /api/* inconnue', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdr-static-test-'));
    tempDirs.push(dataDir);
    const webDistDir = path.join(dataDir, 'web-dist');
    fs.mkdirSync(path.join(webDistDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(webDistDir, 'index.html'), '<!doctype html><html><body>SPA OK</body></html>');
    fs.writeFileSync(path.join(webDistDir, 'assets', 'bundle.js'), 'console.log("ok");');

    const dbPath = path.join(dataDir, 'voyage.db');
    const db = openDatabase(dbPath, dataDir);
    dbs.push(db);

    const config: ServerConfig = {
      port: 0,
      host: '127.0.0.1',
      dataDir,
      dbPath,
      webDistDir,
      maxUploadBytes: 20 * 1024 * 1024,
      backupRetentionDays: 7,
      deletedFileRetentionDays: 30,
      appVersion: '1.3.0',
    };

    const app = buildApp(config, db);
    apps.push(app);
    await app.ready();

    const rootRes = await app.inject({ method: 'GET', url: '/' });
    expect(rootRes.statusCode).toBe(200);
    expect(rootRes.body).toContain('SPA OK');

    const assetRes = await app.inject({ method: 'GET', url: '/assets/bundle.js' });
    expect(assetRes.statusCode).toBe(200);
    expect(assetRes.body).toContain('console.log("ok")');

    const spaRes = await app.inject({ method: 'GET', url: '/voyages/123' });
    expect(spaRes.statusCode).toBe(200);
    expect(spaRes.body).toContain('SPA OK');

    const api404 = await app.inject({ method: 'GET', url: '/api/inexistant' });
    expect(api404.statusCode).toBe(404);
  });
});
