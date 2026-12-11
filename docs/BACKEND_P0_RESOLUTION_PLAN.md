# Backend P0 Resolution Plan — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Reference Backend Repository:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-os` (`fix/unified-production-bugs` @ `c4e70e3`, unmodified read-only)  
**Target Mobile Repository:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-mobile`  
**Status:** **IMPLEMENTATION-READY SPECIFICATION** (Not applied to `hypercode-smart-retail-os`; requires backend developer approval & staging deployment before enabling `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=true` or `EXPO_PUBLIC_PRODUCTION_ENABLED=true`).

---

## Executive Summary

All five P0 blockers identified in `docs/BACKEND_CHANGE_REQUESTS.md` were verified directly against the NestJS backend source in `apps/api/src/` and PostgreSQL migrations in `database/migrations/`. No changes were made to `hypercode-smart-retail-os`. Below is the complete, implementation-ready resolution package for each P0 blocker.

---

## P0-1: Persistent Server-Side Idempotency Across All Write Endpoints

- **Exact Source Files:**
  - `apps/api/src/sales/sales.controller.ts` (`completeSale` lines 88–99, `completeDraftSale` lines 101–117)
  - `apps/api/src/sales/sales.service.ts` (`processIdempotentOperation` lines 109–175, `completeSale` lines 1169–1480)
  - `apps/api/src/offline/offline.controller.ts` (`syncItem` lines 64–77, `batchSync` lines 79–92)
  - `apps/api/src/offline/offline.service.ts` (`processSync` lines 222–455)
  - `database/migrations/001_initial_schema.sql` (`sales` lines 226–242, `operation_requests` lines 353–366)
- **Existing Implementation:**
  - `SalesService.processIdempotentOperation` skips idempotency checks completely when `idempotencyKey` is `undefined` (`if (!idempotencyKey) return runWithTenantUserId(...)`).
  - `OfflineController.syncItem` does not accept `@IdempotencyKey()`, and `OfflineService.processSync` keys `operation_requests` on `item.referenceNumber || item.id` and checks `sales` by `sale_number = item.referenceNumber`.
  - `sales` table has `CONSTRAINT uq_sales_company_number UNIQUE (company_id, sale_number)` but no `client_transaction_id` column or unique index.
- **Verified Defect:**
  1. Missing `Idempotency-Key` on `POST /sales/complete` or `POST /offline/sync` silently bypasses idempotency.
  2. `sales` lacks a DB-level `client_transaction_id` unique constraint, so if `operation_requests` fails or expires, a retry can insert a second sale and double-deduct inventory.
  3. `processIdempotentOperation` stores `'sha256-placeholder'` as `request_hash` instead of hashing the payload, allowing a reused key with a different payload to return a stale response.
- **Business Impact:** Network timeouts or dropped responses during checkout/sync can create duplicate financial invoices and double-deduct `store_inventory`.
- **Proposed Implementation:**
  1. Require `Idempotency-Key` header (UUID v4) on `POST /api/v1/sales/complete`, `POST /api/v1/sales/:id/complete`, and `POST /api/v1/offline/sync` (return `400 Bad Request` if missing on mobile/v2 requests, or enforce via a dedicated `RequireIdempotencyKeyGuard`).
  2. Compute SHA-256 of canonical request body for `operation_requests.request_hash`; return `422 Unprocessable Entity` (`IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`) if the same key is sent with a different body.
  3. Persist `client_transaction_id UUID` directly on `sales` inside the same PostgreSQL transaction as inventory deduction and `operation_requests` completion.
  4. On replay (`operation_requests.status = 'SUCCEEDED'`), return the exact stored JSON response with HTTP `200 OK` and header `X-Idempotent-Replay: true`.
- **API Contract:**
  - Headers: `Idempotency-Key: <uuid>` (required), `Authorization`, `X-Company-Id`, `X-Store-Id`.
  - Body: `CompleteSaleDto` / `OfflineSyncItem` includes optional `clientTransactionId?: string` (defaults to `Idempotency-Key` if UUID).
  - Response: `200 OK` with original `ApiResponse<SaleDetailView>` / `ApiResponse<OfflineSyncResult>` and `X-Idempotent-Replay: true` on replay.
- **Required PostgreSQL Migration (`025_mobile_p0_idempotency_and_offline_sync.sql`):**
  ```sql
  ALTER TABLE sales
      ADD COLUMN IF NOT EXISTS client_transaction_id UUID;

  CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_company_client_tx
      ON sales (company_id, client_transaction_id)
      WHERE client_transaction_id IS NOT NULL;
  ```
- **Backward Compatibility:** `client_transaction_id` is nullable; partial unique index ignores `NULL`, preserving 100% compatibility with existing web POS checkouts.
- **Automated Integration Tests:**
  - Submit identical `POST /api/v1/sales/complete` twice concurrently and sequentially with the same `Idempotency-Key` -> verify 1 row in `sales`, 1 `SALE_DEDUCTION` in `stock_movements`, and `X-Idempotent-Replay: true` on second response.
  - Submit same `Idempotency-Key` with different cart total -> verify `422`.
- **Release Acceptance Criteria:** Zero duplicate sales or stock deductions across 100 concurrent/retried timeout simulations.

---

## P0-2: Operation Lookup by Client Transaction ID (Timeout Reconciliation)

- **Exact Source Files:**
  - `apps/api/src/sales/sales.controller.ts` (lines 133–141 `getSale` — no `by-client-tx` route exists)
  - `apps/api/src/sales/sales.service.ts` (no lookup method by `client_transaction_id`)
- **Existing Implementation:** Only `GET /api/v1/sales/:id` (by server-generated `sales.id` UUID) and `GET /api/v1/sales?search=...` exist.
- **Verified Defect:** When `POST /sales/complete` or `POST /offline/sync` times out on mobile after the server commits, the mobile client does not know the server-generated `sales.id` and cannot deterministically verify whether the transaction committed.
- **Business Impact:** Mobile POS enters `ACKNOWLEDGEMENT_UNCERTAIN` and cannot safely auto-reconcile without risking duplicate billing or stuck outbox items.
- **Proposed Implementation:**
  - Add `GET /api/v1/sales/by-client-tx/:clientTransactionId` above `@Get(':id')` in `SalesController` (to avoid NestJS route shadowing by `:id`).
  - Query `sales` by `company_id = $1 AND client_transaction_id = $2` (protected by `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`, `StoreMembershipGuard`).
  - If found, return `SaleDetailView` (`200 OK`). If not found, also check `operation_requests` for `IN_PROGRESS` (`409` / `202`) vs absent (`404 Not Found`).
- **API Contract:**
  - `GET /api/v1/sales/by-client-tx/:clientTransactionId`
  - Roles: `OWNER`, `MANAGER`, `CASHIER`
  - Responses: `200 OK` (`ApiResponse<SaleDetailView>`), `404 Not Found` (`CLIENT_TX_NOT_FOUND`), `403 Forbidden` (cross-tenant/store).
- **Required PostgreSQL Migration:** Uses `idx_sales_company_client_tx` from P0-1.
- **Backward Compatibility:** Purely additive endpoint.
- **Automated Integration Tests:**
  - Commit sale with `clientTransactionId` -> `GET /sales/by-client-tx/:id` returns `200 OK` with matching `saleNumber` and `totalAmount`.
  - Unknown UUID -> `404`.
  - Valid UUID belonging to Company B queried by Company A -> `404` / `403`.
- **Release Acceptance Criteria:** Mobile `ACKNOWLEDGEMENT_UNCERTAIN` state machine resolves 100% of simulated post-commit timeouts via `by-client-tx` without creating a second sale.

---

## P0-3: Atomic Offline Replay & Structured Stock Conflict Policy

- **Exact Source Files:**
  - `apps/api/src/offline/offline.service.ts` (`processSync` lines 301–455)
  - `apps/api/src/offline/offline.types.ts`
- **Existing Implementation:**
  - `OfflineService.processSync` locks `store_inventory` with `FOR UPDATE` (line 327) and checks `available < reqQty` (line 336).
  - On insufficiency, it returns `{ synced: false, outcome: 'CONFLICT', item, conflictDetails: string }` with HTTP `200 OK` (controller line 71), and writes `item` to `operation_requests` with `status = 'FAILED'`.
  - Notice line 360–384: `OfflineService` also does **not** recompute/verify GST taxes (`tax_amount = 0` hardcoded on lines 373 & 394!) and does not check price mismatches or return structured `serverSnapshot` payloads.
- **Verified Defect:**
  1. Conflict response lacks machine-readable `conflictType` (`INSUFFICIENT_STOCK` | `PRICE_MISMATCH` | `INACTIVE_PRODUCT`) and `serverSnapshot` (`availableQuantity`, `serverUnitPrice`) needed by mobile UI for manager resolution.
  2. `tax_amount` is hardcoded to `0` in `OfflineService` (lines 373, 394), causing GST financial discrepancy vs online `SalesService.completeSale`.
  3. No `offline_conflicts` audit table or manager resolution workflow exists.
- **Business Impact:** Concurrent web + mobile sales cause unstructured conflict failures, and synced offline sales record `0` GST in PostgreSQL.
- **Proposed Implementation:**
  1. Standardize `OfflineSyncResult` conflict payload with `conflictType`, `conflicts: Array<{ variantId, sku, requestedQty, availableQty, expectedPrice, serverPrice }>`, and `serverSnapshot`.
  2. Delegate tax calculation & sale insertion in `OfflineService` to shared `SalesService` / `GstEngineService` logic so GST breakdown (`tax_amount`, `hsn_code`, `gst_rate`) matches online sales.
  3. Record unresolved conflicts in `offline_conflicts` table; restrict override/resolution endpoints (`POST /api/v1/offline/conflicts/:id/resolve`) to `OWNER` and `MANAGER`.
- **API Contract:**
  - `POST /api/v1/offline/sync` -> returns HTTP `200` (for `SYNCED`) or HTTP `409 Conflict` / structured `200` with `{ synced: false, outcome: 'CONFLICT', conflictType: 'INSUFFICIENT_STOCK' | 'PRICE_MISMATCH', serverSnapshot: {...} }`.
- **Required PostgreSQL Migration:**
  ```sql
  CREATE TABLE IF NOT EXISTS offline_conflicts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      client_transaction_id UUID NOT NULL,
      provisional_reference TEXT NOT NULL,
      conflict_type VARCHAR(50) NOT NULL CHECK (conflict_type IN ('INSUFFICIENT_STOCK', 'PRICE_MISMATCH', 'INACTIVE_PRODUCT')),
      payload JSONB NOT NULL,
      server_snapshot JSONB NOT NULL,
      resolution_status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (resolution_status IN ('PENDING', 'RESOLVED_OVERRIDE', 'DISCARDED')),
      resolved_by UUID REFERENCES user_profiles(id),
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ALTER TABLE offline_conflicts ENABLE ROW LEVEL SECURITY;
  ```
- **Backward Compatibility:** Additive table and extended response fields; existing `synced`, `outcome`, `item`, `conflictDetails` fields preserved.
- **Automated Integration Tests:** Concurrent web sale depletes stock from 2 to 0 -> mobile offline sync for qty 1 returns structured `INSUFFICIENT_STOCK` with `availableQty: 0` without mutating inventory.
- **Release Acceptance Criteria:** Zero negative inventory without manager override; 100% GST parity between online and offline-synced sales.

---

## P0-4: Offline Device Authorization & Lease Revocation

- **Exact Source Files:**
  - `apps/api/src/auth/auth.controller.ts` (lines 85–104 `login`, 164–175 `refresh`)
  - `apps/api/src/auth/auth.service.ts`
  - `apps/api/src/offline/offline.controller.ts`
- **Existing Implementation:** `AuthController` exposes `/auth/login`, `/auth/refresh`, `/auth/session`, `/auth/logout`, but has no device registration, lease expiration timestamp, or device revocation mechanism.
- **Verified Defect:** Mobile relies solely on a local 24-hour lease (`evaluateOfflineAuthorization` in `src/features/auth/auth.service.ts`). If a cashier is terminated or a tablet is stolen, the server cannot revoke the device's offline lease or reject `/offline/sync` from that `deviceId`.
- **Business Impact:** Terminated staff or stolen devices retain cached offline POS access for up to 24 hours and could attempt unauthorized offline syncs.
- **Proposed Implementation:**
  1. Add `mobile_devices` table bound to `(company_id, store_id, user_id, device_id)`.
  2. Add `POST /api/v1/devices/register` (called on mobile login/store selection) and `POST /api/v1/devices/:deviceId/revoke` (`OWNER` / `MANAGER` only).
  3. Return `offlineLeaseExpiresAt` in `/auth/login` and `/auth/refresh` responses.
  4. Enforce device revocation check in `/auth/refresh` and `/offline/sync` (`X-Device-Id` header), returning `403 Forbidden` with `code: 'DEVICE_REVOKED'`.
- **API Contract:**
  - `POST /api/v1/devices/register` -> `{ deviceId, deviceName, platform, appVersion, storeId }` -> `{ registered: true, offlineLeaseExpiresAt }`
  - `POST /api/v1/devices/:deviceId/revoke` -> `{ revoked: true, revokedAt }`
- **Required PostgreSQL Migration:**
  ```sql
  CREATE TABLE IF NOT EXISTS mobile_devices (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
      device_id VARCHAR(128) NOT NULL,
      device_name VARCHAR(255),
      platform VARCHAR(32) NOT NULL DEFAULT 'android',
      app_version VARCHAR(32),
      offline_lease_expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      revoked_by UUID REFERENCES user_profiles(id),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_mobile_device_binding UNIQUE (company_id, user_id, device_id)
  );
  ALTER TABLE mobile_devices ENABLE ROW LEVEL SECURITY;
  ```
- **Backward Compatibility:** Additive table and endpoints; web POS sessions without `X-Device-Id` remain unaffected.
- **Automated Integration Tests:** Register device -> revoke device -> `/auth/refresh` and `/offline/sync` with that `X-Device-Id` return `403 DEVICE_REVOKED`.
- **Release Acceptance Criteria:** Revoked device is blocked on next sync/refresh and mobile clears local lease upon receiving `DEVICE_REVOKED`.

---

## P0-5: Offline Invoice Numbering Policy

- **Exact Source Files:**
  - `apps/api/src/offline/offline.service.ts` (lines 303–306, 371–378)
  - `apps/api/src/sales/sales.service.ts` (uses `store_bill_sequences` for sequential `INV-...` numbers)
  - `database/migrations/001_initial_schema.sql` (`sales.sale_number`)
- **Existing Implementation:** `OfflineService.processSync` writes `item.referenceNumber` (e.g., `MOB-device-12345`) directly into `sales.sale_number` (line 378), bypassing `store_bill_sequences`.
- **Verified Defect:** Mobile provisional references (`MOB-...`) are stored as final `sale_number` values instead of generating an authoritative sequential GST invoice number (`INV-...`) from `store_bill_sequences`.
- **Business Impact:** Violates Indian GST sequential tax invoice numbering requirements and prevents clean mapping between provisional offline receipts and final server tax invoices.
- **Proposed Implementation:**
  1. Add `provisional_reference TEXT` column to `sales` with unique partial index `(company_id, provisional_reference) WHERE provisional_reference IS NOT NULL`.
  2. On `/offline/sync`, accept `provisionalReference` (`MOB-...`), generate the next authoritative sequential `sale_number` (`INV-...`) using `store_bill_sequences` inside the transaction, and store both `sale_number` and `provisional_reference`.
  3. Return `serverSaleNumber` (authoritative `INV-...`) alongside `provisionalReference` in `OfflineSyncResult` so mobile updates its local SQLite `invoice_number` and `is_provisional = 0`.
- **API Contract:**
  - Request (`OfflineSyncItem`): `{ ..., referenceNumber: 'MOB-...', provisionalReference: 'MOB-...', clientTransactionId: '<uuid>' }`
  - Response (`OfflineSyncResult`): `{ synced: true, outcome: 'SYNCED', syncedEntityId: '<uuid>', serverSaleNumber: 'INV-ST01-000124', provisionalReference: 'MOB-...' }`
- **Required PostgreSQL Migration:**
  ```sql
  ALTER TABLE sales
      ADD COLUMN IF NOT EXISTS provisional_reference TEXT;

  CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_company_provisional_ref
      ON sales (company_id, provisional_reference)
      WHERE provisional_reference IS NOT NULL;
  ```
- **Backward Compatibility:** Nullable additive column; existing web POS sales have `provisional_reference = NULL`.
- **Automated Integration Tests:** Sync offline `MOB-001` -> verify `sales.provisional_reference = 'MOB-001'`, `sales.sale_number = 'INV-...'`, and response returns `serverSaleNumber`.
- **Release Acceptance Criteria:** Every synced offline sale receives a gap-free sequential `INV-...` number mapped to its `MOB-...` provisional reference.
