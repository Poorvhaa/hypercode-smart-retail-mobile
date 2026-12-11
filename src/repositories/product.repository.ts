import { getDatabase, type SqliteAdapter } from '@/database/client';
import type { Product } from '@/types/retail';

export interface ProductQueryFilters {
  search?: string;
  category?: string;
  stockFilter?: 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  limit?: number;
  offset?: number;
}

interface JoinedProductRow {
  id: string;
  variant_id: string | null;
  company_id: string;
  name: string;
  variant_name: string | null;
  sku: string | null;
  barcode: string | null;
  category: string | null;
  image_url: string | null;
  unit: string | null;
  hsn_code: string | null;
  gst_rate: number;
  is_tax_inclusive: number | null;
  mrp: number;
  selling_price: number;
  cost_price: number;
  pricing_status: string | null;
  status: string | null;
  is_active: number;
  updated_at: string;
  stock_quantity: number | null;
  confirmed_quantity: number | null;
  pending_deduction: number | null;
  low_stock_threshold: number | null;
}

function mapProductRow(r: JoinedProductRow): Product {
  const confirmed = Number(r.confirmed_quantity ?? r.stock_quantity ?? 0);
  const pending = Number(r.pending_deduction ?? 0);
  const available = Number(r.stock_quantity ?? Math.max(0, confirmed - pending));
  return {
    id: r.id,
    variantId: r.variant_id || r.id,
    companyId: r.company_id,
    name: r.name,
    variantName: r.variant_name ?? undefined,
    sku: r.sku ?? undefined,
    barcode: r.barcode ?? undefined,
    category: r.category ?? undefined,
    imageUrl: r.image_url ?? undefined,
    unit: r.unit ?? 'PCS',
    hsnCode: r.hsn_code ?? undefined,
    gstRate: Number(r.gst_rate),
    isTaxInclusive: r.is_tax_inclusive !== 0,
    mrp: Number(r.mrp),
    sellingPrice: Number(r.selling_price),
    costPrice: Number(r.cost_price),
    confirmedStock: confirmed,
    pendingDeduction: pending,
    stockQuantity: available,
    lowStockThreshold: Number(r.low_stock_threshold ?? 5),
    pricingStatus: (r.pricing_status as Product['pricingStatus']) ?? 'PRICED',
    status: (r.status as Product['status']) ?? (r.is_active === 1 ? 'ACTIVE' : 'INACTIVE'),
    isActive: r.is_active === 1,
    updatedAt: r.updated_at,
  };
}

