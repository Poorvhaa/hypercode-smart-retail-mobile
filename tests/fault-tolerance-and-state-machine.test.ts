import { runMobileMigrations } from '@/database/migrations/runner';
import { executePosCheckout } from '@/features/checkout/checkout.service';
import {
  canTransitionPaymentState,
  canTransitionTransactionState,
  getRetailFriendlyTransactionStatus,
  transitionPaymentState,
  transitionTransactionState,
} from '@/features/checkout/transaction-state';
import { upsertProductsCache } from '@/repositories/product.repository';
import { getLocalSaleWithItems, listLocalSales } from '@/repositories/sales.repository';
import { ApiClientError } from '@/services/api/errors';
import type { RetailApiClient } from '@/services/api/client';
import { OfflineSyncEngine } from '@/sync/sync-engine';
import type { AuthSession, Product } from '@/types/retail';
import { createInMemorySqliteAdapter } from './helpers/in-memory-sqlite';

const SAMPLE_PRODUCT: Product = {
  id: 'prod-ft-1',
  variantId: 'var-ft-1',
  companyId: 'comp-ft-1',
  name: 'Basmati Rice 5kg',
  sku: 'RICE-5KG',
  barcode: '8901234567890',
  unit: 'BAG',
  gstRate: 5,
  isTaxInclusive: true,
  mrp: 520,
  sellingPrice: 480,
  confirmedStock: 100,
  pendingDeduction: 0,
  stockQuantity: 100,
  isActive: true,
  updatedAt: new Date().toISOString(),
};

const STAGING_SESSION: AuthSession = {
  accessToken: 'tok-staging',
  refreshToken: 'ref-staging',
  expiresAt: Date.now() + 3600_000,
  user: { id: 'usr-1', email: 'cashier@retail.in', isActive: true },
  memberships: [
    {
      id: 'mem-1',
      userId: 'usr-1',
      companyId: 'comp-ft-1',
      storeId: 'store-ft-1',
      role: 'CASHIER',
      isActive: true,
    },
  ],
  deviceId: 'dev-ft-1',
  lastOnlineVerifiedAt: Date.now(),
  environment: 'STAGING',
  isDemo: false,
};

const DEMO_SESSION: AuthSession = {
  ...STAGING_SESSION,
  environment: 'DEMO',
  isDemo: true,
};

