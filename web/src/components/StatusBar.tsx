import { AlertTriangle, Check, Moon, RefreshCw, Smartphone, Sun, WifiOff } from 'lucide-react';
import { useState } from 'react';
import type { SyncStateSummary } from '../data/repository.js';

interface StatusBarProps {
  syncState: SyncStateSummary;
  appVersion: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSyncNow: () => Promise<void>;
  onChangeDeviceLabel: (label: string) => Promise<void>;
  onOpenConflicts: () => void;
  onSimulateConflict?: () => Promise<void>;
}

export function StatusBar({
  syncState,
  appVersion,
  theme,
  onToggleTheme,
  onSyncNow,
  onChangeDeviceLabel,
  onOpenConflicts,
  onSimulateConflict,
}: StatusBarProps) {
  const [editingDevice, setEditingDevice] = useState(false);
  const [draftLabel, setDraftLabel] = useState(syncState.deviceLabel);
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveDevice = async () => {
    if (draftLabel.trim()) {
      await onChangeDeviceLabel(draftLabel.trim());
    }
    setEditingDevice(false);
  };

  const statusText = (() => {
    switch (syncState.status) {
      case 'mock':
        return 'Mode Mock';
      case 'synced':
        return 'Synchronisé NAS';
      case 'offline_pending':
        return `Hors-ligne · ${syncState.pendingCount} modif(s)`;
      case 'local_nas_unreachable':
        return 'Mode local (NAS injoignable)';
      case 'conflict':
        return `${syncState.conflictCount} conflit(s) à arbitrer`;
    }
  })();

  const statusClass =
    syncState.status === 'conflict'
      ? 'status-pill status-pill--danger'
      : syncState.status === 'offline_pending' || syncState.status === 'local_nas_unreachable'
        ? 'status-pill status-pill--warn'
        : 'status-pill status-pill--ok';

  return (
    <header className="status-bar" aria-label="État de synchronisation">
      <div className="status-bar__group">
        <strong>Carnet de Route</strong>
        <span className={statusClass}>
          {(syncState.status === 'offline_pending' ||
            syncState.status === 'local_nas_unreachable') && <WifiOff size={14} />}
          {statusText}
        </span>

        {syncState.conflictCount > 0 && (
          <button
            type="button"
            className="status-bar__btn"
            onClick={onOpenConflicts}
            style={{ background: 'var(--danger-bg)', borderColor: 'transparent' }}
          >
            <AlertTriangle size={14} />
            Arbitrer ({syncState.conflictCount})
          </button>
        )}
      </div>

      <div className="status-bar__group">
        {editingDevice ? (
          <span className="status-bar__group">
            <input
              aria-label="Nom de l'appareil"
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
              style={{
                width: 120,
                padding: '3px 8px',
                borderRadius: 6,
                border: '1px solid var(--border-strong)',
                background: 'var(--surface)',
                color: 'var(--ink)',
              }}
            />
            <button type="button" className="status-bar__btn" onClick={() => void handleSaveDevice()}>
              <Check size={14} />
              OK
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="status-bar__btn"
            onClick={() => {
              setDraftLabel(syncState.deviceLabel);
              setEditingDevice(true);
            }}
            title="Modifier le nom de cet appareil"
          >
            <Smartphone size={14} />
            {syncState.deviceLabel}
          </button>
        )}

        <button
          type="button"
          className="status-bar__btn"
          onClick={() => void handleSync()}
          disabled={syncing}
        >
          <RefreshCw size={14} />
          {syncing ? 'Synchro...' : 'Synchro'}
        </button>

        <button
          type="button"
          className="status-bar__btn"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
          title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
        >
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>

        {syncState.mode === 'mock' && onSimulateConflict && (
          <button type="button" className="status-bar__btn" onClick={() => void onSimulateConflict()}>
            Simuler conflit
          </button>
        )}

        <span style={{ opacity: 0.8, fontSize: '0.75rem' }}>v{appVersion}</span>
      </div>
    </header>
  );
}
