import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { APP_CONFIG } from '@/constants/config';
import { listOutboxItems } from '@/repositories/outbox.repository';
import { createStoreApiClient } from '@/services/api/retail-api';
import { useAppStore } from '@/store/app-store';
import { probeBackendHealth } from '@/sync/network-monitor';
import { OfflineSyncEngine } from '@/sync/sync-engine';

let sharedEngine: OfflineSyncEngine | null = null;

function getSharedSyncEngine(): OfflineSyncEngine {
  if (!sharedEngine) {
    sharedEngine = new OfflineSyncEngine(createStoreApiClient());
  }
  return sharedEngine;
}

export function useConnectivityMonitor() {
  const apiUrl = useAppStore((s) => s.apiUrl);
  const environment = useAppStore((s) => s.environment);
  const setConnectivity = useAppStore((s) => s.setConnectivity);
  const lastAutoSyncRef = useRef<number>(0);

  useEffect(() => {
    let active = true;

    const tryAutoSync = async (online: boolean, backendOk: boolean) => {
      const state = useAppStore.getState();
      if (
        !online ||
        !backendOk ||
        state.environment === 'DEMO' ||
        !state.session ||
        state.session.isDemo ||
        !state.companyId ||
        !state.storeId
      ) {
        return;
      }

      const now = Date.now();
      if (now - lastAutoSyncRef.current < 15000) return;

      const engine = getSharedSyncEngine();
      if (engine.isSyncing()) return;

      const outbox = await listOutboxItems(state.companyId, state.storeId);
      const hasRetryable = outbox.some(
        (i) => i.status === 'PENDING' || i.status === 'SYNCING' || i.status === 'FAILED',
      );
      if (!hasRetryable) return;

      lastAutoSyncRef.current = now;
      state.setSyncStats({ syncInProgress: true });
      try {
        const summary = await engine.runSyncCycle(state.companyId, state.storeId);
        const refreshed = await listOutboxItems(state.companyId, state.storeId);
        state.setSyncStats({
          syncInProgress: false,
          pendingCount: refreshed.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING').length,
          failedOrConflictCount: refreshed.filter(
            (i) => i.status === 'FAILED' || i.status === 'CONFLICT',
          ).length,
          lastSyncedAt: summary.syncedCount > 0 ? new Date().toISOString() : state.lastSyncedAt,
        });
        if (summary.authExpired) {
          state.setAuthExpired(true);
        }
      } catch {
        state.setSyncStats({ syncInProgress: false });
      }
    };

    const refresh = async (isConnected?: boolean | null) => {
      const online = isConnected ?? true;
      const backendOk =
        online && environment !== 'DEMO' && /^https?:\/\//i.test(apiUrl)
          ? await probeBackendHealth(apiUrl)
          : false;
      if (active) {
        setConnectivity(online, backendOk);
        await tryAutoSync(online, backendOk);
      }
    };

    const unsubscribe = NetInfo.addEventListener((state) => {
      void refresh(Boolean(state.isConnected && state.isInternetReachable !== false));
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void NetInfo.fetch().then((state) =>
          refresh(Boolean(state.isConnected && state.isInternetReachable !== false)),
        );
      }
    });

    const interval = setInterval(() => {
      void NetInfo.fetch().then((state) =>
        refresh(Boolean(state.isConnected && state.isInternetReachable !== false)),
      );
    }, APP_CONFIG.healthCheckIntervalMs);

    return () => {
      active = false;
      unsubscribe();
      appStateSub.remove();
      clearInterval(interval);
    };
  }, [apiUrl, environment, setConnectivity]);
}
