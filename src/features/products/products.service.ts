import type { SqliteAdapter } from '@/database/client';
import {
  mapBackendProductToMobile,
  type BackendProductDetailView,
} from '@/features/catalogue/catalogue.service';
import { queryCachedProducts, upsertProductsCache } from '@/repositories/product.repository';
import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient, requireApiData } from '@/services/api/retail-api';
import type { Product } from '@/types/retail';
import { generateUuid } from '@/utils/id';

export interface CreateProductInput {
  companyId: string;
  storeId: string;
  name: string;
  sku: string;
  barcode?: string;
  category?: string;
  unitCode?: string;
  hsnCode?: string;
  gstRate?: number;
  isTaxInclusive?: boolean;
  costPrice: number;
  retailPrice: number;
  mrp?: number;
  minStockThreshold?: number;
  variantName?: string;
  imageUrl?: string;
  isDemo?: boolean;
}

export interface UpdateProductInput {
  productId: string;
  companyId: string;
  storeId: string;
  name?: string;
  category?: string;
  unitCode?: string;
  hsnCode?: string;
  gstRate?: number;
  costPrice?: number;
  retailPrice?: number;
  mrp?: number;
  minStockThreshold?: number;
  isActive?: boolean;
  isDemo?: boolean;
}

export interface DuplicateCheckResult {
  duplicateSku: Product | null;
  duplicateBarcode: Product | null;
}

export async function checkDuplicateSkuOrBarcode(params: {
  companyId: string;
  storeId: string;
  sku?: string;
  barcode?: string;
  excludeProductId?: string;
  db?: SqliteAdapter;
}): Promise<DuplicateCheckResult> {
  const cached = await queryCachedProducts(
    params.companyId,
    params.storeId,
    { limit: 5000 },
    params.db,
  );
  const normSku = params.sku?.trim().toLowerCase();
  const normBarcode = params.barcode?.trim().toLowerCase();

  let duplicateSku: Product | null = null;
  let duplicateBarcode: Product | null = null;

  for (const p of cached) {
    if (params.excludeProductId && p.id === params.excludeProductId) continue;
    if (normSku && p.sku && p.sku.trim().toLowerCase() === normSku) {
      duplicateSku = p;
    }
    if (normBarcode && p.barcode && p.barcode.trim().toLowerCase() === normBarcode) {
      duplicateBarcode = p;
    }
  }

  return { duplicateSku, duplicateBarcode };
}

export async function createProductOnlineOrDemo(
  input: CreateProductInput & { db?: SqliteAdapter },
  apiClient?: RetailApiClient,
): Promise<Product> {
  if (!input.name.trim()) {
    throw new ApiClientError({ message: 'Product name is required.', code: 'VALIDATION_ERROR' });
  }
  if (!input.sku.trim()) {
    throw new ApiClientError({ message: 'SKU is required.', code: 'VALIDATION_ERROR' });
  }
  if (!Number.isFinite(input.retailPrice) || input.retailPrice <= 0) {
    throw new ApiClientError({
      message: 'Selling price must be greater than 0.',
      code: 'VALIDATION_ERROR',
    });
  }
  if (!Number.isFinite(input.costPrice) || input.costPrice < 0) {
    throw new ApiClientError({
      message: 'Purchase/cost price cannot be negative.',
      code: 'VALIDATION_ERROR',
    });
  }

  const dup = await checkDuplicateSkuOrBarcode({
    companyId: input.companyId,
    storeId: input.storeId,
    sku: input.sku,
    barcode: input.barcode,
    db: input.db,
  });
  if (dup.duplicateSku) {
    throw new ApiClientError({
      message: `Duplicate SKU "${input.sku}" already exists on "${dup.duplicateSku.name}".`,
      code: 'DUPLICATE_SKU',
    });
  }
  if (dup.duplicateBarcode) {
    throw new ApiClientError({
      message: `Duplicate barcode "${input.barcode}" already exists on "${dup.duplicateBarcode.name}".`,
      code: 'DUPLICATE_BARCODE',
    });
  }

  if (input.isDemo) {
    const newId = generateUuid();
    const product: Product = {
      id: newId,
      variantId: generateUuid(),
      companyId: input.companyId,
      name: input.name.trim(),
      variantName: input.variantName?.trim() || 'Standard',
      sku: input.sku.trim(),
      barcode: input.barcode?.trim() || undefined,
      category: input.category?.trim() || 'General',
      imageUrl: input.imageUrl?.trim() || undefined,
      unit: input.unitCode?.trim() || 'PCS',
      hsnCode: input.hsnCode?.trim() || undefined,
      gstRate: input.gstRate ?? 18,
      isTaxInclusive: input.isTaxInclusive ?? true,
      mrp: input.mrp ?? input.retailPrice,
      sellingPrice: input.retailPrice,
      costPrice: input.costPrice,
      confirmedStock: 0,
      pendingDeduction: 0,
      stockQuantity: 0,
      lowStockThreshold: input.minStockThreshold ?? 5,
      pricingStatus: 'PRICED',
      status: 'ACTIVE',
      isActive: true,
      updatedAt: new Date().toISOString(),
    };
    await upsertProductsCache([product], input.storeId, input.db);
    return product;
  }

  const client = apiClient ?? createStoreApiClient();
  const payload: Record<string, unknown> = {
    name: input.name.trim(),
    sku: input.sku.trim(),
    costPrice: input.costPrice,
    retailPrice: input.retailPrice,
    storeId: input.storeId,
    variantName: input.variantName?.trim() || 'Standard',
  };
  if (input.barcode?.trim()) payload.barcode = input.barcode.trim();
  if (input.category?.trim()) payload.category = input.category.trim();
  if (input.unitCode?.trim()) payload.unitCode = input.unitCode.trim();
  if (input.hsnCode?.trim()) payload.hsnCode = input.hsnCode.trim();
  if (input.gstRate !== undefined) payload.gstRate = input.gstRate;
  if (input.mrp !== undefined) payload.mrp = input.mrp;
  if (input.minStockThreshold !== undefined) payload.minStockThreshold = input.minStockThreshold;

  const res = await client.request<BackendProductDetailView>('/products', {
    method: 'POST',
    body: payload,
  });

  const mapped = mapBackendProductToMobile(requireApiData(res.data, 'creating product'), input.storeId);
  await upsertProductsCache(mapped, input.storeId);
  return requireApiData(mapped[0], 'mapping created product');
}

