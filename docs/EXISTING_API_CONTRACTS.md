# Existing API Contracts — HyperCode Smart Retail OS

**Base Prefix:** `/api/v1` (except `/health` which is excluded from global prefix)  
**Standard Headers:**
- `Authorization: Bearer <access_token>`
- `X-Company-Id: <company_uuid>`
- `X-Store-Id: <store_uuid>`
- `Idempotency-Key: <uuid>` (or `X-Idempotency-Key`)
- `Content-Type: application/json`

**Standard Envelope:** `{ success: boolean, data?: T, message?: string, meta?: Record<string, unknown> }`

---

## 1. Health & Auth (`/auth`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Container & backend health probe |
| `GET` | `/api/v1/auth/status` | Public | Auth service status |
| `POST` | `/api/v1/auth/register` | `RateLimiterGuard` | Register new owner/store/company |
| `POST` | `/api/v1/auth/login` | `RateLimiterGuard` | Email/password login; returns `accessToken`, `refreshToken`, `user`, `memberships` |
| `GET` | `/api/v1/auth/session` | `SupabaseAuthGuard`, `TenantGuard` | Current session & active tenant context |
| `GET` | `/api/v1/auth/me` | `SupabaseAuthGuard`, `TenantGuard` | Current user profile & memberships |
| `POST` | `/api/v1/auth/logout` | Public/Token | Invalidates session |
| `POST` | `/api/v1/auth/refresh` | Public | Rotates `refreshToken` and returns new `accessToken` + `refreshToken` |

## 2. Company & Stores (`/company`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/company/profile` | `SupabaseAuthGuard`, `TenantGuard` | Active company details |
| `GET` | `/api/v1/company/stores` | `SupabaseAuthGuard`, `TenantGuard` | Authorized stores for tenant |
| `GET` | `/api/v1/company/stores/:id` | `SupabaseAuthGuard`, `TenantGuard` | Single store details |

## 3. Products (`/products`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/products` | `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard` | List products |
| `GET` | `/api/v1/products/search` | Auth + Tenant | Search products by query |
| `GET` | `/api/v1/products/barcode/:barcode` | Auth + Tenant | Lookup product by barcode |
| `GET` | `/api/v1/products/:id` | Auth + Tenant | Product details |
| `POST` | `/api/v1/products` | `OWNER`, `MANAGER` | Create product |
| `PATCH` | `/api/v1/products/:id` | `OWNER`, `MANAGER` | Update product |
| `DELETE` | `/api/v1/products/:id` | `OWNER`, `MANAGER` | Delete product |
| `GET/POST/PUT/DELETE` | `/api/v1/products/:id/image` | `OWNER`, `MANAGER` (write) | Product image management |

## 4. Inventory (`/inventory`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/inventory/balances/:storeId` | Auth + Tenant + Store | Store stock balances |
| `GET` | `/api/v1/inventory/movements/:storeId` | Auth + Tenant + Store | Stock ledger movements |
| `POST` | `/api/v1/inventory/adjustments` | `OWNER`, `MANAGER`, `INVENTORY_CLERK` | `STOCK_IN`, `STOCK_OUT`, `CORRECTION` |
| `GET` | `/api/v1/inventory/adjustments/:storeId` | `OWNER`, `MANAGER`, `INVENTORY_CLERK` | Adjustment history |
| `POST` | `/api/v1/inventory/opening-stock` | `OWNER`, `MANAGER`, `INVENTORY_CLERK` | Opening stock entry |
| `GET/POST` | `/api/v1/inventory/receiving*` | `OWNER`, `MANAGER`, `INVENTORY_CLERK` | Draft & confirm receiving |
| `GET/PATCH` | `/api/v1/inventory/stock-settings*` | `OWNER`, `MANAGER`, `INVENTORY_CLERK` | Store stock unit & threshold settings |
| `POST` | `/api/v1/inventory/supplier-bills/{extract,commit}` | `OWNER`, `MANAGER`, `INVENTORY_CLERK` | OCR bill extraction & commit |

## 5. Sales & Receipts (`/sales`, `/receipts`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/sales/pos/lookup` | `OWNER`, `MANAGER`, `CASHIER` | Fast POS product/barcode lookup |
| `POST` | `/api/v1/sales/draft` | `OWNER`, `MANAGER`, `CASHIER` | Create draft sale |
| `POST` | `/api/v1/sales/:id/cancel` | `OWNER`, `MANAGER`, `CASHIER` | Cancel draft sale |
| `POST` | `/api/v1/sales/:id/payments` | `OWNER`, `MANAGER`, `CASHIER` | Record payment against sale |
| `POST` | `/api/v1/sales/complete` | `OWNER`, `MANAGER`, `CASHIER` | Direct POS checkout completion |
| `POST` | `/api/v1/sales/:id/complete` | `OWNER`, `MANAGER`, `CASHIER` | Complete existing draft sale |
| `GET` | `/api/v1/sales` | `OWNER`, `MANAGER`, `CASHIER` | Sales history |
| `GET` | `/api/v1/sales/:id` | `OWNER`, `MANAGER`, `CASHIER` | Sale detail |
| `GET` | `/api/v1/sales/:id/receipt` | `OWNER`, `MANAGER`, `CASHIER` | Sale receipt payload |
| `GET` | `/api/v1/receipts/:saleId` | `OWNER`, `MANAGER`, `CASHIER` | Receipt endpoint |

