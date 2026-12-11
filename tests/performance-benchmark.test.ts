import { runMobileMigrations } from '@/database/migrations/runner';
import { generateSyntheticCatalogue } from '@/features/catalogue/catalogue.service';
import { executePosCheckout } from '@/features/checkout/checkout.service';
import { calculateCartTotals } from '@/features/tax/gst-calculator';
import {
  findProductByBarcode,
  queryCachedProducts,
  upsertProductsCache,
} from '@/repositories/product.repository';
import type { AuthSession, CartItem } from '@/types/retail';
import { createInMemorySqliteAdapter } from './helpers/in-memory-sqlite';

describe('Performance Benchmarks (100 to 10,000 Products)', () => {
  const demoSession: AuthSession = {
    accessToken: 'demo-token',
    refreshToken: 'demo-ref',
    expiresAt: Date.now() + 3600_000,
    user: { id: 'u1', email: 'demo@hypercode.in', isActive: true },
    memberships: [],
    deviceId: 'dev-bench',
    lastOnlineVerifiedAt: Date.now(),
    environment: 'DEMO',
    isDemo: true,
  };

  it('benchmarks catalogue upsert, search, barcode lookup, cart calculation, and local checkout across dataset sizes', async () => {
    const sizes = [100, 500, 1000, 5000, 10000];
    const results: Array<{
      count: number;
      upsertMs: number;
      searchMs: number;
      barcodeMs: number;
      cartCalcMs: number;
      checkoutMs: number;
    }> = [];

    for (const count of sizes) {
      const db = createInMemorySqliteAdapter();
      await runMobileMigrations(db);
      const dataset = generateSyntheticCatalogue('comp-bench', count);

      const t0 = performance.now();
      await upsertProductsCache(dataset, 'store-bench', db);
      const t1 = performance.now();

      const found = await queryCachedProducts('comp-bench', 'store-bench', {
        search: `Item #${Math.floor(count / 2)}`,
        limit: 50,
      }, db);
      const t2 = performance.now();

      const targetBarcode = dataset[count - 1]!.barcode!;
      const byBarcode = await findProductByBarcode('comp-bench', 'store-bench', targetBarcode, db);
      const t3 = performance.now();

      const cartItems: CartItem[] = dataset.slice(0, 10).map((p) => ({
        productId: p.id,
        variantId: p.variantId,
        name: p.name,
        quantity: 2,
        unitPrice: p.sellingPrice,
        gstRate: p.gstRate,
        isTaxInclusive: true,
        discountAmount: 0,
        lineTotal: p.sellingPrice * 2,
      }));
      const calc = calculateCartTotals(cartItems);
      const t4 = performance.now();

      const checkout = await executePosCheckout({
        session: demoSession,
        companyId: 'comp-bench',
        storeId: 'store-bench',
        deviceId: 'dev-bench',
        items: cartItems,
        paymentMethod: 'CASH',
        hasInternet: false,
        backendReachable: false,
        dbAdapter: db,
      });
      const t5 = performance.now();

      expect(found.length).toBeGreaterThan(0);
      expect(byBarcode?.barcode).toBe(targetBarcode);
      expect(calc.valid).toBe(true);
      expect(checkout.mode).toBe('OFFLINE_QUEUED');

      results.push({
        count,
        upsertMs: Number((t1 - t0).toFixed(2)),
        searchMs: Number((t2 - t1).toFixed(2)),
        barcodeMs: Number((t3 - t2).toFixed(2)),
        cartCalcMs: Number((t4 - t3).toFixed(2)),
        checkoutMs: Number((t5 - t4).toFixed(2)),
      });
    }

    // Print measured benchmark table for Day 2 Performance Report
    console.log('BENCHMARK_RESULTS_JSON:', JSON.stringify(results));
    expect(results).toHaveLength(5);
  });
});
