import * as SecureStore from 'expo-secure-store';
import { APP_CONFIG } from '@/constants/config';
import type { SupportedLocale } from '@/i18n';
import type { AppEnvironment, AuthSession } from '@/types/retail';
import { generateUuid } from '@/utils/id';

const STORAGE_KEYS = {
  SESSION: 'hcr_mobile_session_v1',
  DEVICE_ID: 'hcr_mobile_device_id_v1',
  ACTIVE_COMPANY: 'hcr_mobile_company_id_v1',
  ACTIVE_STORE: 'hcr_mobile_store_id_v1',
  ENVIRONMENT: 'hcr_mobile_env_v1',
  CUSTOM_API_URL: 'hcr_mobile_api_url_v1',
  LOCALE: 'hcr_mobile_locale_v1',
} as const;

export interface SecureVaultAdapter {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const defaultAdapter: SecureVaultAdapter = {
  getItemAsync: (key) => SecureStore.getItemAsync(key, SECURE_STORE_OPTIONS),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, SECURE_STORE_OPTIONS),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key, SECURE_STORE_OPTIONS),
};

export async function getOrCreateDeviceId(adapter: SecureVaultAdapter = defaultAdapter): Promise<string> {
  const existing = await adapter.getItemAsync(STORAGE_KEYS.DEVICE_ID);
  if (existing) return existing;
  const generated = `dev-${generateUuid()}`;
  await adapter.setItemAsync(STORAGE_KEYS.DEVICE_ID, generated);
  return generated;
}

export async function saveSecureSession(
  session: AuthSession,
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<void> {
  await adapter.setItemAsync(STORAGE_KEYS.SESSION, JSON.stringify(session));
}

export async function loadSecureSession(
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<AuthSession | null> {
  const raw = await adapter.getItemAsync(STORAGE_KEYS.SESSION);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export async function clearSecureSession(
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<void> {
  await adapter.deleteItemAsync(STORAGE_KEYS.SESSION);
  await adapter.deleteItemAsync(STORAGE_KEYS.ACTIVE_COMPANY);
  await adapter.deleteItemAsync(STORAGE_KEYS.ACTIVE_STORE);
}

export async function saveTenantSelection(
  companyId: string | null,
  storeId: string | null,
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<void> {
  if (companyId) {
    await adapter.setItemAsync(STORAGE_KEYS.ACTIVE_COMPANY, companyId);
  } else {
    await adapter.deleteItemAsync(STORAGE_KEYS.ACTIVE_COMPANY);
  }
  if (storeId) {
    await adapter.setItemAsync(STORAGE_KEYS.ACTIVE_STORE, storeId);
  } else {
    await adapter.deleteItemAsync(STORAGE_KEYS.ACTIVE_STORE);
  }
}

export async function loadTenantSelection(
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<{ companyId: string | null; storeId: string | null }> {
  const [companyId, storeId] = await Promise.all([
    adapter.getItemAsync(STORAGE_KEYS.ACTIVE_COMPANY),
    adapter.getItemAsync(STORAGE_KEYS.ACTIVE_STORE),
  ]);
  return { companyId, storeId };
}

export async function saveEnvironmentSelection(
  env: AppEnvironment,
  customApiUrl?: string | null,
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<void> {
  await adapter.setItemAsync(STORAGE_KEYS.ENVIRONMENT, env);
  if (customApiUrl !== undefined) {
    if (customApiUrl) {
      await adapter.setItemAsync(STORAGE_KEYS.CUSTOM_API_URL, customApiUrl);
    } else {
      await adapter.deleteItemAsync(STORAGE_KEYS.CUSTOM_API_URL);
    }
  }
}

export async function loadEnvironmentSelection(
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<{ environment: AppEnvironment; customApiUrl: string | null }> {
  const [envRaw, customApiUrl] = await Promise.all([
    adapter.getItemAsync(STORAGE_KEYS.ENVIRONMENT),
    adapter.getItemAsync(STORAGE_KEYS.CUSTOM_API_URL),
  ]);
  const environment: AppEnvironment =
    envRaw === 'STAGING' ? 'STAGING' : envRaw === 'PRODUCTION' ? 'PRODUCTION' : APP_CONFIG.defaultEnvironment;
  return { environment, customApiUrl };
}

export async function saveLocaleSelection(
  locale: SupportedLocale,
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<void> {
  await adapter.setItemAsync(STORAGE_KEYS.LOCALE, locale);
}

export async function loadLocaleSelection(
  adapter: SecureVaultAdapter = defaultAdapter,
): Promise<SupportedLocale> {
  const raw = await adapter.getItemAsync(STORAGE_KEYS.LOCALE);
  if (raw === 'hi' || raw === 'gu' || raw === 'en') return raw;
  return 'en';
}

export function isOfflineRealTransactionAllowed(
  session: AuthSession | null,
  allowRealOfflineSales: boolean = APP_CONFIG.allowRealOfflineSales,
): boolean {
  if (!session) return false;
  if (session.isDemo || session.environment === 'DEMO') return true;
  return allowRealOfflineSales;
}

export interface OfflineAuthEvaluation {
  allowed: boolean;
  reason:
    | 'AUTHORIZED'
    | 'NO_PRIOR_SESSION'
    | 'DEVICE_MISMATCH'
    | 'OFFLINE_LEASE_EXPIRED'
    | 'USER_INACTIVE';
  expiresAt: number | null;
}

/**
 * Enforces strict offline authorization:
 * - Never allows first-time login without prior verified online session.
 * - Requires device binding match.
 * - Enforces explicit offline window expiry (default 24h from last online verification).
 */
export function evaluateOfflineAuthorization(
  session: AuthSession | null,
  currentDeviceId: string,
  nowMs: number = Date.now(),
  maxOfflineHours: number = APP_CONFIG.offlineAuthMaxHours,
): OfflineAuthEvaluation {
  if (!session || !session.accessToken || !session.lastOnlineVerifiedAt) {
    return { allowed: false, reason: 'NO_PRIOR_SESSION', expiresAt: null };
  }
  if (!session.user?.isActive) {
    return { allowed: false, reason: 'USER_INACTIVE', expiresAt: null };
  }
  if (session.deviceId !== currentDeviceId) {
    return { allowed: false, reason: 'DEVICE_MISMATCH', expiresAt: null };
  }
  const leaseExpiresAt = session.lastOnlineVerifiedAt + maxOfflineHours * 60 * 60 * 1000;
  if (nowMs > leaseExpiresAt) {
    return { allowed: false, reason: 'OFFLINE_LEASE_EXPIRED', expiresAt: leaseExpiresAt };
  }
  return { allowed: true, reason: 'AUTHORIZED', expiresAt: leaseExpiresAt };
}
