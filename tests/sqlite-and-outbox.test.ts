import { runMobileMigrations } from '@/database/migrations/runner';
import {
  listOutboxItems,
  recoverInterruptedSyncItems,
  updateOutboxStatus,
} from '@/repositories/outbox.repository';
import {
  findProductByBarcode,
  queryCachedProducts,
  upsertProductsCache,
} from '@/repositories/product.repository';
import {
  createAtomicLocalSaleAndOutbox,
  loadDraftCart,
  saveDraftCart,
} from '@/repositories/sales.repository';
import { calculateBackoffWithJitterMs, classifySyncError } from '@/utils/retry';
import { createInMemorySqliteAdapter } from './helpers/in-memory-sqlite';

describe('SQLite Migrations, Repositories & Durable Outbox', () => {
  it('runs migrations idempotently, persists products/barcodes, and recovers draft carts', async () => {
    const db = createInMemorySqliteAdapter();
    const first = await runMobileMigrations(db);
    const second = await runMobileMigrations(db);
    expect(first).toEqual([1, 2, 3]);
    expect(second).toEqual([]);

    await upsertProductsCache(
      [
        {
          id: 'p1',
          variantId: 'v1',
          companyId: 'c1',
          name: 'Carrara Marble',
          barcode: '890123456',
          gstRate: 18,
          isTaxInclusive: true,
          mrp: 200,
          sellingPrice: 180,
          confirmedStock: 25,
          pendingDeduction: 0,
          stockQuantity: 25,
          isActive: true,
          updatedAt: '2026-12-08T00:00:00Z',
        },
      ],
      's1',
      db,
    );

    const list = await queryCachedProducts('c1', 's1', 'Carrara', db);
    expect(list).toHaveLength(1);
    expect(list[0]?.stockQuantity).toBe(25);

    const byBarcode = await findProductByBarcode('c1', 's1', '890123456', db);
    expect(byBarcode?.id).toBe('p1');

    await saveDraftCart(
      'c1',
      's1',
      [
        {
          productId: 'p1',
          variantId: 'v1',
          name: 'Carrara Marble',
          quantity: 2,
          unitPrice: 180,
          gstRate: 18,
          isTaxInclusive: true,
          discountAmount: 0,
          lineTotal: 360,
        },
      ],
      db,
    );
    const recoveredCart = await loadDraftCart('c1', 's1', db);
    expect(recoveredCart).toHaveLength(1);
    expect(recoveredCart[0]?.quantity).toBe(2);
  });

  it('persists sale + outbox atomically, prevents duplicate client tx, and recovers interrupted sync', async () => {
    const db = createInMemorySqliteAdapter();
    await runMobileMigrations(db);

    const { outboxId } = await createAtomicLocalSaleAndOutbox(
      {
        companyId: 'c1',
        storeId: 's1',
        deviceId: 'dev-1',
        clientTransactionId: 'tx-unique-1',
        idempotencyKey: 'idem-unique-1',
        paymentMethod: 'CASH',
        paymentVerificationStatus: 'RECORDED',
        items: [
          {
            productId: 'p1',
            variantId: 'v1',
            name: 'Carrara Marble',
            quantity: 1,
            unitPrice: 100,
            gstRate: 18,
            isTaxInclusive: true,
            discountAmount: 0,
            lineTotal: 100,
          },
        ],
      },
      db,
    );

    // Duplicate clientTransactionId must be rejected by outbox uniqueness
    await expect(
      createAtomicLocalSaleAndOutbox(
        {
          companyId: 'c1',
          storeId: 's1',
          deviceId: 'dev-1',
          clientTransactionId: 'tx-unique-1',
          idempotencyKey: 'idem-unique-2',
          paymentMethod: 'CASH',
          paymentVerificationStatus: 'RECORDED',
          items: [
            {
              productId: 'p1',
              variantId: 'v1',
              name: 'Carrara Marble',
              quantity: 1,
              unitPrice: 100,
              gstRate: 18,
              isTaxInclusive: true,
              discountAmount: 0,
              lineTotal: 100,
            },
          ],
        },
        db,
      ),
    ).rejects.toThrow(/UNIQUE/);

    // Simulate crash during SYNCING and verify recovery back to PENDING
    await updateOutboxStatus(outboxId, 'SYNCING', {}, db);
    const recoveredCount = await recoverInterruptedSyncItems('c1', 's1', db);
    expect(recoveredCount).toBe(1);

    const items = await listOutboxItems('c1', 's1', db);
    expect(items[0]?.status).toBe('PENDING');
  });

  it('classifies sync errors and computes exponential backoff with jitter', () => {
    expect(classifySyncError(401)).toBe('AUTH_EXPIRED');
    expect(classifySyncError(409)).toBe('CONFLICT');
    expect(classifySyncError(400)).toBe('PERMANENT_FAILURE');
    expect(classifySyncError(503)).toBe('RETRYABLE');

    const delay1 = calculateBackoffWithJitterMs(1, 2000, 60000, () => 0.5);
    const delay2 = calculateBackoffWithJitterMs(3, 2000, 60000, () => 0.5);
    expect(delay1).toBe(2250);
    expect(delay2).toBe(9000);
  });
});
