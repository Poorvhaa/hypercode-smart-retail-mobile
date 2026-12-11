import type { RetailApiClient } from '@/services/api/client';
import { createStoreApiClient } from '@/services/api/retail-api';

export interface BusinessTaxProfile {
  legalBusinessName?: string;
  tradeName?: string;
  legalEntityType?: string;
  panNumber?: string;
  primaryIndustryCode?: string;
  registeredAddress?: string;
  stateName?: string;
  stateCode?: string;
  taxpayerScheme?: string;
  eInvoiceApplicable?: boolean;
  eWayBillApplicable?: boolean;
}

export interface GstRegistrationRecord {
  id: string;
  gstin: string;
  registrationType: string;
  stateCode: string;
  effectiveFrom: string;
  filingFrequency: string;
  isPrimary?: boolean;
}

export interface TaxComplianceDashboard {
  taxpayerScheme: string;
  primaryIndustryCode: string;
  taxableSales: number;
  exemptSales: number;
  outputCgst: number;
  outputSgst: number;
  outputIgst: number;
  outputCess: number;
  totalOutputGst: number;
  potentialInputItc: number;
  confirmedEligibleItc: number;
  reversedItc: number;
  estimatedGstLiability: number;
  pendingReconciliations: number;
  reportsAwaitingReview: number;
  liabilityLabel?: string;
}

export interface TaxRuleRecord {
  id: string;
  hsnSacCode: string;
  codeType: 'HSN' | 'SAC';
  legalDescription: string;
  gstRate: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
}

export interface TaxReportRecord {
  id: string;
  reportType: string;
  financialYear?: string;
  periodLabel: string;
  status: string;
  createdAt?: string;
}

export interface ItrPreparationResult {
  id?: string;
  financialYear: string;
  requestedForm: string;
  grossTurnover?: number;
  netProfit?: number;
  status?: string;
  generatedAt?: string;
}

export interface TaxComplianceBundle {
  profile: BusinessTaxProfile | null;
  registrations: GstRegistrationRecord[];
  dashboard: TaxComplianceDashboard | null;
  rules: TaxRuleRecord[];
  reports: TaxReportRecord[];
  itrHistory: ItrPreparationResult[];
}

export async function fetchTaxComplianceBundle(
  canViewManagerDashboard: boolean,
  apiClient?: RetailApiClient,
): Promise<TaxComplianceBundle> {
  const client = apiClient ?? createStoreApiClient();

  const [profileRes, rulesRes] = await Promise.all([
    client.request<{ profile: BusinessTaxProfile; registrations: GstRegistrationRecord[] }>(
      '/tax-compliance/profile',
      { method: 'GET' },
    ),
    client.request<TaxRuleRecord[]>('/tax-compliance/rules', { method: 'GET' }),
  ]);

  let dashboard: TaxComplianceDashboard | null = null;
  let reports: TaxReportRecord[] = [];
  let itrHistory: ItrPreparationResult[] = [];

  if (canViewManagerDashboard) {
    const [dashRes, reportsRes, itrRes] = await Promise.all([
      client.request<TaxComplianceDashboard>('/tax-compliance/dashboard', { method: 'GET' }),
      client.request<TaxReportRecord[]>('/tax-compliance/reports', { method: 'GET' }),
      client.request<ItrPreparationResult[]>('/tax-compliance/itr/history', { method: 'GET' }),
    ]);
    dashboard = dashRes.data ?? null;
    reports = reportsRes.data ?? [];
    itrHistory = itrRes.data ?? [];
  }

  return {
    profile: profileRes.data?.profile ?? null,
    registrations: profileRes.data?.registrations ?? [],
    dashboard,
    rules: rulesRes.data ?? [],
    reports,
    itrHistory,
  };
}
