# Verified Backend API Contracts — HyperCode Smart Retail OS

**Source Verified:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-os\apps\api\src\*`  
**Reference Branch / Commit:** `fix/unified-production-bugs` @ `c4e70e3`  
**Global Prefix:** `/api/v1` (except `GET /` and `GET /health`)  
**Global ValidationPipe:** `whitelist: true`, `transform: true`, `forbidNonWhitelisted: true`, `enableImplicitConversion: true`  
**Required Tenant/Auth Headers:**
- `Authorization: Bearer <accessToken>`
- `X-Company-Id: <companyUuid>`
- `X-Store-Id: <storeUuid>` (evaluated by `StoreMembershipGuard` alongside `params.storeId`, `query.storeId`, `body.storeId`)
- `Idempotency-Key: <uuid>` (or `X-Idempotency-Key`)

---

## 1. Health & Authentication

### `GET /health`
- **Auth:** Public (excluded from `/api/v1` prefix)
- **Response:** `{ status: string, database?: string, ... }`

### `POST /api/v1/auth/login`
- **Guards:** `RateLimiterGuard`
- **Body (`LoginDto`):** `{ email: string, password: string }`
- **Response:** `{ success: true, data: { accessToken, refreshToken, expiresAt?, user, memberships, company?, role? }, message }`
- **Errors:** `401 Unauthorized`, `429 Too Many Requests`

### `POST /api/v1/auth/refresh`
- **Guards:** Public
- **Body (`RefreshTokenDto`):** `{ refreshToken: string }`
- **Response:** `{ success: true, data: { accessToken, refreshToken, expiresAt? } }`

### `POST /api/v1/auth/logout`
- **Guards:** Public / Token
- **Response:** `{ success: true, message }`

---

## 2. Company & Store Context

### `GET /api/v1/company/profile`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`
- **Response:** `{ success: true, data: CompanyProfileDto }` (`id`, `name`, `gstin`, `address`, `phone`, `email`, `currency`)

### `GET /api/v1/company/stores`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`
- **Response:** `{ success: true, data: StoreDto[] }` (`id`, `companyId`, `name`, `code`, `address`, `phone`, `isActive`)

---

## 3. Products & Inventory

### `GET /api/v1/products`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`
- **Query (`ProductQueryDto`):** `page`, `limit`, `search`, `categoryId`, `storeId`, `isActive`
- **Response:** `{ success: true, data: PaginatedResponse<ProductDetailView> }` (each product contains `variants[]` with `variantId`/`id`, `sku`, `retailPrice`, `costPrice`, `barcodes[]`, `gstRate`, `isTaxInclusive`, `hsnCode`)
- **Limitation Verified:** No `updatedSince` incremental sync or deleted product tombstone feed in current `ProductQueryDto`.

### `GET /api/v1/products/barcode/:barcode`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`
- **Query:** `storeId?`
- **Response:** `{ success: true, data: ProductDetailView }`

### `GET /api/v1/inventory/balances/:storeId`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`, `StoreMembershipGuard`
- **Response:** `{ success: true, data: StockBalanceView[] }` (`variantId`, `productId`, `onHandQuantity`, `allocatedQuantity`, `availableQuantity`, `lowStockThreshold`)

---

## 4. Sales & Receipts

### `POST /api/v1/sales/draft`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`, `StoreMembershipGuard` (`OWNER`, `MANAGER`, `CASHIER`)
- **Body (`CreateDraftSaleDto`):** `{ storeId, lines: [...], ... }`
- **Response (`201 Created`):** `{ success: true, data: SaleDetailView }`

### `POST /api/v1/sales/complete`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`, `StoreMembershipGuard` (`OWNER`, `MANAGER`, `CASHIER`)
- **Headers:** `Idempotency-Key: <uuid>` (processed by `SalesService.processIdempotentOperation` via `operation_requests` table when PostgreSQL is live)
- **Body (`CompleteSaleDto`):** `{ storeId, saleId?, paymentMethod, completionPolicy?, notes?, lines: [{ variantId, quantity, unitPrice, discountAmount?, taxAmount? }], payments: [{ paymentMethod, amount, referenceNumber? }] }`
- **Response (`200 OK`):** `{ success: true, data: SaleDetailView, message }`
- **Idempotency Behavior Verified:**
  - Checks `operation_requests` by `(company_id, idempotency_key)`.
  - If `SUCCEEDED`, returns cached `response_body`.
  - If `IN_PROGRESS`, throws `409 ConflictException`.
  - **Limitation:** No `GET /sales/by-client-tx/:clientTransactionId` lookup endpoint if the response is lost and `operation_requests` row was not yet committed or expired.

