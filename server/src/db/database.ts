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

export function parseTripDayCities(raw: unknown): Record<string, string> {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    } catch {
      return {};
    }
    return {};
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, string>;
  }
  return {};
}

export function deserializeTripRow<T extends Record<string, unknown>>(row: T): T {
  return { ...row, day_cities: parseTripDayCities(row.day_cities) };
}

function hasColumn(db: SqliteDb, table: string, column: string): boolean {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return columns.some((c) => c.name === column);
}

function addColumnIfMissing(db: SqliteDb, table: string, column: string, definition: string): void {
  if (!hasColumn(db, table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function applyMigrations(db: SqliteDb, backupsDir: string, allowPreBackup: boolean): void {
  const migrationsTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'")
    .get() as { name?: string } | undefined;

  const migration001 = '001_initial';
  const has001 = migrationsTable
    ? Boolean(db.prepare('SELECT id FROM schema_migrations WHERE id = ?').get(migration001))
    : false;

  if (!has001) {
    if (allowPreBackup && migrationsTable) {
      const preBackupPath = path.join(
        backupsDir,
        `pre-migration-${migration001}-${formatBackupTimestamp()}.db`,
      );
      db.exec(`VACUUM INTO '${escapeSqliteString(preBackupPath)}'`);
    }

    const schemaPath = fileURLToPath(new URL('./schema.sql', import.meta.url));
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    db.exec(schemaSql);
    db.prepare('INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
      migration001,
      new Date().toISOString(),
    );
  }

  const migration002 = '002_v1_1_planning';
  const has002 = Boolean(
    db.prepare('SELECT id FROM schema_migrations WHERE id = ?').get(migration002),
  );
  if (!has002) {
    if (allowPreBackup && has001) {
      const preBackupPath = path.join(
        backupsDir,
        `pre-migration-${migration002}-${formatBackupTimestamp()}.db`,
      );
      db.exec(`VACUUM INTO '${escapeSqliteString(preBackupPath)}'`);
    }

    const apply002 = db.transaction(() => {
      addColumnIfMissing(db, 'trips', 'day_cities', "TEXT NOT NULL DEFAULT '{}'");
      addColumnIfMissing(db, 'accommodations', 'city', 'TEXT');
      addColumnIfMissing(
        db,
        'accommodations',
        'accommodation_type',
        "TEXT NOT NULL DEFAULT 'hotel'",
      );
      addColumnIfMissing(db, 'accommodations', 'status', "TEXT NOT NULL DEFAULT 'confirmed'");
      addColumnIfMissing(db, 'bookings', 'status', "TEXT NOT NULL DEFAULT 'confirmed'");
      addColumnIfMissing(db, 'places_activities', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');

      db.prepare('INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
        migration002,
        new Date().toISOString(),
      );
    });
    apply002();
  }

  const migration003 = '003_v1_2_place_bookings';
  const has003 = Boolean(
    db.prepare('SELECT id FROM schema_migrations WHERE id = ?').get(migration003),
  );
  if (!has003) {
    if (allowPreBackup && has002) {
      const preBackupPath = path.join(
        backupsDir,
        `pre-migration-${migration003}-${formatBackupTimestamp()}.db`,
      );
      db.exec(`VACUUM INTO '${escapeSqliteString(preBackupPath)}'`);
    }

    const apply003 = db.transaction(() => {
      addColumnIfMissing(db, 'places_activities', 'booking_ref', 'TEXT');
      addColumnIfMissing(db, 'places_activities', 'provider', 'TEXT');

      db.prepare('INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
        migration003,
        new Date().toISOString(),
      );
    });
    apply003();
  }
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
