import { saveSecureSession } from '@/security/secure-storage';
import { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { useAppStore } from '@/store/app-store';

export function requireApiData<T>(data: T | undefined, context: string): T {
  if (data === undefined || data === null) {
    throw new ApiClientError({
      message: `Empty server response while ${context}.`,
      code: 'INVALID_RESPONSE',
    });
  }
  return data;
}

export function createStoreApiClient(): RetailApiClient {
  return new RetailApiClient({
    getBaseUrl: () => useAppStore.getState().apiUrl,
    getAccessToken: () => useAppStore.getState().session?.accessToken ?? null,
    getRefreshToken: () => useAppStore.getState().session?.refreshToken ?? null,
    getCompanyId: () => useAppStore.getState().companyId,
    getStoreId: () => useAppStore.getState().storeId,
    getEnvironment: () => useAppStore.getState().environment,
    isDemoSession: () => Boolean(useAppStore.getState().session?.isDemo),
    onTokensRotated: async (tokens) => {
      const current = useAppStore.getState().session;
      if (!current) return;
      const updated = {
        ...current,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt ?? current.expiresAt,
        lastOnlineVerifiedAt: Date.now(),
      };
      await saveSecureSession(updated);
      useAppStore.getState().setSession(updated);
    },
    onUnauthorized: async () => {
      useAppStore.getState().setAuthExpired(true);
    },
  });
}
