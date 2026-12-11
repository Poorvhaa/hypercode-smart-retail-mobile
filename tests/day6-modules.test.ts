import type { SqliteAdapter } from '@/database/client';
import { runMobileMigrations } from '@/database/migrations/runner';
import { getPermissions } from '@/features/auth/auth.service';
import { collectRedactedDiagnostics } from '@/features/diagnostics/diagnostics.service';
import { createExpenseOnline } from '@/features/expenses/expenses.service';
import { adjustStockOnline, createPurchaseDraft } from '@/features/inventory/inventory.service';
import {
  checkDuplicateSkuOrBarcode,
  createProductOnlineOrDemo,
  deleteOrArchiveProductOnlineOrDemo,
  updateProductOnlineOrDemo,
} from '@/features/products/products.service';
import { getLocalPendingReportSummary } from '@/features/reports/reports.service';
import { createReturnOnline, processReturnRefundOnline } from '@/features/returns/returns.service';
import { createStaffMemberOnline } from '@/features/staff/staff.service';
import { createSupplierOnlineOrDemo, listSuppliers } from '@/features/suppliers/suppliers.service';
import { t } from '@/i18n';
import { createAtomicLocalSaleAndOutbox } from '@/repositories/sales.repository';
import { RetailApiClient } from '@/services/api/client';
import { useAppStore } from '@/store/app-store';
import { createInMemorySqliteAdapter } from './helpers/in-memory-sqlite';