### `GET /api/v1/sales` & `GET /api/v1/sales/:id` & `GET /api/v1/sales/:id/receipt` & `GET /api/v1/receipts/:saleId`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`, `StoreMembershipGuard` (`ReceiptsController` uses `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`)
- **Response:** `SalesListResponse` / `SaleDetailView` / `ReceiptDataView`

---

## 5. Offline Synchronization (`/offline`)

### `GET /api/v1/offline/queue`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`
- **Response:** `{ success: true, data: OfflineSyncItem[], meta: { totalCount } }`

### `POST /api/v1/offline/sync` & `POST /api/v1/offline/batch-sync`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`
- **Body (`/offline/sync`):** `OfflineSyncItem` (`id`, `type: 'SALE' | 'RECEIVING' | 'EXPENSE' | 'RETURN'`, `referenceNumber`, `amount`, `payload`, `status`, `retryCount`, `createdAt`)
- **Response (`200 OK`):** `{ success: boolean, data: OfflineSyncResult, message }` (`synced: boolean`, `outcome: 'SYNCED' | 'CONFLICT' | 'REJECTED'`, `syncedEntityId?`, `conflictDetails?`)
- **Idempotency & Transaction Boundaries Verified (`OfflineService.processSync`):**
  - Checks `operation_requests` by `(company_id, item.referenceNumber || item.id)`.
  - Inside `databaseService.transaction`, checks `sales` for `(company_id, sale_number = item.referenceNumber)` and locks `store_inventory` with `FOR UPDATE`.
  - If `available < reqQty`, returns `{ synced: false, outcome: 'CONFLICT', conflictDetails }` and records `FAILED` in `operation_requests`.
  - **Limitation:** Does not yet enforce `Idempotency-Key` header separately from `referenceNumber`, nor does it validate `clientTransactionId` UUID column or reject unverified `CARD` offline claims.

---

## 6. Payments (`/payments` & `/webhooks/payments`)

### `GET /api/v1/payments/pos-methods`
- **Guards:** `SupabaseAuthGuard`, `TenantGuard`, `RolesGuard`, `StoreMembershipGuard` (`OWNER`, `MANAGER`, `CASHIER`)
- **Response:** `{ success: true, data: PosAvailablePaymentMethods }` (`cashEnabled`, `upiQrEnabled`, `cardCheckoutEnabled`, `provider`, `sandboxMode`, `onboardingStatus`)

### `POST /api/v1/payments/attempts`
- **Guards:** `OWNER`, `MANAGER`, `CASHIER` + `StoreMembershipGuard`
- **Headers:** `Idempotency-Key`
- **Body (`InitiatePaymentAttemptDto`):** `{ saleId: string, channel: 'UPI_DYNAMIC_QR' | 'CARD_CHECKOUT' }`
- **Response (`201 Created`):** `{ success: true, data: PaymentSessionResponse }` (`attemptId`, `status`, `providerOrderId`, `qrImageUrl`, `qrPayload`, `checkoutUrl`, `publicKeyId`, `sandboxMode`, `expiresAt`, `saleCompleted`)

### `POST /api/v1/payments/attempts/:id/verify-card`
- **Body (`VerifyCardCheckoutDto`):** `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }`
- **Response (`200 OK`):** `{ success: true, data: PaymentSessionResponse }`

### `GET /api/v1/payments/attempts/:id`, `POST /api/v1/payments/attempts/:id/reconcile`, `POST /api/v1/payments/attempts/:id/cancel`
- **Guards:** `OWNER`, `MANAGER`, `CASHIER` + `StoreMembershipGuard`
- **Response:** `{ success: true, data: PaymentSessionResponse }`

### `POST /api/v1/webhooks/payments/:provider`
- **Auth:** Public webhook with raw-body cryptographic signature verification (`x-razorpay-signature`, `x-razorpay-event-id`).