## 6. Returns (`/returns`) & Suppliers (`/suppliers`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/returns` | `OWNER`, `MANAGER`, `CASHIER` | List returns |
| `GET` | `/api/v1/returns/sale/:saleId` | `OWNER`, `MANAGER`, `CASHIER` | Returns for a sale |
| `GET` | `/api/v1/returns/:id` | `OWNER`, `MANAGER`, `CASHIER` | Return detail |
| `POST` | `/api/v1/returns` | `OWNER`, `MANAGER`, `CASHIER` | Process return (`RESELLABLE` / `DAMAGED`) |
| `POST` | `/api/v1/returns/:id/refund` | `OWNER`, `MANAGER` | Issue refund |
| `GET` | `/api/v1/suppliers` | Auth + Tenant | List suppliers |
| `GET` | `/api/v1/suppliers/:id` | Auth + Tenant | Supplier detail |
| `POST/PATCH` | `/api/v1/suppliers` | `OWNER`, `MANAGER` | Create / update supplier |

## 7. Payments (`/payments`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/payments/pos-methods` | `OWNER`, `MANAGER`, `CASHIER` | Available payment methods for store |
| `POST` | `/api/v1/payments/attempts` | `OWNER`, `MANAGER`, `CASHIER` | Create Razorpay / gateway attempt |
| `GET` | `/api/v1/payments/attempts/:id` | `OWNER`, `MANAGER`, `CASHIER` | Poll attempt status |
| `POST` | `/api/v1/payments/attempts/:id/reconcile` | `OWNER`, `MANAGER`, `CASHIER` | Reconcile gateway status |
| `POST` | `/api/v1/payments/attempts/:id/verify-card` | `OWNER`, `MANAGER`, `CASHIER` | Verify Razorpay card checkout signature |
| `POST` | `/api/v1/payments/attempts/:id/cancel` | `OWNER`, `MANAGER`, `CASHIER` | Cancel pending attempt |
| `POST` | `/api/v1/payments/attempts/:id/refund` | `OWNER`, `MANAGER` | Gateway refund |
| `GET` | `/api/v1/payments/report` | `OWNER`, `MANAGER` | Payment settlement & exception report |
| `GET/PUT/DELETE` | `/api/v1/payments/config` | `OWNER` (`GET` also `MANAGER`) | Merchant Razorpay config |

## 8. Reports (`/reports`) & Tax Compliance (`/tax-compliance`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/reports/daily-summary` | `OWNER`, `MANAGER`, `CASHIER` | Daily sales, collections, returns, expenses |
| `GET` | `/api/v1/reports/inventory-summary` | `OWNER`, `MANAGER` | Valuation & stock summary |
| `GET` | `/api/v1/reports/low-stock` | `OWNER`, `MANAGER` | Low stock alerts |
| `GET` | `/api/v1/reports/stock-movements` | `OWNER`, `MANAGER` | Movement report |
| `GET` | `/api/v1/reports/supplier-receiving` | `OWNER`, `MANAGER` | Supplier receiving report |
| `GET/PUT/POST` | `/api/v1/tax-compliance/*` | `OWNER`, `MANAGER` (select `GET`/`POST` `CASHIER`) | GST profile, rules, preview, documents, ITC, accounting, ITR, audit |

## 9. Offline Synchronization (`/offline`)

| Method | Path | Guards / Roles | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/offline/queue` | `SupabaseAuthGuard`, `TenantGuard` | Reads `operation_requests` where `resource_path LIKE '/offline/sync/%'` (or in-memory ledger) |
| `POST` | `/api/v1/offline/queue` | `SupabaseAuthGuard`, `TenantGuard` | Queue offline item (`SALE`, `RECEIVING`, `EXPENSE`, `RETURN`) |
| `POST` | `/api/v1/offline/sync` | `SupabaseAuthGuard`, `TenantGuard` | Sync single `OfflineSyncItem` |
| `POST` | `/api/v1/offline/sync/:id` | `SupabaseAuthGuard`, `TenantGuard` | Sync queued item by ID |
| `POST` | `/api/v1/offline/batch-sync` | `SupabaseAuthGuard`, `TenantGuard` | Batch sync `{ items: OfflineSyncItem[] }` |
| `DELETE` | `/api/v1/offline/queue/resolved` | `SupabaseAuthGuard`, `TenantGuard` | Clear resolved items |
| `POST` | `/api/v1/offline/clear-resolved` | `SupabaseAuthGuard`, `TenantGuard` | Clear resolved items (POST alias) |