export async function updateProductOnlineOrDemo(
  input: UpdateProductInput & { db?: SqliteAdapter },
  apiClient?: RetailApiClient,
): Promise<Product> {
  if (input.isDemo) {
    const existing = await queryCachedProducts(
      input.companyId,
      input.storeId,
      { limit: 5000 },
      input.db,
    );
    const target = existing.find((p) => p.id === input.productId);
    if (!target) {
      throw new ApiClientError({ message: 'Product not found in demo cache.', code: 'NOT_FOUND' });
    }
    const updated: Product = {
      ...target,
      name: input.name?.trim() ?? target.name,
      category: input.category?.trim() ?? target.category,
      unit: input.unitCode?.trim() ?? target.unit,
      hsnCode: input.hsnCode?.trim() ?? target.hsnCode,
      gstRate: input.gstRate ?? target.gstRate,
      costPrice: input.costPrice ?? target.costPrice,
      sellingPrice: input.retailPrice ?? target.sellingPrice,
      mrp: input.mrp ?? target.mrp,
      lowStockThreshold: input.minStockThreshold ?? target.lowStockThreshold,
      isActive: input.isActive ?? target.isActive,
      status: input.isActive === false ? 'INACTIVE' : 'ACTIVE',
      updatedAt: new Date().toISOString(),
    };
    await upsertProductsCache([updated], input.storeId, input.db);
    return updated;
  }

  const client = apiClient ?? createStoreApiClient();
  const payload: Record<string, unknown> = {
    storeId: input.storeId,
  };
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.category !== undefined) payload.category = input.category.trim();
  if (input.unitCode !== undefined) payload.unitCode = input.unitCode.trim();
  if (input.hsnCode !== undefined) payload.hsnCode = input.hsnCode.trim();
  if (input.gstRate !== undefined) payload.gstRate = input.gstRate;
  if (input.costPrice !== undefined) payload.costPrice = input.costPrice;
  if (input.retailPrice !== undefined) payload.retailPrice = input.retailPrice;
  if (input.mrp !== undefined) payload.mrp = input.mrp;
  if (input.minStockThreshold !== undefined) payload.minStockThreshold = input.minStockThreshold;
  if (input.isActive !== undefined) payload.isActive = input.isActive;

  const res = await client.request<BackendProductDetailView>(`/products/${input.productId}`, {
    method: 'PATCH',
    body: payload,
  });
  const mapped = mapBackendProductToMobile(requireApiData(res.data, 'updating product'), input.storeId);
  await upsertProductsCache(mapped, input.storeId);
  return requireApiData(mapped[0], 'mapping updated product');
}

export async function deleteOrArchiveProductOnlineOrDemo(params: {
  productId: string;
  companyId: string;
  storeId: string;
  isDemo?: boolean;
  apiClient?: RetailApiClient;
  db?: SqliteAdapter;
}): Promise<{ deleted: boolean; archived: boolean; productId: string }> {
  if (params.isDemo) {
    const existing = await queryCachedProducts(
      params.companyId,
      params.storeId,
      { limit: 5000 },
      params.db,
    );
    const target = existing.find((p) => p.id === params.productId);
    if (target) {
      await upsertProductsCache(
        [{ ...target, isActive: false, status: 'ARCHIVED', updatedAt: new Date().toISOString() }],
        params.storeId,
        params.db,
      );
    }
    return { deleted: false, archived: true, productId: params.productId };
  }

  const client = params.apiClient ?? createStoreApiClient();
  const res = await client.request<{ deleted: boolean; archived: boolean; productId: string }>(
    `/products/${params.productId}`,
    { method: 'DELETE' },
  );
  return requireApiData(res.data, 'archiving product');
}

export async function uploadProductImageOnline(params: {
  productId: string;
  storeId: string;
  imageBase64: string;
  filename: string;
  mimeType: string;
  apiClient?: RetailApiClient;
}): Promise<Product> {
  const client = params.apiClient ?? createStoreApiClient();
  const res = await client.request<BackendProductDetailView>(`/products/${params.productId}/image`, {
    method: 'POST',
    body: {
      imageBase64: params.imageBase64,
      filename: params.filename,
      mimeType: params.mimeType,
    },
  });
  const mapped = mapBackendProductToMobile(requireApiData(res.data, 'uploading product image'), params.storeId);
  await upsertProductsCache(mapped, params.storeId);
  return requireApiData(mapped[0], 'mapping uploaded product image');
}
