import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient, requireApiData } from '@/services/api/retail-api';
import { generateUuid } from '@/utils/id';

export type AdjustmentType = 'ADD' | 'REMOVE' | 'SET_COUNT';

export interface StockMovementRecord {
  id: string;
  companyId: string;
  storeId: string;
  variantId: string;
  movementType:
    | 'OPENING_STOCK'
    | 'PURCHASE_RECEIPT'
    | 'SALE_DEDUCTION'
    | 'RETURN_RESTOCK'
    | 'MANUAL_ADJUSTMENT'
    | 'TRANSFER_IN'
    | 'TRANSFER_OUT';
  quantity: number;
  referenceType?: string;
  referenceId?: string;
  notes?: string;
  createdBy?: string;
  createdAt: string;
}

export interface InventoryAdjustmentResult {
  adjustmentId: string;
  movementId: string;
  storeId: string;
  variantId: string;
  variantName?: string;
  sku?: string;
  adjustmentType?: AdjustmentType;
  previousOnHand: number;
  quantityDelta: number;
  newOnHand: number;
  allocatedQuantity: number;
  availableQuantity: number;
  reason: string;
  notes?: string;
  adjustedAt: string;
}

export interface StockSettingView {
  storeId: string;
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  onHandQuantity: number;
  allocatedQuantity: number;
  availableQuantity: number;
  minStockThreshold: number | null;
  targetStockQuantity: number | null;
  reorderQuantity: number | null;
  isLowStock: boolean;
  suggestedReorderQuantity: number;
  updatedAt: string;
}

export interface PurchaseReceiptLineDetail {
  id: string;
  receiptId: string;
  variantId: string;
  variantName?: string;
  sku?: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  createdAt: string;
}

export interface PurchaseReceiptDetail {
  id: string;
  companyId: string;
  storeId: string;
  storeName?: string;
  supplierId: string;
  supplierName?: string;
  receiptNumber: string;
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  receivedAt?: string;
  totalCost: number;
  notes?: string;
  createdBy?: string;
  lines: PurchaseReceiptLineDetail[];
  createdAt: string;
  updatedAt: string;
}

export interface ConfirmedReceiptResult {
  receiptId: string;
  receiptNumber: string;
  status: 'CONFIRMED';
  totalCost: number;
  linesCount: number;
  movementsRecorded: number;
  receivedAt: string;
}

export async function adjustStockOnline(
  params: {
    storeId: string;
    variantId: string;
    adjustmentType: AdjustmentType;
    quantity: number;
    reason: string;
    notes?: string;
  },
  apiClient?: RetailApiClient,
): Promise<InventoryAdjustmentResult> {
  if (!Number.isFinite(params.quantity) || params.quantity < 0) {
    throw new ApiClientError({
      message: 'Adjustment quantity must be zero or positive.',
      code: 'VALIDATION_ERROR',
    });
  }
  if (params.adjustmentType !== 'SET_COUNT' && params.quantity <= 0) {
    throw new ApiClientError({
      message: 'Adjustment quantity must be greater than zero.',
      code: 'VALIDATION_ERROR',
    });
  }
  if (!params.reason.trim()) {
    throw new ApiClientError({
      message: 'Adjustment reason is required for audit trail.',
      code: 'VALIDATION_ERROR',
    });
  }

  const client = apiClient ?? createStoreApiClient();
  const body: Record<string, unknown> = {
    storeId: params.storeId,
    variantId: params.variantId,
    adjustmentType: params.adjustmentType,
    reason: params.reason.trim(),
    notes: params.notes?.trim() || undefined,
  };
  if (params.adjustmentType === 'SET_COUNT') {
    body.countedQuantity = params.quantity;
  } else {
    body.quantity = params.quantity;
  }

  const res = await client.request<InventoryAdjustmentResult>('/inventory/adjustments', {
    method: 'POST',
    idempotencyKey: generateUuid(),
    body,
  });
  return requireApiData(res.data, 'adjusting inventory');
}

export async function fetchStockMovements(
  storeId: string,
  variantId?: string,
  limit = 50,
  apiClient?: RetailApiClient,
): Promise<StockMovementRecord[]> {
  const client = apiClient ?? createStoreApiClient();
  const query = new URLSearchParams({ limit: String(limit) });
  if (variantId) query.set('variantId', variantId);
  const res = await client.request<StockMovementRecord[]>(
    `/inventory/movements/${storeId}?${query.toString()}`,
    { method: 'GET' },
  );
  return res.data ?? [];
}

export async function fetchStockSettings(
  storeId: string,
  onlyLowStock = false,
  apiClient?: RetailApiClient,
): Promise<StockSettingView[]> {
  const client = apiClient ?? createStoreApiClient();
  const query = onlyLowStock ? '?onlyLowStock=true' : '';
  const res = await client.request<StockSettingView[]>(
    `/inventory/stock-settings/${storeId}${query}`,
    { method: 'GET' },
  );
  return res.data ?? [];
}

export async function updateStockSettings(
  params: {
    storeId: string;
    variantId: string;
    minStockThreshold?: number | null;
    targetStockQuantity?: number | null;
    reorderQuantity?: number | null;
  },
  apiClient?: RetailApiClient,
): Promise<StockSettingView> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<StockSettingView>('/inventory/stock-settings', {
    method: 'PATCH',
    body: params,
  });
  return requireApiData(res.data, 'updating stock settings');
}

export async function listPurchaseReceipts(
  storeId: string,
  status?: string,
  apiClient?: RetailApiClient,
): Promise<PurchaseReceiptDetail[]> {
  const client = apiClient ?? createStoreApiClient();
  const query = new URLSearchParams({ storeId });
  if (status) query.set('status', status);
  const res = await client.request<PurchaseReceiptDetail[]>(
    `/inventory/receiving?${query.toString()}`,
    { method: 'GET' },
  );
  return res.data ?? [];
}

export async function createPurchaseDraft(
  params: {
    storeId: string;
    supplierId: string;
    receiptNumber: string;
    notes?: string;
    lines: { variantId: string; quantity: number; unitCost: number }[];
  },
  apiClient?: RetailApiClient,
): Promise<PurchaseReceiptDetail> {
  if (!params.supplierId || !params.receiptNumber.trim() || params.lines.length === 0) {
    throw new ApiClientError({
      message: 'Supplier, invoice/receipt number, and at least one line item are required.',
      code: 'VALIDATION_ERROR',
    });
  }
  for (const line of params.lines) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0 || line.unitCost < 0) {
      throw new ApiClientError({
        message: 'Each purchase line requires quantity > 0 and unit cost >= 0.',
        code: 'VALIDATION_ERROR',
      });
    }
  }
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<PurchaseReceiptDetail>('/inventory/receiving/draft', {
    method: 'POST',
    body: {
      storeId: params.storeId,
      supplierId: params.supplierId,
      receiptNumber: params.receiptNumber.trim(),
      notes: params.notes?.trim() || undefined,
      lines: params.lines,
    },
  });
  return requireApiData(res.data, 'creating purchase draft');
}

export async function confirmPurchaseReceipt(
  receiptId: string,
  apiClient?: RetailApiClient,
): Promise<ConfirmedReceiptResult> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<ConfirmedReceiptResult>(
    `/inventory/receiving/${receiptId}/confirm`,
    {
      method: 'POST',
      idempotencyKey: generateUuid(),
    },
  );
  return requireApiData(res.data, 'confirming purchase receipt');
}
