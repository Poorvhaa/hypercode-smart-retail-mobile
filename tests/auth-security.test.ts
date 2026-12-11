import { getActiveRoleForCompany, getPermissions, normalizeUserRole } from '@/features/auth/auth.service';
import { evaluateOfflineAuthorization } from '@/security/secure-storage';
import type { AuthSession } from '@/types/retail';

describe('Auth & Offline Security Policy', () => {
  const baseSession: AuthSession = {
    accessToken: 'jwt-abc',
    refreshToken: 'ref-abc',
    expiresAt: Date.now() + 3600_000,
    user: { id: 'u1', email: 'owner@store.in', isActive: true },
    memberships: [
      {
        id: 'm1',
        userId: 'u1',
        companyId: 'comp-1',
        storeId: 'store-1',
        role: 'OWNER',
        isActive: true,
      },
      {
        id: 'm2',
        userId: 'u1',
        companyId: 'comp-2',
        storeId: 'store-2',
        role: 'CASHIER',
        isActive: true,
      },
    ],
    deviceId: 'dev-123',
    lastOnlineVerifiedAt: 1_700_000_000_000,
    environment: 'STAGING',
    isDemo: false,
  };

  it('blocks first-time offline access with no prior session', () => {
    const res = evaluateOfflineAuthorization(null, 'dev-123', 1_700_000_000_000);
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('NO_PRIOR_SESSION');
  });

  it('blocks offline access when device binding mismatches', () => {
    const res = evaluateOfflineAuthorization(baseSession, 'dev-other', 1_700_000_100_000);
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('DEVICE_MISMATCH');
  });

  it('blocks offline access when 24h lease expires', () => {
    const expiredTime = baseSession.lastOnlineVerifiedAt + 25 * 60 * 60 * 1000;
    const res = evaluateOfflineAuthorization(baseSession, 'dev-123', expiredTime, 24);
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('OFFLINE_LEASE_EXPIRED');
  });

  it('allows offline access within valid lease and matching device', () => {
    const validTime = baseSession.lastOnlineVerifiedAt + 2 * 60 * 60 * 1000;
    const res = evaluateOfflineAuthorization(baseSession, 'dev-123', validTime, 24);
    expect(res.allowed).toBe(true);
    expect(res.reason).toBe('AUTHORIZED');
  });

  it('enforces tenant-scoped roles and permissions', () => {
    expect(normalizeUserRole('INVENTORY_CLERK')).toBe('MANAGER');
    const roleComp1 = getActiveRoleForCompany(baseSession.memberships, 'comp-1', 'store-1');
    const roleComp2 = getActiveRoleForCompany(baseSession.memberships, 'comp-2', 'store-2');
    expect(roleComp1).toBe('OWNER');
    expect(roleComp2).toBe('CASHIER');
    expect(getPermissions(roleComp1).canManageProducts).toBe(true);
    expect(getPermissions(roleComp2).canManageProducts).toBe(false);
  });
});
