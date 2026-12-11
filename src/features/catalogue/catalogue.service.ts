import type { SqliteAdapter } from '@/database/client';
import {
  getSyncCheckpoint,
  queryCachedProducts,
  reconcileStoreInventoryFromServer,
  replaceCatalogueCacheAtomically,
  upsertProductsCache,
} from '@/repositories/product.repository';
import { createStoreApiClient } from '@/services/api/retail-api';
import type { RetailApiClient } from '@/services/api/client';
import type { Product } from '@/types/retail';

export interface BackendProductVariant {
  id: string;
  name: string;
  sku: string;
  costPrice: number;
  retailPrice: number;
  pricingStatus?: 'PRICED' | 'NEEDS_PRICING';
  mrp?: number;
  isActive: boolean;
  barcodes?: { id: string; barcode: string; type: string; isPrimary: boolean }[];
  inventory?: {
    storeId: string;
    onHandQuantity: number;
    allocatedQuantity: number;
    minStockThreshold?: number;
    storeRetailPrice?: number;
  }[];
}

export interface BackendProductDetailView {
  id: string;
  companyId: string;
  name: string;
  sku?: string;
  category?: string;
  imageUrl?: string;
  hsnCode?: string;
  gstRate?: number;
  mrp?: number;
  minStockThreshold?: number;
  storeRetailPrice?: number;
  defaultUnit?: { id: string; name: string; code: string; isFractional: boolean };
  status?: 'ACTIVE' | 'NEEDS_PRICING' | 'INACTIVE' | 'ARCHIVED';
  isActive: boolean;
  variants: BackendProductVariant[];
  updatedAt: string;
}

export interface BackendPaginatedProducts {
  data: BackendProductDetailView[];
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    totalPages?: number;
  };
}

export interface BackendStockBalanceView {
  storeId: string;
  variantId: string;
  variantName?: string;
  sku?: string;
  onHandQuantity: number;
  allocatedQuantity: number;
  availableQuantity: number;
  updatedAt: string;
}

export function mapBackendProductToMobile(
  item: BackendProductDetailView,
  storeId: string,
): Product[] {
  const variants = item.variants?.length ? item.variants : [];
  if (variants.length === 0) {
    return [
      {
        id: item.id,
        variantId: item.id,
        companyId: item.companyId,
        name: item.name,
        sku: item.sku,
        category: item.category,
        imageUrl: item.imageUrl,
        unit: item.defaultUnit?.code ?? 'PCS',
        hsnCode: item.hsnCode,
        gstRate: Number(item.gstRate ?? 0),
        isTaxInclusive: true,
        mrp: Number(item.mrp ?? item.storeRetailPrice ?? 0),
        sellingPrice: Number(item.storeRetailPrice ?? item.mrp ?? 0),
        confirmedStock: 0,
        pendingDeduction: 0,
        stockQuantity: 0,
        lowStockThreshold: Number(item.minStockThreshold ?? 5),
        pricingStatus: 'PRICED',
        status: item.status ?? 'ACTIVE',
        isActive: item.isActive,
        updatedAt: item.updatedAt,
      },
    ];
  }

  return variants.map((v, idx) => {
    const primaryBarcode =
      v.barcodes?.find((b) => b.isPrimary)?.barcode ?? v.barcodes?.[0]?.barcode;
    const inv = v.inventory?.find((i) => i.storeId === storeId) ?? v.inventory?.[0];
    const available = inv
      ? Math.max(0, Number(inv.onHandQuantity) - Number(inv.allocatedQuantity || 0))
      : 0;
    const sellingPrice = Number(inv?.storeRetailPrice ?? v.retailPrice ?? item.storeRetailPrice ?? 0);

    return {
      id: idx === 0 ? item.id : `${item.id}:${v.id}`,
      variantId: v.id,
      companyId: item.companyId,
      name: variants.length > 1 ? `${item.name} (${v.name})` : item.name,
      variantName: v.name,
      sku: v.sku || item.sku,
      barcode: primaryBarcode,
      category: item.category,
      imageUrl: item.imageUrl,
      unit: item.defaultUnit?.code ?? 'PCS',
      hsnCode: item.hsnCode,
      gstRate: Number(item.gstRate ?? 0),
      isTaxInclusive: true,
      mrp: Number(v.mrp ?? item.mrp ?? sellingPrice),
      sellingPrice,
      costPrice: Number(v.costPrice ?? 0),
      confirmedStock: available,
      pendingDeduction: 0,
      stockQuantity: available,
      lowStockThreshold: Number(inv?.minStockThreshold ?? item.minStockThreshold ?? 5),
      pricingStatus: v.pricingStatus ?? 'PRICED',
      status: item.status ?? (v.isActive ? 'ACTIVE' : 'INACTIVE'),
      isActive: item.isActive && v.isActive,
      updatedAt: item.updatedAt,
    };
  });
}

