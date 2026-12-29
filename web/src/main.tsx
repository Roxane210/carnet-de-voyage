import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { MockRepository } from './data/mock-repository.js';
import { OfflineSyncRepository } from './data/offline-sync-repository.js';
import type { DataRepository } from './data/repository.js';
import './styles/tokens.css';
import './styles/app.css';

declare const __APP_VERSION__: string;

const isMockMode =
  import.meta.env.MODE === 'mock' || import.meta.env.VITE_DATA_MODE === 'mock';

const repository: DataRepository = isMockMode
  ? new MockRepository()
  : new OfflineSyncRepository();

if (repository instanceof OfflineSyncRepository) {
  void repository.syncNow();
  window.addEventListener('online', () => {
    void repository.syncNow();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void repository.syncNow();
    }
  });
}

const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.1';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App repository={repository} appVersion={appVersion} />
  </StrictMode>,
);