async function upsertSingleProductRow(db: SqliteAdapter, p: Product, storeId: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO products_cache (
      id, company_id, name, sku, barcode, category, unit, hsn_code,
      gst_rate, mrp, selling_price, cost_price, is_active, updated_at,
      variant_id, variant_name, image_url, is_tax_inclusive, pricing_status, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(company_id, id) DO UPDATE SET
      name = excluded.name,
      sku = excluded.sku,
      barcode = excluded.barcode,
      category = excluded.category,
      unit = excluded.unit,
      hsn_code = excluded.hsn_code,
      gst_rate = excluded.gst_rate,
      mrp = excluded.mrp,
      selling_price = excluded.selling_price,
      cost_price = excluded.cost_price,
      is_active = excluded.is_active,
      updated_at = excluded.updated_at,
      variant_id = excluded.variant_id,
      variant_name = excluded.variant_name,
      image_url = excluded.image_url,
      is_tax_inclusive = excluded.is_tax_inclusive,
      pricing_status = excluded.pricing_status,
      status = excluded.status;`,
    [
      p.id,
      p.companyId,
      p.name,
      p.sku ?? null,
      p.barcode ?? null,
      p.category ?? null,
      p.unit ?? 'PCS',
      p.hsnCode ?? null,
      p.gstRate,
      p.mrp,
      p.sellingPrice,
      p.costPrice ?? 0,
      p.isActive ? 1 : 0,
      p.updatedAt,
      p.variantId || p.id,
      p.variantName ?? null,
      p.imageUrl ?? null,
      p.isTaxInclusive !== false ? 1 : 0,
      p.pricingStatus ?? 'PRICED',
      p.status ?? 'ACTIVE',
    ],
  );

  if (p.barcode) {
    await db.runAsync(
      `INSERT INTO barcodes_cache (company_id, barcode, product_id, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(company_id, barcode) DO UPDATE SET
         product_id = excluded.product_id,
         updated_at = excluded.updated_at;`,
      [p.companyId, p.barcode, p.id, p.updatedAt],
    );
  }

  await db.runAsync(
    `INSERT INTO stock_cache (
      company_id, store_id, product_id, quantity, confirmed_quantity, pending_deduction, low_stock_threshold, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(company_id, store_id, product_id) DO UPDATE SET
      confirmed_quantity = excluded.confirmed_quantity,
      quantity = MAX(0, excluded.confirmed_quantity - stock_cache.pending_deduction),
      low_stock_threshold = excluded.low_stock_threshold,
      updated_at = excluded.updated_at;`,
    [
      p.companyId,
      storeId,
      p.id,
      p.stockQuantity,
      p.confirmedStock ?? p.stockQuantity,
      p.pendingDeduction ?? 0,
      p.lowStockThreshold ?? 5,
      p.updatedAt,
    ],
  );
}

export async function upsertProductsCache(
  products: Product[],
  storeId: string,
  adapter?: SqliteAdapter,
): Promise<void> {
  if (products.length === 0) return;
  const db = adapter ?? (await getDatabase());

  await db.withTransactionAsync(async () => {
    for (const p of products) {
      await upsertSingleProductRow(db, p, storeId);
    }
  });
}

/**
 * Atomic full-refresh replacement after all pages are downloaded.
 * If download fails midway, callers never invoke this, preserving cached products.
 */
export async function replaceCatalogueCacheAtomically(
  companyId: string,
  storeId: string,
  products: Product[],
  syncedAtIso: string = new Date().toISOString(),
  adapter?: SqliteAdapter,
): Promise<void> {
  const db = adapter ?? (await getDatabase());
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM barcodes_cache WHERE company_id = ?;', [companyId]);
    await db.runAsync('DELETE FROM products_cache WHERE company_id = ?;', [companyId]);
    for (const p of products) {
      await upsertSingleProductRow(db, { ...p, companyId }, storeId);
    }
    await db.runAsync(
      `INSERT INTO sync_checkpoints (company_id, store_id, entity_type, last_synced_at)
       VALUES (?, ?, 'PRODUCTS', ?)
       ON CONFLICT(company_id, store_id, entity_type) DO UPDATE SET
         last_synced_at = excluded.last_synced_at;`,
      [companyId, storeId, syncedAtIso],
    );
  });
}

export async function reconcileStoreInventoryFromServer(
  companyId: string,
  storeId: string,
  balances: { variantId: string; availableQuantity: number; onHandQuantity: number; updatedAt: string }[],
  syncedAtIso: string = new Date().toISOString(),
  adapter?: SqliteAdapter,
): Promise<number> {
  const db = adapter ?? (await getDatabase());
  let updatedCount = 0;

  await db.withTransactionAsync(async () => {
    for (const b of balances) {
      const prod = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM products_cache WHERE company_id = ? AND (variant_id = ? OR id = ?);',
        [companyId, b.variantId, b.variantId],
      );
      if (!prod) continue;
      const res = await db.runAsync(
        `UPDATE stock_cache
         SET confirmed_quantity = ?,
             quantity = MAX(0, ? - pending_deduction),
             updated_at = ?
         WHERE company_id = ? AND store_id = ? AND product_id = ? AND updated_at <= ?;`,
        [
          b.availableQuantity,
          b.availableQuantity,
          b.updatedAt || syncedAtIso,
          companyId,
          storeId,
          prod.id,
          b.updatedAt || syncedAtIso,
        ],
      );
      updatedCount += res.changes;
    }

    await db.runAsync(
      `INSERT INTO sync_checkpoints (company_id, store_id, entity_type, last_synced_at)
       VALUES (?, ?, 'INVENTORY', ?)
       ON CONFLICT(company_id, store_id, entity_type) DO UPDATE SET
         last_synced_at = excluded.last_synced_at;`,
      [companyId, storeId, syncedAtIso],
    );
  });

  return updatedCount;
}

export async function getSyncCheckpoint(
  companyId: string,
  storeId: string,
  entityType: 'PRODUCTS' | 'INVENTORY',
  adapter?: SqliteAdapter,
): Promise<string | null> {
  const db = adapter ?? (await getDatabase());
  const row = await db.getFirstAsync<{ last_synced_at: string }>(
    'SELECT last_synced_at FROM sync_checkpoints WHERE company_id = ? AND store_id = ? AND entity_type = ?;',
    [companyId, storeId, entityType],
  );
  return row?.last_synced_at ?? null;
}

export async function queryCachedProducts(
  companyId: string,
  storeId: string,
  searchOrFilters: string | ProductQueryFilters = '',
  adapter?: SqliteAdapter,
): Promise<Product[]> {
  const db = adapter ?? (await getDatabase());
  const filters: ProductQueryFilters =
    typeof searchOrFilters === 'string' ? { search: searchOrFilters } : searchOrFilters;

  const q = `%${(filters.search ?? '').trim()}%`;
  const category = filters.category && filters.category !== 'ALL' ? filters.category : null;
  const limit = filters.limit ?? 200;
  const offset = filters.offset ?? 0;

  let stockClause = '';
  if (filters.stockFilter === 'IN_STOCK') {
    stockClause = 'AND COALESCE(s.quantity, 0) > 0';
  } else if (filters.stockFilter === 'LOW_STOCK') {
    stockClause = 'AND COALESCE(s.quantity, 0) > 0 AND COALESCE(s.quantity, 0) <= COALESCE(s.low_stock_threshold, 5)';
  } else if (filters.stockFilter === 'OUT_OF_STOCK') {
    stockClause = 'AND COALESCE(s.quantity, 0) <= 0';
  }

  const rows = await db.getAllAsync<JoinedProductRow>(
    `SELECT p.*, s.quantity as stock_quantity, s.confirmed_quantity, s.pending_deduction, s.low_stock_threshold
     FROM products_cache p
     LEFT JOIN stock_cache s
       ON s.company_id = p.company_id AND s.store_id = ? AND s.product_id = p.id
     WHERE p.company_id = ? AND p.is_active = 1
       AND (? = '%%' OR p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)
       AND (? IS NULL OR p.category = ?)
       ${stockClause}
     ORDER BY p.name ASC
     LIMIT ? OFFSET ?;`,
    [storeId, companyId, q, q, q, q, category, category, limit, offset],
  );

  return rows.map(mapProductRow);
}

export async function findProductByBarcode(
  companyId: string,
  storeId: string,
  barcode: string,
  adapter?: SqliteAdapter,
): Promise<Product | null> {
  const db = adapter ?? (await getDatabase());
  const trimmed = barcode.trim();
  if (!trimmed) return null;
  const row = await db.getFirstAsync<{ product_id: string }>(
    'SELECT product_id FROM barcodes_cache WHERE company_id = ? AND barcode = ?;',
    [companyId, trimmed],
  );
  if (!row) return null;
  const products = await queryCachedProducts(companyId, storeId, { search: trimmed, limit: 20 }, db);
  return products.find((p) => p.id === row.product_id) ?? null;
}

export async function findProductBySku(
  companyId: string,
  storeId: string,
  sku: string,
  adapter?: SqliteAdapter,
): Promise<Product | null> {
  const db = adapter ?? (await getDatabase());
  const trimmed = sku.trim();
  if (!trimmed) return null;
  const products = await queryCachedProducts(companyId, storeId, { search: trimmed, limit: 20 }, db);
  return products.find((p) => p.sku?.toLowerCase() === trimmed.toLowerCase()) ?? null;
}
