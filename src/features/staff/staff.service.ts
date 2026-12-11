import type { RetailApiClient } from '@/services/api/client';
import { ApiClientError } from '@/services/api/errors';
import { createStoreApiClient, requireApiData } from '@/services/api/retail-api';

export type BackendStaffRole = 'OWNER' | 'MANAGER' | 'CASHIER' | 'INVENTORY_CLERK';

export interface StaffMemberDto {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role: BackendStaffRole;
  roleId: string;
  membershipId: string;
  companyId: string;
  storeId?: string | null;
  storeName?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoleDefinitionDto {
  id: string;
  name: BackendStaffRole;
  description: string;
}

export async function listStaffOnline(
  storeId?: string,
  apiClient?: RetailApiClient,
): Promise<StaffMemberDto[]> {
  const client = apiClient ?? createStoreApiClient();
  const query = storeId ? `?storeId=${encodeURIComponent(storeId)}` : '';
  const res = await client.request<StaffMemberDto[]>(`/staff${query}`, { method: 'GET' });
  return res.data ?? [];
}

export async function listStaffRolesOnline(
  apiClient?: RetailApiClient,
): Promise<RoleDefinitionDto[]> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<RoleDefinitionDto[]>('/staff/roles', { method: 'GET' });
  return res.data ?? [];
}

export async function createStaffMemberOnline(
  params: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    role: BackendStaffRole;
    storeId?: string;
  },
  apiClient?: RetailApiClient,
): Promise<StaffMemberDto> {
  if (!params.email.trim() || !params.firstName.trim() || !params.lastName.trim()) {
    throw new ApiClientError({
      message: 'Email, first name, and last name are required.',
      code: 'VALIDATION_ERROR',
    });
  }
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<StaffMemberDto>('/staff', {
    method: 'POST',
    body: {
      email: params.email.trim().toLowerCase(),
      firstName: params.firstName.trim(),
      lastName: params.lastName.trim(),
      phone: params.phone?.trim() || undefined,
      role: params.role,
      storeId: params.storeId || undefined,
    },
  });
  return requireApiData(res.data, 'creating staff member');
}

export async function updateStaffStatusOnline(
  staffId: string,
  isActive: boolean,
  apiClient?: RetailApiClient,
): Promise<StaffMemberDto> {
  const client = apiClient ?? createStoreApiClient();
  const res = await client.request<StaffMemberDto>(`/staff/${staffId}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
  return requireApiData(res.data, 'updating staff status');
}
