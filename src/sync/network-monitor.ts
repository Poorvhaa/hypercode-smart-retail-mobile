import { getHealthUrl } from '@/constants/config';

export type SystemHealthStatus =
  | 'ONLINE_SYNCED'
  | 'NO_INTERNET'
  | 'BACKEND_UNREACHABLE'
  | 'AUTH_EXPIRED'
  | 'SYNC_IN_PROGRESS'
  | 'PENDING_SYNC'
  | 'SYNC_FAILED';

export interface ConnectivitySnapshot {
  hasInternet: boolean;
  backendReachable: boolean;
  authExpired: boolean;
  syncInProgress: boolean;
  pendingCount: number;
  failedOrConflictCount: number;
}

export function deriveSystemHealthStatus(snapshot: ConnectivitySnapshot): SystemHealthStatus {
  if (snapshot.authExpired) return 'AUTH_EXPIRED';
  if (!snapshot.hasInternet) return 'NO_INTERNET';
  if (!snapshot.backendReachable) return 'BACKEND_UNREACHABLE';
  if (snapshot.syncInProgress) return 'SYNC_IN_PROGRESS';
  if (snapshot.failedOrConflictCount > 0) return 'SYNC_FAILED';
  if (snapshot.pendingCount > 0) return 'PENDING_SYNC';
  return 'ONLINE_SYNCED';
}

export async function probeBackendHealth(
  apiUrl: string,
  timeoutMs = 5000,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(getHealthUrl(apiUrl), {
      method: 'GET',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
