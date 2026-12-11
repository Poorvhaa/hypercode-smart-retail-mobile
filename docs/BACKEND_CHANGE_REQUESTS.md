# Backend Change Requests — HyperCode Smart Retail POS Mobile

> **Note:** No changes were made to `D:\HyperCode-POS-Workspace\hypercode-smart-retail-os`. These are proposals required before enabling real production offline-first mobile sales sync.

---

## P0 — Release Blockers (Required Before Production Offline Billing)

### 1. Persistent Server-Side Idempotency Across All Write Endpoints
- **Existing Limitation:** `POST /api/v1/sales/complete` and `POST /api/v1/offline/sync` rely on `operation_requests` only when PostgreSQL is connected, and `OfflineService` uses `item.referenceNumber || item.id` rather than a mandatory `Idempotency-Key` header + unique constraint on `sales`.
- **Business Impact:** Retries after a network timeout or dropped response can create duplicate financial sales and double-deduct stock.
- **Proposed API Contract:** Enforce `Idempotency-Key` header on `POST /api/v1/sales/complete` and `POST /api/v1/offline/sync`; return the original `200 OK` response body on replay with `X-Idempotent-Replay: true`.
- **Proposed Database Change:** `ALTER TABLE sales ADD COLUMN client_transaction_id UUID; CREATE UNIQUE INDEX idx_sales_company_client_tx ON sales (company_id, client_transaction_id) WHERE client_transaction_id IS NOT NULL;`
- **Security Considerations:** Scope idempotency keys by `(company_id, idempotency_key)` to prevent cross-tenant key probing.
- **Migration Compatibility:** Additive nullable column + partial unique index; 100% backward compatible with existing web POS.
- **Acceptance Tests:** Submit identical `POST /sales/complete` twice with same `Idempotency-Key` -> verify 1 sale row, 1 stock deduction, identical response.

### 2. Operation Lookup by Client Transaction ID (Timeout Reconciliation)
- **Existing Limitation:** No endpoint exists to query whether a timed-out `clientTransactionId` or `idempotencyKey` succeeded on the server.
- **Business Impact:** Mobile POS cannot definitively reconcile uncertain timeouts without risking duplicate bills.
- **Proposed API Contract:** `GET /api/v1/sales/by-client-tx/:clientTransactionId` (Auth + Tenant + Store guards) returning `SaleDetailView` or `404`.
- **Proposed Database Change:** Uses `idx_sales_company_client_tx` above.
- **Security Considerations:** Enforce `TenantGuard` + `StoreMembershipGuard`.
- **Migration Compatibility:** Non-breaking additive endpoint.
- **Acceptance Tests:** Query existing `clientTransactionId` -> `200 OK`; unknown -> `404`; cross-tenant -> `403/404`.

### 3. Atomic Offline Replay & Stock Conflict Policy
- **Existing Limitation:** `OfflineService` checks `sale_number` uniqueness and locks inventory, but concurrent web + mobile sales can still cause stock conflicts without standardized structured conflict payloads.
- **Business Impact:** Offline sales may fail silently or overwrite stock without manager visibility.
- **Proposed API Contract:** Return `{ synced: false, outcome: 'CONFLICT', conflictType: 'INSUFFICIENT_STOCK' | 'PRICE_MISMATCH', serverSnapshot: {...} }` with HTTP `200` or `409`.
- **Proposed Database Change:** Optional `offline_conflicts` audit table for manager resolution.
- **Security Considerations:** Only `OWNER` / `MANAGER` may override/resolve conflicts.
- **Migration Compatibility:** Additive.
- **Acceptance Tests:** Concurrent web sale depletes stock -> mobile offline sync returns structured `INSUFFICIENT_STOCK` conflict.

### 4. Offline Device Authorization & Lease Tokens
- **Existing Limitation:** Mobile enforces a local 24h offline lease (`evaluateOfflineAuthorization`), but the backend has no device registration or server-side revocation endpoint.
- **Business Impact:** A terminated cashier's device could continue offline demo/cached access until the 24h local window expires.
- **Proposed API Contract:** `POST /api/v1/devices/register` and `POST /api/v1/devices/:id/revoke`; return `offlineLeaseExpiresAt` in `/auth/login` and `/auth/refresh`.
- **Proposed Database Change:** `mobile_devices (id, company_id, store_id, user_id, device_id, revoked_at, last_seen_at)`.
- **Security Considerations:** Bind lease to `deviceId + userId + storeId`.
- **Migration Compatibility:** Additive.
- **Acceptance Tests:** Revoke device -> next `/auth/refresh` or `/offline/sync` returns `403 DEVICE_REVOKED`.

### 5. Offline Invoice Numbering Policy
- **Existing Limitation:** Mobile generates provisional `MOB-<device>-<ts>` references locally; legal GST invoices require sequential, gap-free or approved series numbering.
- **Business Impact:** Provisional local references could be mistaken for final GST tax invoices if not mapped on sync.
- **Proposed API Contract:** Accept `provisionalReference` on `/offline/sync` and return authoritative `serverSaleNumber` in `OfflineSyncResult`.
- **Proposed Database Change:** `ALTER TABLE sales ADD COLUMN provisional_reference TEXT;`
- **Security Considerations:** Server remains sole authority for final GST invoice numbers.
- **Migration Compatibility:** Additive nullable column.
- **Acceptance Tests:** Sync offline sale -> server returns final `INV-...` number mapped to `provisionalReference`.

---

## P1 — Important (Scale, Bandwidth & Financial Accuracy)

### 6. Incremental Product & Inventory Sync (`updatedSince`)
- **Existing Limitation:** `GET /api/v1/products` and `GET /api/v1/inventory/balances/:storeId` only support full-list/paginated fetches without `updatedSince`.
- **Business Impact:** Re-downloading 10,000+ products consumes mobile data and battery.
- **Proposed API Contract:** Support `updatedSince=<ISO8601>` query parameter on `/products` and `/inventory/balances/:storeId`.
- **Proposed Database Change:** Index `(company_id, updated_at)` on `products` and `(store_id, updated_at)` on `store_inventory`.
- **Migration Compatibility:** Optional query parameter; existing callers unaffected.

### 7. Deleted Product Tombstones
- **Existing Limitation:** Soft-deleted/archived products may disappear from paginated `/products` without tombstone markers.
- **Proposed API Contract:** Include `deletedAt` / `status: 'ARCHIVED'` in `updatedSince` responses so mobile SQLite deletes/deactivates them.

### 8. Price-Change & Payment Reconciliation Guardrails
- **Existing Limitation:** `OfflineService` does not explicitly reject queued `SALE` items with `paymentMethod = 'CARD'` lacking a `PROVIDER_VERIFIED` `gatewayAttemptId`.
- **Proposed API Contract:** Reject unverified digital/card offline claims with `422 UNVERIFIED_PAYMENT` and expose `GET /api/v1/payments/attempts/by-sale/:clientTxId`.

---

## P2 — Enhancements

### 9. GST Rule Bundle Snapshot (`GET /api/v1/tax-compliance/bundle`)
- **Proposed API Contract:** Lightweight JSON bundle of active company HSN/SAC tax rules for 100% offline parity with `GstEngineService`.

### 10. API Contract Version Header
- **Proposed API Contract:** Return `X-API-Contract-Version` on responses and validate `X-Mobile-Client-Version`.
