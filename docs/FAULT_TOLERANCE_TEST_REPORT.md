# Fault Tolerance Test Report — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09

---

## 1. Test Coverage Breakdown (Actual Results)
| Category | Test Suite / Method | Result |
| :--- | :--- | :--- |
| Unit & Mock Adapter Tests | `tests/fault-tolerance-and-state-machine.test.ts`, `tests/environment-and-checkout.test.ts`, `tests/sqlite-and-outbox.test.ts`, `tests/api-client.test.ts`, `tests/network-and-payments.test.ts` | **PASSED** (all 9 suites, 33/33 tests) |
| Native SQLite On-Device Tests | Physical Android device / APK | **PENDING** (no physical device / `adb` attached) |
| Live Staging API Integration Tests | Staging NestJS + PostgreSQL | **BLOCKED** (no staging API URL or credentials configured) |

## 2. Fault Injection Scenarios Verified
- **Lost Server Acknowledgement / Timeout:** Transitions `local_sales` to `ACKNOWLEDGEMENT_UNCERTAIN` while preserving `clientTransactionId` and `idempotencyKey`; reconciles to `SERVER_CONFIRMED` upon replay without duplicate sales.
- **SQLite Write Failure Rollback:** Mid-transaction failure rolls back `local_sales`, `local_sale_items`, `local_inventory_movements`, `local_payments`, and `transaction_outbox`.
- **HTTP 409 Conflict / HTTP 400 Permanent / HTTP 401 Auth Expiry:** Classified accurately in `OfflineSyncEngine`; 401 pauses sync and preserves `PENDING`; 400 transitions to `FAILED_PERMANENT`; 409 transitions to `CONFLICT`.
- **Duplicate Checkout Taps:** Prevented via `checkoutLockRef` in UI and `UNIQUE(client_transaction_id)` in `transaction_outbox`.

## 3. Offline Stress Benchmark (InMemorySqliteAdapter)
Measured in `tests/fault-tolerance-and-state-machine.test.ts`:
- **10 sales:** 11 ms total (1.10 ms/sale)
- **50 sales:** 46 ms total (0.92 ms/sale)
- **100 sales:** 138 ms total (1.38 ms/sale)
- **500 sales:** 1,572 ms total (3.14 ms/sale)
- **1,000 sales:** 5,402 ms total (5.40 ms/sale)
