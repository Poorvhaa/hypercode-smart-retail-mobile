import Constants from 'expo-constants';
import { getDatabase, type SqliteAdapter } from '@/database/client';
import { getLastCatalogueSyncTimestamp } from '@/features/catalogue/catalogue.service';
import { loadPrinterPreference } from '@/features/printing/thermal-printer.service';
import { listOutboxItems } from '@/repositories/outbox.repository';
import { useAppStore } from '@/store/app-store';

export interface RedactedDiagnosticsSnapshot {
  generatedAt: string;
  appName: string;
  appVersion: string;
  androidVersionCode: number | string;
  environment: string;
  backendReachable: boolean;
  hasInternet: boolean;
  companyId: string | null;
  storeId: string | null;
  storeName: string | null;
  role: string;
  deviceId: string | null;
  schemaVersion: number;
  lastCatalogueSyncedAt: string | null;
  lastOutboxSyncedAt: string | null;
  pendingOutboxCount: number;
  failedOrConflictOutboxCount: number;
  printerConfigured: boolean;
  printerName: string | null;
  printerPaperWidth: number | null;
}

export async function collectRedactedDiagnostics(
  dbOverride?: SqliteAdapter,
): Promise<RedactedDiagnosticsSnapshot> {
  const state = useAppStore.getState();
  const db = dbOverride ?? (await getDatabase());

  let schemaVersion = 0;
  try {
    const rows = await db.getAllAsync<{ version: number }>(
      'SELECT version FROM schema_migrations;',
    );
    schemaVersion = rows.reduce((max, r) => Math.max(max, Number(r.version) || 0), 0);
  } catch {
    schemaVersion = 0;
  }

  let pendingOutboxCount = state.pendingCount;
  let failedOrConflictOutboxCount = state.failedOrConflictCount;
  let lastCatalogueSyncedAt = state.lastCatalogueSyncedAt;

  if (state.companyId && state.storeId) {
    const [outbox, catTs] = await Promise.all([
      listOutboxItems(state.companyId, state.storeId, db),
      getLastCatalogueSyncTimestamp(state.companyId, state.storeId, db),
    ]);
    pendingOutboxCount = outbox.filter(
      (i) => i.status === 'PENDING' || i.status === 'SYNCING',
    ).length;
    failedOrConflictOutboxCount = outbox.filter(
      (i) => i.status === 'FAILED' || i.status === 'CONFLICT',
    ).length;
    lastCatalogueSyncedAt = catTs ?? lastCatalogueSyncedAt;
  }

  const printerConfig = await loadPrinterPreference().catch(() => null);

  return {
    generatedAt: new Date().toISOString(),
    appName: Constants.expoConfig?.name ?? 'HyperCode Smart Retail OS',
    appVersion: Constants.expoConfig?.version ?? '1.0.0',
    androidVersionCode: Constants.expoConfig?.android?.versionCode ?? 1,
    environment: state.environment,
    backendReachable: state.backendReachable,
    hasInternet: state.hasInternet,
    companyId: state.companyId,
    storeId: state.storeId,
    storeName: state.storeName,
    role: state.role,
    deviceId: state.session?.deviceId ?? null,
    schemaVersion,
    lastCatalogueSyncedAt,
    lastOutboxSyncedAt: state.lastSyncedAt,
    pendingOutboxCount,
    failedOrConflictOutboxCount,
    printerConfigured: Boolean(printerConfig),
    printerName: printerConfig?.name ?? null,
    printerPaperWidth: printerConfig?.paperWidth ?? null,
  };
}
