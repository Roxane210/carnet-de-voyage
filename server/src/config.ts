import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_ATTACHMENT_BYTES } from '@carnet-de-route/shared';

export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  webDistDir: string;
  maxUploadBytes: number;
  backupRetentionDays: number;
  deletedFileRetentionDays: number;
  appVersion: string;
}

function readAppVersion(): string {
  try {
    const pkgPath = fileURLToPath(new URL('../package.json', import.meta.url));
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version ?? '1.1.2';
  } catch {
    return '1.1.2';
  }
}

export function loadConfig(): ServerConfig {
  const dataDir = path.resolve(process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'));
  const defaultWebDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
  const webDistDir = path.resolve(process.env.WEB_DIST_DIR ?? defaultWebDist);
  const port = Number(process.env.PORT ?? '3000');

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    host: process.env.HOST ?? '0.0.0.0',
    dataDir,
    dbPath: process.env.DB_PATH ?? path.join(dataDir, 'voyage.db'),
    webDistDir,
    maxUploadBytes: MAX_ATTACHMENT_BYTES,
    backupRetentionDays: Number(process.env.BACKUP_RETENTION_DAYS ?? '7') || 7,
    deletedFileRetentionDays: Number(process.env.DELETED_FILE_RETENTION_DAYS ?? '30') || 30,
    appVersion: process.env.APP_VERSION ?? readAppVersion(),
  };
}
