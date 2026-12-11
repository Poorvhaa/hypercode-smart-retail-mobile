import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient, requireApiData } from '@/services/api/retail-api';
import { generateUuid } from '@/utils/id';

export interface SupplierRecord {
  id: string;
  companyId: string;
  name: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  taxId?: string;
  address?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertSupplierInput {
  name: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  gstin?: string;
  address?: string;
  city?: string;
  state?: string;
  paymentTermsDays?: number;
  notes?: string;
}

export const DEMO_SUPPLIERS: SupplierRecord[] = [
  {
    id: 'sup-demo-001',
    companyId: 'comp-demo-001',
    name: 'Morbi Ceramic & Granite Works',
    contactPerson: 'Rajesh Patel',
    email: 'orders@morbisupply.example',
    phone: '+91 98250 11223',
    taxId: '24AABCM1234A1Z5',
    address: '8A National Highway, Morbi, Gujarat',
    isActive: true,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'sup-demo-002',
    companyId: 'comp-demo-001',
    name: 'Shreeji Tile Adhesives Pvt Ltd',
    contactPerson: 'Vikram Shah',
    phone: '+91 98791 44556',
    taxId: '24AABCS9876B1Z2',
    address: 'GIDC Phase III, Ahmedabad, Gujarat',
    isActive: true,
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
];

export async function listSuppliers(
  params: { isDemo?: boolean; companyId?: string },
  apiClient?: RetailApiClient,
): Promise<SupplierRecord[]> {
  if (params.isDemo) {
    return DEMO_SUPPLIERS.map((s) => ({
      ...s,
      companyId: params.companyId ?? s.companyId,
    }));
  }
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<SupplierRecord[]>('/suppliers', { method: 'GET' });
  return res.data ?? [];
}

export async function getSupplierDetail(
  supplierId: string,
  apiClient?: RetailApiClient,
): Promise<SupplierRecord> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<SupplierRecord>(`/suppliers/${supplierId}`, { method: 'GET' });
  return requireApiData(res.data, 'fetching supplier detail');
}

export async function createSupplierOnlineOrDemo(
  input: UpsertSupplierInput & { isDemo?: boolean; companyId: string },
  apiClient?: RetailApiClient,
): Promise<SupplierRecord> {
  if (!input.name.trim()) {
    throw new ApiClientError({ message: 'Supplier name is required.', code: 'VALIDATION_ERROR' });
  }
  if (input.isDemo) {
    const now = new Date().toISOString();
    return {
      id: generateUuid(),
      companyId: input.companyId,
      name: input.name.trim(),
      contactPerson: input.contactPerson?.trim() || undefined,
      email: input.email?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      taxId: input.gstin?.trim() || undefined,
      address: input.address?.trim() || undefined,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
  }

  const client = apiClient ?? createStoreApiClient();
  const payload: Record<string, unknown> = { name: input.name.trim() };
  if (input.contactPerson?.trim()) payload.contactPerson = input.contactPerson.trim();
  if (input.email?.trim()) payload.email = input.email.trim();
  if (input.phone?.trim()) payload.phone = input.phone.trim();
  if (input.gstin?.trim()) {
    payload.gstin = input.gstin.trim().toUpperCase();
    payload.taxId = input.gstin.trim().toUpperCase();
  }
  if (input.address?.trim()) payload.address = input.address.trim();
  if (input.city?.trim()) payload.city = input.city.trim();
  if (input.state?.trim()) payload.state = input.state.trim();
  if (input.paymentTermsDays !== undefined) payload.paymentTermsDays = input.paymentTermsDays;
  if (input.notes?.trim()) payload.notes = input.notes.trim();

  const res = await client.request<SupplierRecord>('/suppliers', {
    method: 'POST',
    body: payload,
  });
  return requireApiData(res.data, 'creating supplier');
}

export async function updateSupplierOnline(
  supplierId: string,
  input: Partial<UpsertSupplierInput> & { isActive?: boolean },
  apiClient?: RetailApiClient,
): Promise<SupplierRecord> {
  const client = apiClient ?? createStoreApiClient();
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.contactPerson !== undefined) payload.contactPerson = input.contactPerson.trim();
  if (input.email !== undefined) payload.email = input.email.trim();
  if (input.phone !== undefined) payload.phone = input.phone.trim();
  if (input.gstin !== undefined) {
    payload.gstin = input.gstin.trim().toUpperCase();
    payload.taxId = input.gstin.trim().toUpperCase();
  }
  if (input.address !== undefined) payload.address = input.address.trim();
  if (input.isActive !== undefined) payload.isActive = input.isActive;

  const res = await client.request<SupplierRecord>(`/suppliers/${supplierId}`, {
    method: 'PATCH',
    body: payload,
  });
  return requireApiData(res.data, 'updating supplier');
}
