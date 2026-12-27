import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

export type SqliteDb = Database.Database;

function ensureDataDirs(dataDir: string): { filesDir: string; backupsDir: string } {
  const filesDir = path.join(dataDir, 'files');
  const backupsDir = path.join(dataDir, 'backups');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(filesDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });
  return { filesDir, backupsDir };
}

function escapeSqliteString(value: string): string {
  return value.replaceAll("'", "''");
}

function formatBackupTimestamp(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

export function openDatabase(dbPath: string, dataDir: string): SqliteDb {
  const { backupsDir } = ensureDataDirs(dataDir);
  const isMemory = dbPath === ':memory:';
  const dbExisted = !isMemory && fs.existsSync(dbPath);

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  applyMigrations(db, backupsDir, dbExisted && !isMemory);
  return db;
}

function applyMigrations(db: SqliteDb, backupsDir: string, allowPreBackup: boolean): void {
  const migrationsTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'")
    .get() as { name?: string } | undefined;

  const migrationId = '001_initial';
  const alreadyApplied = migrationsTable
    ? Boolean(db.prepare('SELECT id FROM schema_migrations WHERE id = ?').get(migrationId))
    : false;

  if (alreadyApplied) {
    return;
  }

  if (allowPreBackup && migrationsTable) {
    const preBackupPath = path.join(
      backupsDir,
      `pre-migration-${migrationId}-${formatBackupTimestamp()}.db`,
    );
    db.exec(`VACUUM INTO '${escapeSqliteString(preBackupPath)}'`);
  }

  const schemaPath = fileURLToPath(new URL('./schema.sql', import.meta.url));
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schemaSql);
  db.prepare('INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
    migrationId,
    new Date().toISOString(),
  );
}

export function getCurrentServerSeq(db: SqliteDb): number {
  const row = db.prepare("SELECT value FROM sync_meta WHERE key = 'server_seq'").get() as
    | { value: number }
    | undefined;
  return row?.value ?? 0;
}

export function nextServerSeq(db: SqliteDb): number {
  db.prepare("UPDATE sync_meta SET value = value + 1 WHERE key = 'server_seq'").run();
  return getCurrentServerSeq(db);
}

export function runConsistentBackup(
  db: SqliteDb,
  dataDir: string,
  retentionDays = 7,
  now = new Date(),
): string {
  const { backupsDir } = ensureDataDirs(dataDir);
  const backupPath = path.join(backupsDir, `voyage-${formatBackupTimestamp(now)}.db`);
  db.exec(`VACUUM INTO '${escapeSqliteString(backupPath)}'`);

  const cutoffMs = now.getTime() - retentionDays * 86_400_000;
  for (const entry of fs.readdirSync(backupsDir)) {
    if (!entry.startsWith('voyage-') || !entry.endsWith('.db')) {
      continue;
    }
    const candidatePath = path.join(backupsDir, entry);
    const stat = fs.statSync(candidatePath);
    if (stat.mtimeMs < cutoffMs) {
      fs.unlinkSync(candidatePath);
    }
  }

  return backupPath;
}

export function purgeExpiredDeletedAttachments(
  db: SqliteDb,
  dataDir: string,
  retentionDays = 30,
  now = new Date(),
): number {
  const filesDir = path.resolve(path.join(dataDir, 'files'));
  const cutoffIso = new Date(now.getTime() - retentionDays * 86_400_000).toISOString();

  const rows = db
    .prepare(
      'SELECT id, storage_path FROM attachments WHERE deleted_at IS NOT NULL AND deleted_at < ?',
    )
    .all(cutoffIso) as Array<{ id: string; storage_path: string }>;

  let purged = 0;
  for (const row of rows) {
    const basename = path.basename(row.storage_path);
    const resolved = path.resolve(path.join(filesDir, basename));
    if (!resolved.startsWith(filesDir + path.sep)) {
      continue;
    }
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
      purged += 1;
    }
  }

  return purged;
}
