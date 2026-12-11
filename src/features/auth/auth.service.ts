import { validateEnvironmentConfig } from '@/constants/config';
import { setDatabaseEnvironment } from '@/database/client';
import {
  clearSecureSession,
  getOrCreateDeviceId,
  saveEnvironmentSelection,
  saveSecureSession,
} from '@/security/secure-storage';
import { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient } from '@/services/api/retail-api';
import type {
  AppEnvironment,
  AuthSession,
  AuthorizedStore,
  Company,
  NormalizedRole,
  StoreMembership,
  User,
  UserRole,
} from '@/types/retail';

export function normalizeUserRole(rawRole?: UserRole | null): NormalizedRole {
  const upper = String(rawRole || 'CASHIER').trim().toUpperCase();
  if (upper === 'OWNER' || upper === 'ADMIN') {
    return 'OWNER';
  }
  if (
    upper === 'MANAGER' ||
    upper === 'STORE_MANAGER' ||
    upper === 'INVENTORY_LEAD' ||
    upper === 'INVENTORY_CLERK' ||
    upper === 'ACCOUNTANT'
  ) {
    return 'MANAGER';
  }
  return 'CASHIER';
}

export function getActiveRoleForCompany(
  memberships: StoreMembership[],
  companyId: string | null,
  storeId: string | null,
): NormalizedRole {
  const active = memberships.filter((m) => m.isActive);
  if (!companyId) return 'CASHIER';

  const exactStore = active.find(
    (m) =>
      m.companyId.toLowerCase() === companyId.toLowerCase() &&
      storeId &&
      m.storeId?.toLowerCase() === storeId.toLowerCase(),
  );
  if (exactStore) return normalizeUserRole(exactStore.role);

  const companyLevel = active.find((m) => m.companyId.toLowerCase() === companyId.toLowerCase());
  return normalizeUserRole(companyLevel?.role);
}

export function getPermissions(role: NormalizedRole) {
  return {
    canBillPos: true,
    canViewProducts: true,
    canManageProducts: role === 'OWNER' || role === 'MANAGER',
    canAdjustInventory: role === 'OWNER' || role === 'MANAGER',
    canManageSuppliers: role === 'OWNER' || role === 'MANAGER',
    canManagePurchases: role === 'OWNER' || role === 'MANAGER',
    canManageExpenses: role === 'OWNER' || role === 'MANAGER',
    canViewReports: role === 'OWNER' || role === 'MANAGER',
    canManageTax: role === 'OWNER' || role === 'MANAGER',
    canManageStaff: role === 'OWNER' || role === 'MANAGER',
    canDeleteStaff: role === 'OWNER',
    canManageSettings: role === 'OWNER' || role === 'MANAGER',
    canProcessRefunds: role === 'OWNER' || role === 'MANAGER',
    canViewDiagnostics: role === 'OWNER' || role === 'MANAGER',
  };
}

interface BackendLoginResponse {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  expiresAt?: number;
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
    fullName?: string;
    phone?: string;
    isActive?: boolean;
  };
  companyId?: string;
  storeId?: string;
  role?: string;
  memberships?: StoreMembership[];
}