export async function syncProductCatalogueFromBackend(params: {
  companyId: string;
  storeId: string;
  apiClient?: RetailApiClient;
  dbAdapter?: SqliteAdapter;
}): Promise<{ products: Product[]; syncedAt: string }> {
  const client = params.apiClient ?? createStoreApiClient();
  const allProducts: Product[] = [];
  let page = 1;
  let totalPages = 1;

  // Paginated full refresh — preserves existing SQLite cache if any page fails midway
  while (page <= totalPages) {
    const res = await client.request<BackendPaginatedProducts | BackendProductDetailView[]>(
      `/products?page=${page}&limit=100&storeId=${encodeURIComponent(params.storeId)}`,
    );

    const payload = res.data;
    const rows = Array.isArray(payload) ? payload : payload?.data ?? [];
    for (const row of rows) {
      allProducts.push(...mapBackendProductToMobile(row, params.storeId));
    }

    const meta = Array.isArray(payload) ? res.meta : payload?.meta;
    totalPages = Number(meta?.totalPages ?? 1);
    if (rows.length < 100 && page >= totalPages) {
      break;
    }
    page += 1;
  }

  const syncedAt = new Date().toISOString();
  await replaceCatalogueCacheAtomically(
    params.companyId,
    params.storeId,
    allProducts,
    syncedAt,
    params.dbAdapter,
  );

  const cached = await queryCachedProducts(
    params.companyId,
    params.storeId,
    { limit: 500 },
    params.dbAdapter,
  );
  return { products: cached, syncedAt };
}

export async function syncStoreInventoryFromBackend(params: {
  companyId: string;
  storeId: string;
  apiClient?: RetailApiClient;
  dbAdapter?: SqliteAdapter;
}): Promise<{ updatedCount: number; syncedAt: string }> {
  const client = params.apiClient ?? createStoreApiClient();
  const res = await client.request<BackendStockBalanceView[]>(
    `/inventory/balances/${encodeURIComponent(params.storeId)}`,
  );
  const syncedAt = new Date().toISOString();
  const updatedCount = await reconcileStoreInventoryFromServer(
    params.companyId,
    params.storeId,
    res.data ?? [],
    syncedAt,
    params.dbAdapter,
  );
  return { updatedCount, syncedAt };
}

export async function lookupBarcodeOnlineFallback(params: {
  companyId: string;
  storeId: string;
  barcode: string;
  apiClient?: RetailApiClient;
  dbAdapter?: SqliteAdapter;
}): Promise<Product | null> {
  const client = params.apiClient ?? createStoreApiClient();
  const res = await client.request<BackendProductDetailView>(
    `/products/barcode/${encodeURIComponent(params.barcode.trim())}?storeId=${encodeURIComponent(params.storeId)}`,
  );
  if (!res.data) return null;
  const mapped = mapBackendProductToMobile(res.data, params.storeId);
  if (mapped.length === 0) return null;
  await upsertProductsCache(mapped, params.storeId, params.dbAdapter);
  return mapped.find((p) => p.barcode === params.barcode.trim()) ?? mapped[0]!;
}

export async function getLastCatalogueSyncTimestamp(
  companyId: string,
  storeId: string,
  dbAdapter?: SqliteAdapter,
): Promise<string | null> {
  return getSyncCheckpoint(companyId, storeId, 'PRODUCTS', dbAdapter);
}

export function generateSyntheticCatalogue(companyId: string, count: number): Product[] {
  const categories = ['Marble', 'Granite', 'Tiles', 'Adhesives', 'Sanitaryware', 'Care'];
  const gstSlabs = [5, 12, 18, 28];
  const now = new Date().toISOString();
  const list: Product[] = new Array(count);

  for (let i = 0; i < count; i += 1) {
    const idx = i + 1;
    const cat = categories[i % categories.length]!;
    const gst = gstSlabs[i % gstSlabs.length]!;
    const price = 100 + ((i * 37) % 1900);
    const stock = i % 15 === 0 ? 0 : i % 7 === 0 ? 3 : 25 + (i % 120);
    list[i] = {
      id: `syn-prod-${idx}`,
      variantId: `syn-var-${idx}`,
      companyId,
      name: `${cat} Item #${idx}`,
      variantName: 'Standard',
      sku: `SYN-${cat.slice(0, 3).toUpperCase()}-${String(idx).padStart(5, '0')}`,
      barcode: `890999${String(idx).padStart(7, '0')}`,
      category: cat,
      unit: 'PCS',
      hsnCode: '68022110',
      gstRate: gst,
      isTaxInclusive: true,
      mrp: Math.round(price * 1.1),
      sellingPrice: price,
      costPrice: Math.round(price * 0.72),
      confirmedStock: stock,
      pendingDeduction: 0,
      stockQuantity: stock,
      lowStockThreshold: 10,
      pricingStatus: 'PRICED',
      status: 'ACTIVE',
      isActive: true,
      updatedAt: now,
    };
  }
  return list;
}
