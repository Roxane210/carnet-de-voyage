import { useCallback, useEffect, useState } from 'react';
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
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Conflits">
          <div className="modal-panel">
            <div className="modal-panel__head">
              <strong>Conflits en attente ({conflicts.length})</strong>
              <button type="button" className="btn btn--sm" onClick={() => setConflictsOpen(false)}>
                Fermer
              </button>
            </div>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              La modale détaillée d&apos;arbitrage sera branchée à la tâche 11.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
