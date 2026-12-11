# Offline Synchronization Design — HyperCode Smart Retail POS Mobile

## 1. Durable Outbox Lifecycle

Every offline-eligible write operation (starting with Cash / manual POS sales) is persisted in a single atomic SQLite transaction (`createAtomicLocalSaleAndOutbox`):
1. Inserts `local_sales` row (`id = clientTransactionId` UUID, unique `(company_id, invoice_number)`).
2. Inserts `local_sale_items` and `local_payments` rows.
3. Deducts local `stock_cache` quantity.
4. Inserts `transaction_outbox` row with `status = 'PENDING'`, `client_transaction_id`, and `idempotency_key`.
5. Clears `draft_carts` for `(company_id, store_id)`.

## 2. Outbox States

- `PENDING`: Ready for sync.
- `SYNCING`: Currently in flight to `/api/v1/offline/sync`.
- `SYNCED`: Server acknowledged persistence (`syncedEntityId` recorded).
- `FAILED`: Transient or permanent failure (`attemptCount` incremented; `nextRetryAt` scheduled with exponential backoff + 25% jitter).
- `CONFLICT`: Server returned `409` or `outcome = 'CONFLICT'`, or an unverified online payment was detected.

## 3. Crash & Interruption Recovery

On startup or via **Sync Center -> Recover Stuck** / **Offline Recovery**, `recoverInterruptedSyncItems()` resets any `SYNCING` records (left behind by an app crash or force-close mid-request) back to `PENDING` so they are safely retried using the same `idempotency_key`.

## 4. Payment Safety Rules

- Cash and manually recorded offline payments are marked `paymentVerificationStatus = 'RECORDED'`.
- Razorpay gateway payments require active internet + backend reachability + verified gateway confirmation (`PROVIDER_VERIFIED`) and are blocked offline.
- `OfflineSyncEngine` refuses to sync any `CARD` sale whose `paymentVerificationStatus` is `FAILED`.