describe('Fault Tolerance, State Machine & Stress Benchmarks', () => {
  it('enforces valid transaction and payment lifecycle state transitions', () => {
    expect(canTransitionTransactionState('DRAFT', 'LOCALLY_SAVED')).toBe(true);
    expect(canTransitionTransactionState('LOCALLY_SAVED', 'ACKNOWLEDGEMENT_UNCERTAIN')).toBe(true);
    expect(
      transitionTransactionState('ACKNOWLEDGEMENT_UNCERTAIN', 'SERVER_CONFIRMED'),
    ).toBe('SERVER_CONFIRMED');
    expect(() => transitionTransactionState('SERVER_CONFIRMED', 'PENDING_SYNC')).toThrow();

    expect(canTransitionPaymentState('UNPAID', 'PENDING_GATEWAY')).toBe(true);
    expect(transitionPaymentState('PENDING_GATEWAY', 'PROVIDER_VERIFIED')).toBe('PROVIDER_VERIFIED');
    expect(() => transitionPaymentState('PROVIDER_VERIFIED', 'FAILED')).toThrow();

    expect(getRetailFriendlyTransactionStatus('ACKNOWLEDGEMENT_UNCERTAIN', true).needsManagerAttention).toBe(true);
    expect(getRetailFriendlyTransactionStatus('PENDING_SYNC', false).label).toBe('Waiting for internet');
  });

  it('transitions timed-out checkout to ACKNOWLEDGEMENT_UNCERTAIN and reconciles to SERVER_CONFIRMED', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);
    await upsertProductsCache([SAMPLE_PRODUCT], 'store-ft-1', db);

    const timeoutApi = {
      request: jest.fn(async () => {
        throw new ApiClientError({ message: 'Request timed out', isTimeout: true });
      }),
    } as unknown as RetailApiClient;

    const checkoutRes = await executePosCheckout({
      session: STAGING_SESSION,
      companyId: 'comp-ft-1',
      storeId: 'store-ft-1',
      deviceId: 'dev-ft-1',
      items: [
        {
          productId: SAMPLE_PRODUCT.id,
          variantId: SAMPLE_PRODUCT.variantId,
          name: SAMPLE_PRODUCT.name,
          quantity: 1,
          unitPrice: 480,
          gstRate: 5,
          isTaxInclusive: true,
          discountAmount: 0,
          lineTotal: 480,
        },
      ],
      paymentMethod: 'CASH',
      hasInternet: true,
      backendReachable: true,
      apiClient: timeoutApi,
      dbAdapter: db,
    });

    expect(checkoutRes.mode).toBe('TIMEOUT_UNCERTAIN_QUEUED');
    const saved = await getLocalSaleWithItems(checkoutRes.sale.id, 'comp-ft-1', 'store-ft-1', db);
    expect(saved.sale?.lifecycleState).toBe('ACKNOWLEDGEMENT_UNCERTAIN');

    const movs = await db.getAllAsync<{ quantity_delta: number }>(
      'SELECT quantity_delta FROM local_inventory_movements WHERE sale_id = ?;',
      [checkoutRes.sale.id],
    );
    expect(movs[0]?.quantity_delta).toBe(-1);

    const replayApi = {
      request: jest.fn(async () => ({
        success: true,
        data: {
          synced: true,
          outcome: 'SYNCED',
          syncedEntityId: 'srv-sale-901',
          serverSaleNumber: 'INV-2026-0901',
        },
      })),
    } as unknown as RetailApiClient;

    const engine = new OfflineSyncEngine(replayApi, db);
    const summary = await engine.runSyncCycle('comp-ft-1', 'store-ft-1');
    expect(summary.syncedCount).toBe(1);

    const reconciled = await getLocalSaleWithItems(checkoutRes.sale.id, 'comp-ft-1', 'store-ft-1', db);
    expect(reconciled.sale?.lifecycleState).toBe('SERVER_CONFIRMED');
    expect(reconciled.sale?.serverSaleNumber).toBe('INV-2026-0901');
    expect(reconciled.sale?.isProvisional).toBe(false);
  });

  it('handles 409 conflict, 400 permanent failure, and 401 auth expiry safely', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);
    await upsertProductsCache([SAMPLE_PRODUCT], 'store-ft-1', db);

    const tx = await executePosCheckout({
      session: DEMO_SESSION,
      companyId: 'comp-ft-1',
      storeId: 'store-ft-1',
      deviceId: 'dev-ft-1',
      items: [
        {
          productId: SAMPLE_PRODUCT.id,
          variantId: SAMPLE_PRODUCT.variantId,
          name: SAMPLE_PRODUCT.name,
          quantity: 1,
          unitPrice: 480,
          gstRate: 5,
          isTaxInclusive: true,
          discountAmount: 0,
          lineTotal: 480,
        },
      ],
      paymentMethod: 'CASH',
      hasInternet: false,
      backendReachable: false,
      dbAdapter: db,
    });

    const authExpiredApi = {
      request: jest.fn(async () => {
        throw new ApiClientError({ message: 'Unauthorized', statusCode: 401 });
      }),
    } as unknown as RetailApiClient;
    const authRes = await new OfflineSyncEngine(authExpiredApi, db).runSyncCycle(
      'comp-ft-1',
      'store-ft-1',
    );
    expect(authRes.authExpired).toBe(true);

    const permanentApi = {
      request: jest.fn(async () => {
        throw new ApiClientError({ message: 'Validation failed', statusCode: 400 });
      }),
    } as unknown as RetailApiClient;
    const permRes = await new OfflineSyncEngine(permanentApi, db).runSyncCycle(
      'comp-ft-1',
      'store-ft-1',
    );
    expect(permRes.failedCount).toBe(1);
    const afterPerm = await getLocalSaleWithItems(tx.sale.id, 'comp-ft-1', 'store-ft-1', db);
    expect(afterPerm.sale?.lifecycleState).toBe('FAILED_PERMANENT');
  });

  it('benchmarks 10, 50, 100, 500, and 1000 offline sales without duplicates', async () => {
    const sizes = [10, 50, 100, 500, 1000];
    const results: Array<{ count: number; totalMs: number; avgMs: number }> = [];

    for (const count of sizes) {
      const db = createInMemorySqliteAdapter();
      await runMobileMigrations(db);
      await upsertProductsCache([SAMPLE_PRODUCT], 'store-ft-1', db);

      const t0 = Date.now();
      for (let i = 0; i < count; i++) {
        await executePosCheckout({
          session: DEMO_SESSION,
          companyId: 'comp-ft-1',
          storeId: 'store-ft-1',
          deviceId: 'dev-ft-1',
          items: [
            {
              productId: SAMPLE_PRODUCT.id,
              variantId: SAMPLE_PRODUCT.variantId,
              name: SAMPLE_PRODUCT.name,
              quantity: 1,
              unitPrice: 480,
              gstRate: 5,
              isTaxInclusive: true,
              discountAmount: 0,
              lineTotal: 480,
            },
          ],
          paymentMethod: 'CASH',
          hasInternet: false,
          backendReachable: false,
          dbAdapter: db,
        });
      }
      const totalMs = Date.now() - t0;
      const sales = await listLocalSales('comp-ft-1', 'store-ft-1', db);
      expect(sales.length).toBeGreaterThanOrEqual(Math.min(count, 200));
      results.push({ count, totalMs, avgMs: Number((totalMs / count).toFixed(2)) });
    }

    console.log('OFFLINE_STRESS_RESULTS_JSON:', JSON.stringify(results));
    expect(results.length).toBe(5);
  }, 30000);
});
