import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import {
  openDatabase,
  purgeExpiredDeletedAttachments,
  runConsistentBackup,
} from './db/database.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

async function main(): Promise<void> {
  const config = loadConfig();
  const db = openDatabase(config.dbPath, config.dataDir);
  const app = buildApp(config, db);

  const runMaintenance = () => {
    try {
      runConsistentBackup(db, config.dataDir, config.backupRetentionDays);
      purgeExpiredDeletedAttachments(db, config.dataDir, config.deletedFileRetentionDays);
    } catch (err) {
      console.error('[maintenance] Échec de la tâche de sauvegarde/purge :', err);
    }
  };

  const maintenanceTimer = setInterval(runMaintenance, ONE_DAY_MS);
  maintenanceTimer.unref();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(maintenanceTimer);
    console.log(`[server] Arrêt propre (${signal})...`);
    try {
      await app.close();
      db.close();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.port, host: config.host });
  console.log(
    `[server] Carnet de Route v${config.appVersion} démarré sur http://${config.host}:${config.port}`,
  );
}

main().catch((err) => {
  console.error('[server] Erreur fatale au démarrage :', err);
  process.exit(1);
});