export async function loginWithEmailPassword(params: {
  email: string;
  password: string;
  environment: AppEnvironment;
  customApiUrl?: string;
}): Promise<AuthSession> {
  const validation = validateEnvironmentConfig(params.environment, params.customApiUrl);
  if (!validation.valid) {
    throw new ApiClientError({
      message: validation.errorMessage || 'Invalid environment configuration.',
      code: validation.errorCode || 'MISSING_CONFIG',
    });
  }

  if (params.environment === 'DEMO') {
    throw new ApiClientError({
      message: 'Real account login is disabled in DEMO mode. Switch to STAGING or use Demo Sandbox.',
      code: 'DEMO_NETWORK_BLOCKED',
    });
  }

  const client = new RetailApiClient({
    getBaseUrl: () => validation.apiUrl,
    getAccessToken: () => null,
    getRefreshToken: () => null,
    getCompanyId: () => null,
    getStoreId: () => null,
    getEnvironment: () => params.environment,
    isDemoSession: () => false,
    onTokensRotated: async () => undefined,
    onUnauthorized: async () => undefined,
  });

  const res = await client.request<BackendLoginResponse>('/auth/login', {
    method: 'POST',
    body: { email: params.email.trim(), password: params.password },
    skipAuth: true,
    skipTenantHeaders: true,
  });

  const data = res.data;
  if (!data?.accessToken || !data?.user) {
    throw new ApiClientError({
      message: 'Invalid login response from backend.',
      code: 'INVALID_RESPONSE',
    });
  }

  const deviceId = await getOrCreateDeviceId();
  const now = Date.now();
  const fullName =
    data.user.fullName ||
    [data.user.firstName, data.user.lastName].filter(Boolean).join(' ').trim() ||
    data.user.email;

  const user: User = {
    id: data.user.id,
    email: data.user.email,
    firstName: data.user.firstName,
    lastName: data.user.lastName,
    fullName,
    phone: data.user.phone,
    isActive: data.user.isActive !== false,
  };

  const session: AuthSession = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? '',
    expiresAt: data.expiresAt ? data.expiresAt * 1000 : now + (data.expiresIn ?? 3600) * 1000,
    user,
    memberships: data.memberships ?? [],
    deviceId,
    lastOnlineVerifiedAt: now,
    environment: params.environment,
    isDemo: false,
  };

  setDatabaseEnvironment(params.environment);
  await saveEnvironmentSelection(params.environment, params.customApiUrl ?? validation.apiUrl);
  await saveSecureSession(session);
  return session;
}

export async function createIsolatedDemoSession(): Promise<AuthSession> {
  const deviceId = await getOrCreateDeviceId();
  const now = Date.now();
  const demoSession: AuthSession = {
    accessToken: 'demo-isolated-sandbox-token',
    refreshToken: 'demo-isolated-sandbox-refresh',
    expiresAt: now + 24 * 3600 * 1000,
    user: {
      id: 'demo-user-001',
      email: 'owner@hypercode-demo.in',
      firstName: 'Demo',
      lastName: 'Owner',
      fullName: 'Demo Store Owner',
      isActive: true,
    },
    memberships: [
      {
        id: 'mem-demo-001',
        userId: 'demo-user-001',
        companyId: 'comp-demo-001',
        companyName: 'HyperCode Marble & Retail Demo',
        storeId: 'store-demo-001',
        storeName: 'Koramangala Flagship Store',
        storeCode: 'BLR-01',
        role: 'OWNER',
        isActive: true,
      },
      {
        id: 'mem-demo-002',
        userId: 'demo-user-001',
        companyId: 'comp-demo-001',
        companyName: 'HyperCode Marble & Retail Demo',
        storeId: 'store-demo-002',
        storeName: 'Indiranagar Express Counter',
        storeCode: 'BLR-02',
        role: 'MANAGER',
        isActive: true,
      },
    ],
    deviceId,
    lastOnlineVerifiedAt: now,
    environment: 'DEMO',
    isDemo: true,
  };

  setDatabaseEnvironment('DEMO');
  await saveEnvironmentSelection('DEMO', null);
  await saveSecureSession(demoSession);
  return demoSession;
}

export async function logoutCurrentSession(session: AuthSession | null, hasInternet: boolean): Promise<void> {
  if (session && !session.isDemo && session.environment !== 'DEMO' && hasInternet) {
    try {
      const client = createStoreApiClient();
      await client.request('/auth/logout', { method: 'POST' });
    } catch {
      // Best-effort remote logout; local SecureStore session must still be cleared
    }
  }
  // Note: Local SQLite pending outbox & sales are preserved for audit/sync continuity.
  await clearSecureSession();
}

export async function fetchAuthorizedCompanyProfile(): Promise<Company | null> {
  const client = createStoreApiClient();
  const res = await client.request<Company>('/company/profile');
  return res.data ?? null;
}

export async function fetchAuthorizedStores(companyId: string): Promise<AuthorizedStore[]> {
  const client = createStoreApiClient();
  const res = await client.request<
    { id: string; name: string; code?: string; address?: string; phone?: string; isActive?: boolean }[]
  >('/company/stores');
  return (res.data ?? []).map((s) => ({
    id: s.id,
    companyId,
    name: s.name,
    code: s.code,
    address: s.address,
    phone: s.phone,
    isActive: s.isActive !== false,
  }));
}
