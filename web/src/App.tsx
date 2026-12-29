import { useCallback, useEffect, useState } from 'react';
import { ConflictResolverModal } from './components/ConflictResolverModal.js';
import { StatusBar } from './components/StatusBar.js';
import type { DataRepository, SyncConflictItem, SyncStateSummary } from './data/repository.js';
import { TripLayoutPage } from './pages/TripLayoutPage.js';
import { TripsListPage } from './pages/TripsListPage.js';

interface AppProps {
  repository: DataRepository;
  appVersion: string;
}

export function App({ repository, appVersion }: AppProps) {
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncStateSummary>({
    mode: 'mock',
    status: 'mock',
    pendingCount: 0,
    conflictCount: 0,
    lastSyncedAt: null,
    deviceLabel: 'Pixel 8',
  });
  const [conflicts, setConflicts] = useState<SyncConflictItem[]>([]);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('cdr-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('cdr-theme', theme);
    } catch {
      // Ignore storage quota / private mode
    }
  }, [theme]);

  const refreshSync = useCallback(async () => {
    const [nextState, nextConflicts] = await Promise.all([
      repository.getSyncState(),
      repository.listConflicts(),
    ]);
    setSyncState(nextState);
    setConflicts(nextConflicts);
  }, [repository]);

  useEffect(() => {
    void refreshSync();
    return repository.subscribe(() => {
      void refreshSync();
    });
  }, [refreshSync, repository]);

  return (
    <div className="app-shell">
      <StatusBar
        syncState={syncState}
        appVersion={appVersion}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onSyncNow={async () => {
          await repository.syncNow();
        }}
        onChangeDeviceLabel={(label) => repository.setDeviceLabel(label)}
        onOpenConflicts={() => setConflictsOpen(true)}
        onSimulateConflict={
          repository.simulateConflict ? () => repository.simulateConflict!() : undefined
        }
      />

      {selectedTripId ? (
        <TripLayoutPage
          repository={repository}
          tripId={selectedTripId}
          onBack={() => setSelectedTripId(null)}
        />
      ) : (
        <TripsListPage repository={repository} onSelectTrip={(id) => setSelectedTripId(id)} />
      )}

      {conflictsOpen && conflicts.length > 0 && (
        <ConflictResolverModal
          conflicts={conflicts}
          onResolve={async (conflictId, choice) => {
            await repository.resolveConflict(conflictId, choice);
          }}
          onClose={() => setConflictsOpen(false)}
        />
      )}
    </div>
  );
}
