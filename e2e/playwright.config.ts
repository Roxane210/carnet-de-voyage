import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const e2eDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(e2eDir, '..');
const dataDir =
  process.env.CDR_E2E_DATA_DIR ??
  path.join(os.tmpdir(), `cdr-e2e-data-${process.pid}-${Date.now()}`);
process.env.CDR_E2E_DATA_DIR = dataDir;

fs.mkdirSync(dataDir, { recursive: true });

export default defineConfig({
  testDir: path.join(e2eDir, 'tests'),
  timeout: 45_000,
  workers: 1,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    channel: fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
      ? 'chrome'
      : undefined,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'node server/dist/index.js',
    cwd: rootDir,
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      ...process.env,
      PORT: '3100',
      HOST: '127.0.0.1',
      DATA_DIR: dataDir,
      WEB_DIST_DIR: path.join(rootDir, 'web', 'dist'),
    },
  },
});
