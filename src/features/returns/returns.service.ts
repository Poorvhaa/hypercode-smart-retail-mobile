import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient, requireApiData } from '@/services/api/retail-api';
import { generateUuid } from '@/utils/id';

export type ReturnItemCondition = 'RESELLABLE' | 'DAMAGED';
export type RefundMethod = 'CASH' | 'UPI' | 'CARD' | 'STORE_CREDIT' | 'ORIGINAL_PAYMENT_METHOD';

export interface RefundRecordView {
  id: string;
  companyId: string;
  storeId: string;
  returnId: string;
  saleId: string;
  refundNumber: string;
  amount: number;
  refundMethod: RefundMethod;
  processingStatus: 'RECORDED' | 'PENDING_GATEWAY' | 'PROVIDER_VERIFIED' | 'COMPLETED' | 'FAILED';
  referenceNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReturnLineItemView {
  id: string;
  returnId: string;
  saleLineId: string;
  variantId: string;
  variantName?: string;
  sku?: string;
  quantity: number;
  unitPrice: number;
  refundAmount: number;
  condition: ReturnItemCondition;
  stockDisposition: 'RESTOCKED_SELLABLE' | 'QUARANTINED_DAMAGED' | 'NONE';
  createdAt: string;
}

export interface ReturnDetailView {
  id: string;
  companyId: string;
  storeId: string;
  saleId: string;
  saleNumber: string;
  returnNumber: string;
  status: string;
  totalReturnAmount: number;
  taxRefundAmount: number;
  returnReason: string;
  notes?: string;
  lines: ReturnLineItemView[];
  refund?: RefundRecordView;
  createdAt: string;
  updatedAt: string;
}

export interface SaleReturnEligibilityView {
  saleId: string;
  saleNumber: string;
  storeId: string;
  totalAmount: number;
  status: string;
  lines: {
    saleLineId: string;
    variantId: string;
    variantName: string;
    sku: string;
    unitPrice: number;
    soldQuantity: number;
    returnedQuantity: number;
    availableForReturn: number;
  }[];
  existingReturns: {
    returnId: string;
    returnNumber: string;
    totalAmount: number;
    createdAt: string;
  }[];
}

export async function listReturnsOnline(
  storeId?: string,
  apiClient?: RetailApiClient,
): Promise<ReturnDetailView[]> {
  const client = apiClient ?? createStoreApiClient();
  const query = storeId ? `?storeId=${encodeURIComponent(storeId)}` : '';
  const res = await client.request<ReturnDetailView[]>(`/returns${query}`, { method: 'GET' });
  return res.data ?? [];
}

export async function getSaleReturnEligibilityOnline(
  saleId: string,
  apiClient?: RetailApiClient,
): Promise<SaleReturnEligibilityView> {
  if (!saleId.trim()) {
    throw new ApiClientError({ message: 'Sale ID or invoice ID is required.', code: 'VALIDATION_ERROR' });
  }
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<SaleReturnEligibilityView>(
    `/returns/sale/${encodeURIComponent(saleId.trim())}`,
    { method: 'GET' },
  );
  return requireApiData(res.data, 'fetching sale return eligibility');
}

export async function createReturnOnline(
  params: {
    saleId: string;
    storeId: string;
    returnReason: string;
    notes?: string;
    refundMethod: RefundMethod;
    lines: {
      saleLineId: string;
      variantId: string;
      quantity: number;
      maxAvailable: number;
      condition: ReturnItemCondition;
    }[];
  },
  apiClient?: RetailApiClient,
): Promise<ReturnDetailView> {
  if (!params.returnReason.trim()) {
    throw new ApiClientError({ message: 'Return reason is required.', code: 'VALIDATION_ERROR' });
  }
  if (params.lines.length === 0) {
    throw new ApiClientError({
      message: 'Select at least one eligible item to return.',
      code: 'VALIDATION_ERROR',
    });
  }
  for (const line of params.lines) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      throw new ApiClientError({
        message: 'Return quantity must be greater than zero.',
        code: 'VALIDATION_ERROR',
      });
    }
    if (line.quantity > line.maxAvailable) {
      throw new ApiClientError({
        message: `Cannot return ${line.quantity} units; only ${line.maxAvailable} eligible for return.`,
        code: 'EXCEEDS_RETURNABLE_QTY',
      });
    }
  }

  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<ReturnDetailView>('/returns', {
    method: 'POST',
    idempotencyKey: generateUuid(),
    body: {
      saleId: params.saleId,
      storeId: params.storeId,
      returnReason: params.returnReason.trim(),
      notes: params.notes?.trim() || undefined,
      refundMethod: params.refundMethod,
      lines: params.lines.map((l) => ({
        saleLineId: l.saleLineId,
        variantId: l.variantId,
        quantity: l.quantity,
        condition: l.condition,
      })),
    },
  });
  return requireApiData(res.data, 'creating return');
}

export async function processReturnRefundOnline(
  params: {
    returnId: string;
    refundMethod: RefundMethod;
    amount: number;
    referenceNumber?: string;
    notes?: string;
  },
  apiClient?: RetailApiClient,
): Promise<RefundRecordView> {
  if (!Number.isFinite(params.amount) || params.amount < 0.01) {
    throw new ApiClientError({
      message: 'Refund amount must be at least 0.01.',
      code: 'VALIDATION_ERROR',
    });
  }
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<RefundRecordView>(`/returns/${params.returnId}/refund`, {
    method: 'POST',
    idempotencyKey: generateUuid(),
    body: {
      refundMethod: params.refundMethod,
      amount: params.amount,
      referenceNumber: params.referenceNumber?.trim() || undefined,
      notes: params.notes?.trim() || undefined,
    },
  });
  return requireApiData(res.data, 'processing return refund');
}
