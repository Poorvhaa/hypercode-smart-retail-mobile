import type { SqliteAdapter } from '@/database/client';
import { listLocalSales } from '@/repositories/sales.repository';
import type { RetailApiClient } from '@/services/api/client';
import { createStoreApiClient, requireApiData } from '@/services/api/retail-api';

export interface DailySummaryReport {
  date: string;
  storeId?: string;
  storeName?: string;
  timezone: string;
  sales: {
    completedTransactionCount: number;
    draftTransactionCount: number;
    cancelledTransactionCount: number;
    grossSales: number;
    discounts: number;
    taxes: number;
    netSales: number;
    averageOrderValue: number;
  };
  collections: {
    totalCollections: number;
    recordedOnlyTotal: number;
    providerVerifiedTotal: number;
    byMethod: Record<string, { recorded: number; providerVerified: number; total: number }>;
  };
  returns: {
    returnTransactionCount: number;
    totalReturnedAmount: number;
    resellableQuantity: number;
    damagedQuantity: number;
  };
  expenses: {
    totalExpenseAmount: number;
    expenseCount: number;
    byCategory: Record<string, number>;
  };
  netCashFlow: number;
}

export interface InventoryValuationReport {
  storeId?: string;
  storeName?: string;
  totalProducts: number;
  totalVariants: number;
  totalOnHandQuantity: number;
  totalAllocatedQuantity: number;
  totalAvailableQuantity: number;
  quarantinedQuantity: number;
  totalCostValuation: number;
  totalRetailValuation: number;
  potentialGrossProfit: number;
  lowStockItemsCount: number;
}

export interface LowStockItemView {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  barcode?: string;
  storeId: string;
  onHandQuantity: number;
  allocatedQuantity: number;
  availableQuantity: number;
  threshold: number;
  suggestedReorderQuantity: number;
}

export interface SupplierReceivingSummaryReport {
  storeId?: string;
  totalReceiptsCount: number;
  confirmedReceiptsCount: number;
  draftReceiptsCount: number;
  totalPurchaseCost: number;
  bySupplier: {
    supplierId: string;
    supplierName: string;
    receiptsCount: number;
    totalCost: number;
  }[];
}

export interface LocalPendingReportSummary {
  pendingCount: number;
  pendingTotalAmount: number;
  confirmedLocalCount: number;
  confirmedLocalAmount: number;
}

export async function getLocalPendingReportSummary(
  companyId: string,
  storeId: string,
  datePrefix: string,
  db?: SqliteAdapter,
): Promise<LocalPendingReportSummary> {
  const sales = await listLocalSales(companyId, storeId, db);
  const matching = sales.filter((s) => s.createdAt.startsWith(datePrefix));
  let pendingCount = 0;
  let pendingTotalAmount = 0;
  let confirmedLocalCount = 0;
  let confirmedLocalAmount = 0;

  for (const sale of matching) {
    if (sale.syncStatus === 'SYNCED' || sale.lifecycleState === 'SERVER_CONFIRMED') {
      confirmedLocalCount += 1;
      confirmedLocalAmount += sale.grandTotal;
    } else {
      pendingCount += 1;
      pendingTotalAmount += sale.grandTotal;
    }
  }

  return {
    pendingCount,
    pendingTotalAmount: Number(pendingTotalAmount.toFixed(2)),
    confirmedLocalCount,
    confirmedLocalAmount: Number(confirmedLocalAmount.toFixed(2)),
  };
}

export async function fetchDailySummaryReport(
  params: { date: string; storeId: string; timezone?: string },
  apiClient?: RetailApiClient,
): Promise<DailySummaryReport> {
  const client = apiClient ?? createStoreApiClient();
  const query = new URLSearchParams({
    date: params.date,
    storeId: params.storeId,
    timezone: params.timezone ?? 'Asia/Kolkata',
  });
  const res = await client.request<DailySummaryReport>(
    `/reports/daily-summary?${query.toString()}`,
    { method: 'GET' },
  );
  return requireApiData(res.data, 'fetching daily summary report');
}

export async function fetchInventoryValuationReport(
  storeId: string,
  apiClient?: RetailApiClient,
): Promise<InventoryValuationReport> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<InventoryValuationReport>(
    `/reports/inventory-summary?storeId=${encodeURIComponent(storeId)}`,
    { method: 'GET' },
  );
  return requireApiData(res.data, 'fetching inventory valuation report');
}

export async function fetchLowStockReport(
  storeId: string,
  threshold = 10,
  apiClient?: RetailApiClient,
): Promise<LowStockItemView[]> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<LowStockItemView[]>(
    `/reports/low-stock?storeId=${encodeURIComponent(storeId)}&threshold=${threshold}`,
    { method: 'GET' },
  );
  return res.data ?? [];
}

export async function fetchSupplierReceivingReport(
  storeId: string,
  apiClient?: RetailApiClient,
): Promise<SupplierReceivingSummaryReport> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<SupplierReceivingSummaryReport>(
    `/reports/supplier-receiving?storeId=${encodeURIComponent(storeId)}`,
    { method: 'GET' },
  );
  return requireApiData(res.data, 'fetching supplier receiving report');
}
