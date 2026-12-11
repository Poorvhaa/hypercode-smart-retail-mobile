# Test Report — HyperCode Smart Retail POS Mobile (Day 2)

## Executed Quality Checks (Post-Final Edit)

1. **TypeScript Strict Typecheck (`npm run typecheck` -> `tsc --noEmit`)**
   - **Result:** PASSED (exit code `0`, 0 errors).
2. **ESLint (`npm run lint` -> `expo lint`)**
   - **Result:** PASSED (exit code `0`, 0 errors, 0 warnings).
3. **Expo Diagnostics (`npx expo-doctor`)**
   - **Result:** PASSED (18/18 checks passed).
4. **Automated Test Suite (`npm test -- --ci --verbose` -> `jest --ci --verbose`)**
   - **Result:** PASSED — **7 test suites passed, 25 tests passed, 0 failed, 0 skipped**.
   - **Note on Database Tests:** Repository, migration, and checkout persistence tests execute against a deterministic in-memory `SqliteAdapter` (`tests/helpers/in-memory-sqlite.ts`) with full transaction rollback simulation, as Jest runs in Node without a native Android `expo-sqlite` runtime.

---

## Test Suites Breakdown

- `tests/api-client.test.ts` (3/3): Auth/tenant/idempotency headers, single-flight 401 token refresh, non-idempotent POST safety.
- `tests/auth-security.test.ts` (5/5): Offline lease expiry, device binding, first-time offline block, tenant-scoped roles.
- `tests/network-and-payments.test.ts` (2/2): Connectivity status priority, offline Cash vs blocked unverified Razorpay.
- `tests/sqlite-and-outbox.test.ts` (3/3): Idempotent migrations (`001`, `002`), product/barcode/draft cart persistence, atomic sale+outbox + crash recovery, backoff/jitter.
- `tests/gst-and-pos.test.ts` (4/4): Tax-inclusive & tax-exclusive GST parity with `SalesService`, interstate IGST, pro-rated invoice discount, invalid tax rejection, Zustand cart operations.
- `tests/environment-and-checkout.test.ts` (7/7): Environment validation & SQLite DB namespacing, `DEMO` network isolation, online `/sales/complete` checkout, timeout reconciliation preserving `idempotencyKey`, SQLite rollback on failure, unauthorized real offline block, paginated catalogue failure preservation, inventory reconciliation, `409`/`CONFLICT` sync handling.
- `tests/performance-benchmark.test.ts` (1/1): Synthetic dataset benchmarks across 100, 500, 1,000, 5,000, and 10,000 products.
