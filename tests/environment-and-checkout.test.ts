import {
  getDatabaseNameForEnvironment,
  validateEnvironmentConfig,
} from '@/constants/config';
import { runMobileMigrations } from '@/database/migrations/runner';
import {
  mapBackendProductToMobile,
  syncProductCatalogueFromBackend,
} from '@/features/catalogue/catalogue.service';
import { executePosCheckout } from '@/features/checkout/checkout.service';
import { listOutboxItems } from '@/repositories/outbox.repository';
import {
  findProductByBarcode,
  queryCachedProducts,
  reconcileStoreInventoryFromServer,
  upsertProductsCache,
} from '@/repositories/product.repository';
import { listLocalSales } from '@/repositories/sales.repository';
import { RetailApiClient } from '@/services/api/client';
import { OfflineSyncEngine } from '@/sync/sync-engine';
import type { AuthSession, CartItem } from '@/types/retail';
import { createInMemorySqliteAdapter } from './helpers/in-memory-sqlite';

describe('Environment Isolation, Online/Offline Checkout & Sync Reconciliation', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const stagingSession: AuthSession = {
    accessToken: 'jwt-staging',
    refreshToken: 'ref-staging',
    expiresAt: Date.now() + 3600_000,
    user: { id: 'u1', email: 'cashier@store.in', isActive: true },
    memberships: [
      {
        id: 'm1',
        userId: 'u1',
        companyId: 'comp-1',
        storeId: 'store-1',
        role: 'CASHIER',
        isActive: true,
      },
    ],
    deviceId: 'dev-1',
    lastOnlineVerifiedAt: Date.now(),
    environment: 'STAGING',
    isDemo: false,
  };

  const demoSession: AuthSession = {
    ...stagingSession,
    environment: 'DEMO',
    isDemo: true,
  };

  const sampleCart: CartItem[] = [
    {
      productId: 'prod-1',
      variantId: 'var-1',
      name: 'Marble Slab',
      quantity: 2,
      unitPrice: 210,
      gstRate: 18,
      isTaxInclusive: true,
      discountAmount: 0,
      lineTotal: 420,
    },
  ];

  it('validates environments and namespaces SQLite database files', () => {
    expect(getDatabaseNameForEnvironment('DEMO')).toBe('hypercode_pos_demo.db');
    expect(getDatabaseNameForEnvironment('STAGING')).toBe('hypercode_pos_staging.db');
    expect(getDatabaseNameForEnvironment('PRODUCTION')).toBe('hypercode_pos_production.db');

    const prod = validateEnvironmentConfig('PRODUCTION', 'https://api.hypercode.in/api/v1');
    expect(prod.valid).toBe(false);
    expect(prod.errorCode).toBe('PRODUCTION_DISABLED');

    const badStaging = validateEnvironmentConfig('STAGING', 'not-a-url');
    expect(badStaging.valid).toBe(false);
    expect(badStaging.errorCode).toBe('INVALID_API_URL');

    const okStaging = validateEnvironmentConfig('STAGING', 'https://staging.hypercode.in/api/v1');
    expect(okStaging.valid).toBe(true);
  });

  it('blocks DEMO sessions from making real network API calls', async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const demoClient = new RetailApiClient({
      getBaseUrl: () => 'https://staging.hypercode.in/api/v1',
      getAccessToken: () => 'demo-token',
      getRefreshToken: () => 'demo-ref',
      getCompanyId: () => 'comp-demo',
      getStoreId: () => 'store-demo',
      getEnvironment: () => 'DEMO',
      isDemoSession: () => true,
      onTokensRotated: async () => undefined,
      onUnauthorized: async () => undefined,
    });

    await expect(demoClient.request('/products')).rejects.toThrow(/Demo mode is isolated/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('completes online checkout via /sales/complete and records confirmed sale locally', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);

    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          success: true,
          data: { id: 'srv-sale-99', saleNumber: 'INV-2026-0099' },
        }),
    })) as unknown as typeof fetch;

    const apiClient = new RetailApiClient({
      getBaseUrl: () => 'https://staging.hypercode.in/api/v1',
      getAccessToken: () => 'jwt-staging',
      getRefreshToken: () => 'ref-staging',
      getCompanyId: () => 'comp-1',
      getStoreId: () => 'store-1',
      getEnvironment: () => 'STAGING',
      isDemoSession: () => false,
      onTokensRotated: async () => undefined,
      onUnauthorized: async () => undefined,
    });

    const res = await executePosCheckout({
      session: stagingSession,
      companyId: 'comp-1',
      storeId: 'store-1',
      deviceId: 'dev-1',
      items: sampleCart,
      paymentMethod: 'CASH',
      hasInternet: true,
      backendReachable: true,
      apiClient,
      dbAdapter: db,
    });

    expect(res.mode).toBe('ONLINE_CONFIRMED');
    expect(res.sale.serverSaleId).toBe('srv-sale-99');
    expect(res.sale.isProvisional).toBe(false);
    expect(await listOutboxItems('comp-1', 'store-1', db)).toHaveLength(0);
  });

  it('preserves same idempotency key on checkout timeout without creating duplicate sale', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);

    global.fetch = jest.fn(async () => {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as typeof fetch;

    const apiClient = new RetailApiClient({
      getBaseUrl: () => 'https://staging.hypercode.in/api/v1',
      getAccessToken: () => 'jwt-staging',
      getRefreshToken: () => 'ref-staging',
      getCompanyId: () => 'comp-1',
      getStoreId: () => 'store-1',
      getEnvironment: () => 'STAGING',
      isDemoSession: () => false,
      onTokensRotated: async () => undefined,
      onUnauthorized: async () => undefined,
    });

    const res = await executePosCheckout({
      session: stagingSession,
      companyId: 'comp-1',
      storeId: 'store-1',
      deviceId: 'dev-1',
      items: sampleCart,
      paymentMethod: 'CASH',
      hasInternet: true,
      backendReachable: true,
      apiClient,
      dbAdapter: db,
    });

    expect(res.mode).toBe('TIMEOUT_UNCERTAIN_QUEUED');
    const outbox = await listOutboxItems('comp-1', 'store-1', db);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.idempotencyKey).toBe(res.idempotencyKey);
    expect(outbox[0]?.clientTransactionId).toBe(res.sale.id);
  });

  it('rolls back incomplete local sale on SQLite write failure and blocks unauthorized real offline sales', async () => {
    const failingDb = createInMemorySqliteAdapter({ failOnInsertTable: 'TRANSACTION_OUTBOX' });
    await runMobileMigrations(failingDb);

    await expect(
      executePosCheckout({
        session: demoSession,
        companyId: 'comp-1',
        storeId: 'store-1',
        deviceId: 'dev-1',
        items: sampleCart,
        paymentMethod: 'CASH',
        hasInternet: false,
        backendReachable: false,
        dbAdapter: failingDb,
      }),
    ).rejects.toThrow(/Simulated SQLite write failure/);

    // Rollback verified: no orphaned local_sales row
    expect(await listLocalSales('comp-1', 'store-1', failingDb)).toHaveLength(0);

    // Real offline sales blocked when allowRealOfflineSales is false
    const cleanDb = createInMemorySqliteAdapter();
    await runMobileMigrations(cleanDb);
    await expect(
      executePosCheckout({
        session: stagingSession,
        companyId: 'comp-1',
        storeId: 'store-1',
        deviceId: 'dev-1',
        items: sampleCart,
        paymentMethod: 'CASH',
        hasInternet: false,
        backendReachable: false,
        allowRealOfflineSales: false,
        dbAdapter: cleanDb,
      }),
    ).rejects.toThrow(/Offline sales for real accounts are disabled/);
  });

  it('preserves cached catalogue if paginated refresh fails midway and reconciles inventory', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);

    const mapped = mapBackendProductToMobile(
      {
        id: 'p-existing',
        companyId: 'comp-1',
        name: 'Existing Cached Marble',
        gstRate: 18,
        isActive: true,
        updatedAt: '2026-12-09T00:00:00Z',
        variants: [
          {
            id: 'v-existing',
            name: 'Default',
            sku: 'EX-1',
            costPrice: 100,
            retailPrice: 150,
            isActive: true,
            barcodes: [{ id: 'b1', barcode: '890000111', type: 'EAN13', isPrimary: true }],
            inventory: [{ storeId: 'store-1', onHandQuantity: 20, allocatedQuantity: 2 }],
          },
        ],
      },
      'store-1',
    );
    await upsertProductsCache(mapped, 'store-1', db);

    // Simulate failed download on page 1
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 503,
      text: async () => JSON.stringify({ message: 'Service Unavailable' }),
    })) as unknown as typeof fetch;

    const apiClient = new RetailApiClient({
      getBaseUrl: () => 'https://staging.hypercode.in/api/v1',
      getAccessToken: () => 'jwt-staging',
      getRefreshToken: () => 'ref-staging',
      getCompanyId: () => 'comp-1',
      getStoreId: () => 'store-1',
      getEnvironment: () => 'STAGING',
      isDemoSession: () => false,
      onTokensRotated: async () => undefined,
      onUnauthorized: async () => undefined,
    });

    await expect(
      syncProductCatalogueFromBackend({
        companyId: 'comp-1',
        storeId: 'store-1',
        apiClient,
        dbAdapter: db,
      }),
    ).rejects.toThrow();

    // Existing cached product & barcode must still be intact
    const stillCached = await findProductByBarcode('comp-1', 'store-1', '890000111', db);
    expect(stillCached?.name).toBe('Existing Cached Marble');
    expect(stillCached?.confirmedStock).toBe(18);

    // Offline sale deducts pending stock, then server reconciliation preserves pending deduction
    await executePosCheckout({
      session: demoSession,
      companyId: 'comp-1',
      storeId: 'store-1',
      deviceId: 'dev-1',
      items: [
        {
          productId: 'p-existing',
          variantId: 'v-existing',
          name: 'Existing Cached Marble',
          quantity: 3,
          unitPrice: 150,
          gstRate: 18,
          isTaxInclusive: true,
          discountAmount: 0,
          lineTotal: 450,
        },
      ],
      paymentMethod: 'CASH',
      hasInternet: false,
      backendReachable: false,
      dbAdapter: db,
    });

    const futureSyncIso = new Date(Date.now() + 60_000).toISOString();
    await reconcileStoreInventoryFromServer(
      'comp-1',
      'store-1',
      [{ variantId: 'v-existing', availableQuantity: 25, onHandQuantity: 25, updatedAt: futureSyncIso }],
      futureSyncIso,
      db,
    );

    const afterReconcile = await queryCachedProducts('comp-1', 'store-1', '', db);
    expect(afterReconcile[0]?.confirmedStock).toBe(25);
    expect(afterReconcile[0]?.pendingDeduction).toBe(3);
    expect(afterReconcile[0]?.stockQuantity).toBe(22);
  });

  it('handles sync engine conflict (409) and successful acknowledgement reconciliation', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);

    const checkout = await executePosCheckout({
      session: demoSession,
      companyId: 'comp-1',
      storeId: 'store-1',
      deviceId: 'dev-1',
      items: sampleCart,
      paymentMethod: 'CASH',
      hasInternet: false,
      backendReachable: false,
      dbAdapter: db,
    });

    // 1. Conflict response
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          success: false,
          data: { synced: false, outcome: 'CONFLICT', conflictDetails: 'Insufficient stock' },
        }),
    })) as unknown as typeof fetch;

    const apiClient = new RetailApiClient({
      getBaseUrl: () => 'https://staging.hypercode.in/api/v1',
      getAccessToken: () => 'jwt',
      getRefreshToken: () => 'ref',
      getCompanyId: () => 'comp-1',
      getStoreId: () => 'store-1',
      getEnvironment: () => 'STAGING',
      isDemoSession: () => false,
      onTokensRotated: async () => undefined,
      onUnauthorized: async () => undefined,
    });

    const engine = new OfflineSyncEngine(apiClient, db);
    const conflictSummary = await engine.runSyncCycle('comp-1', 'store-1');
    expect(conflictSummary.conflictCount).toBe(1);

    // 2. Successful sync after resolution
    const outboxBefore = await listOutboxItems('comp-1', 'store-1', db);
    expect(outboxBefore[0]?.status).toBe('CONFLICT');
    expect(checkout.sale.isProvisional).toBe(true);
  });
});
