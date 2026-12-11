import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient, requireApiData } from '@/services/api/retail-api';

export type ExpensePaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CARD' | 'OTHER';

export interface ExpenseRecordView {
  id: string;
  companyId: string;
  storeId: string;
  storeName?: string;
  expenseNumber: string;
  category: string;
  amount: number;
  expenseDate: string;
  paymentMethod: ExpensePaymentMethod;
  description: string;
  referenceNumber?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseSummaryView {
  totalAmount: number;
  count: number;
  byCategory: Record<string, number>;
  byPaymentMethod: Record<string, number>;
}

export async function listExpensesOnline(
  params: { storeId?: string; startDate?: string; endDate?: string; category?: string },
  apiClient?: RetailApiClient,
): Promise<ExpenseRecordView[]> {
  const client = apiClient ?? createStoreApiClient();
  const query = new URLSearchParams({ limit: '50', page: '1' });
  if (params.storeId) query.set('storeId', params.storeId);
  if (params.startDate) query.set('startDate', params.startDate);
  if (params.endDate) query.set('endDate', params.endDate);
  if (params.category) query.set('category', params.category);

  const res = await client.request<{ data: ExpenseRecordView[] } | ExpenseRecordView[]>(
    `/expenses?${query.toString()}`,
    { method: 'GET' },
  );
  if (Array.isArray(res.data)) return res.data;
  return res.data?.data ?? [];
}

export async function fetchExpenseSummaryOnline(
  params: { storeId?: string; startDate?: string; endDate?: string },
  apiClient?: RetailApiClient,
): Promise<ExpenseSummaryView> {
  const client = apiClient ?? createStoreApiClient();
  const query = new URLSearchParams();
  if (params.storeId) query.set('storeId', params.storeId);
  if (params.startDate) query.set('startDate', params.startDate);
  if (params.endDate) query.set('endDate', params.endDate);
  const qs = query.toString() ? `?${query.toString()}` : '';
  const res = await client.request<ExpenseSummaryView>(`/expenses/summary${qs}`, { method: 'GET' });
  return requireApiData(res.data, 'fetching expense summary');
}

export async function createExpenseOnline(
  params: {
    storeId: string;
    category: string;
    amount: number;
    expenseDate?: string;
    paymentMethod: ExpensePaymentMethod;
    description: string;
    referenceNumber?: string;
  },
  apiClient?: RetailApiClient,
): Promise<ExpenseRecordView> {
  if (!params.category.trim()) {
    throw new ApiClientError({ message: 'Expense category is required.', code: 'VALIDATION_ERROR' });
  }
  if (!Number.isFinite(params.amount) || params.amount < 0.01) {
    throw new ApiClientError({
      message: 'Expense amount must be at least 0.01.',
      code: 'VALIDATION_ERROR',
    });
  }
  if (!params.description.trim()) {
    throw new ApiClientError({
      message: 'Expense description is required.',
      code: 'VALIDATION_ERROR',
    });
  }

  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<ExpenseRecordView>('/expenses', {
    method: 'POST',
    body: {
      storeId: params.storeId,
      category: params.category.trim(),
      amount: params.amount,
      expenseDate: params.expenseDate || new Date().toISOString().slice(0, 10),
      paymentMethod: params.paymentMethod,
      description: params.description.trim(),
      referenceNumber: params.referenceNumber?.trim() || undefined,
    },
  });
  return requireApiData(res.data, 'creating expense');
}

export async function deleteExpenseOnline(
  expenseId: string,
  apiClient?: RetailApiClient,
): Promise<void> {
  const client = apiClient ?? createStoreApiClient();
  await client.request(`/expenses/${expenseId}`, { method: 'DELETE' });
}