function createMockClient(handler: (path: string, init: RequestInit | undefined) => unknown): RetailApiClient {
  global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace('https://staging-api.example.com/api/v1', '');
    const data = handler(path, init);
    return new Response(JSON.stringify({ success: true, data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  return new RetailApiClient({
    getBaseUrl: () => 'https://staging-api.example.com/api/v1',
    getAccessToken: () => 'jwt-test-token',
    getRefreshToken: () => 'refresh-test-token',
    getCompanyId: () => 'comp-1',
    getStoreId: () => 'store-1',
    getEnvironment: () => 'STAGING',
    isDemoSession: () => false,
    onTokensRotated: async () => undefined,
    onUnauthorized: async () => undefined,
  });
}

describe('Day 6 & Day 7 Modules — Products, Inventory, Suppliers, Purchasing, Returns, Expenses, Staff, Diagnostics, i18n', () => {
  let db: SqliteAdapter;

  beforeEach(async () => {
    db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);
  });

  it('enforces duplicate SKU/barcode detection and DEMO product lifecycle', async () => {
    const prod = await createProductOnlineOrDemo({
      companyId: 'comp-demo-001',
      storeId: 'store-demo-001',
      name: 'Test Marble Tile',
      sku: 'MRB-TEST-01',
      barcode: '8901234567890',
      costPrice: 100,
      retailPrice: 150,
      isDemo: true,
      db,
    });
    expect(prod.name).toBe('Test Marble Tile');

    const dup = await checkDuplicateSkuOrBarcode({
      companyId: 'comp-demo-001',
      storeId: 'store-demo-001',
      sku: 'mrb-test-01',
      barcode: '8901234567890',
      db,
    });
    expect(dup.duplicateSku?.id).toBe(prod.id);
    expect(dup.duplicateBarcode?.id).toBe(prod.id);

    await expect(
      createProductOnlineOrDemo({
        companyId: 'comp-demo-001',
        storeId: 'store-demo-001',
        name: 'Another Tile',
        sku: 'MRB-TEST-01',
        costPrice: 50,
        retailPrice: 90,
        isDemo: true,
        db,
      }),
    ).rejects.toThrow(/Duplicate SKU/i);

    const updated = await updateProductOnlineOrDemo({
      productId: prod.id,
      companyId: 'comp-demo-001',
      storeId: 'store-demo-001',
      retailPrice: 175,
      isDemo: true,
      db,
    });
    expect(updated.sellingPrice).toBe(175);

    const archived = await deleteOrArchiveProductOnlineOrDemo({
      productId: prod.id,
      companyId: 'comp-demo-001',
      storeId: 'store-demo-001',
      isDemo: true,
      db,
    });
    expect(archived.archived).toBe(true);
  });

  it('validates inventory adjustments and purchase drafts with Idempotency-Key', async () => {
    let capturedHeaders: Record<string, string> = {};
    const client = createMockClient((_path, init) => {
      capturedHeaders = (init?.headers as Record<string, string>) ?? {};
      return {
        adjustmentId: 'adj-1',
        movementId: 'mov-1',
        storeId: 'store-1',
        variantId: 'var-1',
        previousOnHand: 10,
        quantityDelta: 5,
        newOnHand: 15,
        allocatedQuantity: 0,
        availableQuantity: 15,
        reason: 'Stocktake',
        adjustedAt: new Date().toISOString(),
      };
    });

    await expect(
      adjustStockOnline(
        {
          storeId: 'store-1',
          variantId: 'var-1',
          adjustmentType: 'ADD',
          quantity: 0,
          reason: 'Stocktake',
        },
        client,
      ),
    ).rejects.toThrow(/greater than zero/i);

    const adj = await adjustStockOnline(
      {
        storeId: 'store-1',
        variantId: 'var-1',
        adjustmentType: 'ADD',
        quantity: 5,
        reason: 'Stocktake',
      },
      client,
    );
    expect(adj.newOnHand).toBe(15);
    expect(capturedHeaders['Idempotency-Key']).toBeTruthy();

    await expect(
      createPurchaseDraft(
        {
          storeId: 'store-1',
          supplierId: 'sup-1',
          receiptNumber: 'INV-100',
          lines: [],
        },
        client,
      ),
    ).rejects.toThrow(/at least one line item/i);
  });

  it('prevents returning more units than purchased and validates refunds & expenses', async () => {
    const client = createMockClient((path) => {
      if (path.includes('/returns/') && path.includes('/refund')) {
        return {
          id: 'ref-1',
          refundNumber: 'RF-001',
          amount: 100,
          refundMethod: 'CASH',
          processingStatus: 'RECORDED',
        };
      }
      if (path.includes('/expenses')) {
        return {
          id: 'exp-1',
          expenseNumber: 'EXP-001',
          category: 'Utilities',
          amount: 500,
        };
      }
      return {};
    });

    await expect(
      createReturnOnline(
        {
          saleId: 'sale-1',
          storeId: 'store-1',
          returnReason: 'Damaged',
          refundMethod: 'CASH',
          lines: [
            {
              saleLineId: 'line-1',
              variantId: 'var-1',
              quantity: 5,
              maxAvailable: 2,
              condition: 'DAMAGED',
            },
          ],
        },
        client,
      ),
    ).rejects.toThrow(/only 2 eligible/i);

    const refund = await processReturnRefundOnline(
      {
        returnId: 'ret-1',
        refundMethod: 'CASH',
        amount: 100,
      },
      client,
    );
    expect(refund.processingStatus).toBe('RECORDED');

    const exp = await createExpenseOnline(
      {
        storeId: 'store-1',
        category: 'Utilities',
        amount: 500,
        paymentMethod: 'CASH',
        description: 'Electricity bill',
      },
      client,
    );
    expect(exp.expenseNumber).toBe('EXP-001');
  });

  it('supports supplier directory, staff creation, and role permissions', async () => {
    const demoSuppliers = await listSuppliers({ isDemo: true, companyId: 'comp-demo-001' });
    expect(demoSuppliers.length).toBeGreaterThanOrEqual(2);

    const createdSup = await createSupplierOnlineOrDemo({
      companyId: 'comp-demo-001',
      name: 'Gujarat Tiles Co',
      isDemo: true,
    });
    expect(createdSup.name).toBe('Gujarat Tiles Co');

    const cashierPerms = getPermissions('CASHIER');
    expect(cashierPerms.canBillPos).toBe(true);
    expect(cashierPerms.canManageProducts).toBe(false);
    expect(cashierPerms.canManageExpenses).toBe(false);
    expect(cashierPerms.canManageStaff).toBe(false);
    expect(cashierPerms.canProcessRefunds).toBe(false);

    const ownerPerms = getPermissions('OWNER');
    expect(ownerPerms.canDeleteStaff).toBe(true);

    const client = createMockClient(() => ({
      id: 'staff-1',
      email: 'cashier@test.com',
      firstName: 'Asha',
      lastName: 'Patel',
      role: 'CASHIER',
      isActive: true,
    }));
    const staff = await createStaffMemberOnline(
      {
        email: 'cashier@test.com',
        firstName: 'Asha',
        lastName: 'Patel',
        role: 'CASHIER',
      },
      client,
    );
    expect(staff.role).toBe('CASHIER');
  });

  it('separates confirmed vs pending local sales in reports and redacts secrets in diagnostics', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await createAtomicLocalSaleAndOutbox(
      {
        companyId: 'comp-1',
        storeId: 'store-1',
        clientTransactionId: 'ctx-1',
        idempotencyKey: 'idem-1',
        deviceId: 'dev-123',
        paymentMethod: 'CASH',
        paymentVerificationStatus: 'RECORDED',
        items: [
          {
            productId: 'p1',
            variantId: 'v1',
            name: 'Item 1',
            quantity: 1,
            unitPrice: 118,
            gstRate: 18,
            isTaxInclusive: true,
            discountAmount: 0,
            lineTotal: 118,
          },
        ],
      },
      db,
    );

    const summary = await getLocalPendingReportSummary('comp-1', 'store-1', today, db);
    expect(summary.pendingCount).toBe(1);
    expect(summary.pendingTotalAmount).toBe(118);
    expect(summary.confirmedLocalCount).toBe(0);

    useAppStore.getState().setSession({
      accessToken: 'SUPER_SECRET_JWT_TOKEN',
      refreshToken: 'SUPER_SECRET_REFRESH',
      expiresAt: Date.now() + 60_000,
      user: { id: 'u1', email: 'owner@test.com', isActive: true },
      memberships: [],
      deviceId: 'dev-123',
      lastOnlineVerifiedAt: Date.now(),
      environment: 'STAGING',
      isDemo: false,
    });
    const diag = await collectRedactedDiagnostics(db);
    const serialized = JSON.stringify(diag);
    expect(serialized).not.toContain('SUPER_SECRET_JWT_TOKEN');
    expect(serialized).not.toContain('SUPER_SECRET_REFRESH');
    expect(diag.schemaVersion).toBe(3);
  });

  it('translates all UI keys across English, Hindi, and Gujarati', () => {
    const keys = [
      'dashboard',
      'posBilling',
      'suppliers',
      'purchasing',
      'returns',
      'expenses',
      'reports',
      'taxCompliance',
      'staffManagement',
      'diagnostics',
    ];
    for (const key of keys) {
      expect(t('en', key)).not.toBe(key);
      expect(t('hi', key)).not.toBe(key);
      expect(t('gu', key)).not.toBe(key);
    }
  });
});
