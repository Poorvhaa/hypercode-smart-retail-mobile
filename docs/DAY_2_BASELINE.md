# Day 2 Baseline — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Reference Web POS Repository:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-os` (`fix/unified-production-bugs` @ `c4e70e3`)  
**Mobile Repository:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-mobile`

---

## 1. Baseline Quality Checks (Pre-Day 2 Changes)

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| TypeScript | `npm run typecheck` | **PASSED** | `tsc --noEmit` — 0 errors |
| ESLint | `npm run lint` | **PASSED** | `expo lint` — 0 errors |
| Automated Tests | `npm test -- --ci --verbose` | **PASSED** | 4/4 suites, 13/13 tests passed |
| Expo Doctor | `npx expo-doctor` | **PASSED** | 18/18 checks passed |

---

## 2. Existing Implementation Audit

### Completed in Day 1
- Expo SDK 54 (`~54.0.36`), React Native `0.81.5`, Expo Router `~6.0.24`, TypeScript strict mode.
- Typed `RetailApiClient` with `Authorization`, `X-Company-Id`, `X-Store-Id`, `Idempotency-Key`, timeouts, cancellation, and single-flight refresh token rotation.
- `expo-secure-store` token vault, device ID binding, and 24h offline authorization policy (`evaluateOfflineAuthorization`).
- SQLite migration runner (`001_initial_mobile_schema`) with WAL mode, foreign keys, and tenant/store composite keys.
- Atomic local sale + outbox persistence (`createAtomicLocalSaleAndOutbox`), draft cart persistence, and `OfflineSyncEngine` with crash recovery (`SYNCING` -> `PENDING`) and exponential backoff + jitter.
- Payment safety guardrails (`evaluatePaymentMethodEligibility`).
- 19 Expo Router screens implemented.

### Gaps, Risks & Issues Identified for Day 2
1. **Environment Separation Missing:** `APP_CONFIG` uses a single `apiUrl` and a single SQLite file (`hypercode_retail_pos.db`). There is no explicit `DEMO` / `STAGING` / `PRODUCTION` separation, no environment-namespaced SQLite DB files, and no guard preventing demo sessions from hitting real APIs or syncing demo transactions.
2. **Product & Variant Contract Mismatch:** Backend `ProductDetailView` returns `variants: ProductVariantView[]` (with `variantId`, `retailPrice`, `barcodes[]`, `inventory[]`) and `CompleteSaleDto` requires `variantId` in `lines` and `payments: PaymentInputDto[]`. Day 1 mobile `Product` type and `products_cache` lacked `variantId`, `imageUrl`, `pricingStatus`, and `store_inventory` separation (last confirmed server stock vs pending local deductions vs estimated available stock).
3. **Tax & Pricing Calculation Mismatch:** Backend `SalesService` (`sales.service.ts`) treats retail `unitPrice` as **tax-inclusive** (`tax = round2((netInclusive * gstRate) / (100 + gstRate))`, `totalAmount = round2(subtotal - totalDiscount)`). Day 1 mobile `pos.tsx` and `sales.repository.ts` added `taxTotal` on top of `subtotal`, causing a mismatch with the backend.
4. **No Online Checkout or Catalogue Sync Integration:** `pos.tsx` only saved locally without calling `POST /api/v1/sales/complete` when online. `products.tsx` and `inventory.tsx` only read `DEMO_PRODUCTS` seeded on dashboard mount without fetching `/api/v1/products` or `/api/v1/inventory/balances/:storeId`.
5. **Authentication & Tenant Switching Gaps:**
   - `login.tsx` creates `RetailApiClient` inline and doesn't map backend `AuthSessionResponse` (`firstName`/`lastName`, `companyId`, `storeId`, `role`) cleanly or fetch `/company/profile` and `/company/stores`.
   - `store-select.tsx` does not auto-select a single authorized store or warn/guard when switching away from a store with unsynchronized outbox transactions.
   - `settings.tsx` logout does not call `/auth/logout`, does not persist language selection across restarts, and `clearSecureSession` wipes tenant selection without warning about pending outbox records.
6. **POS & UI/UX Gaps:**
   - `pos.tsx` uses `ScrollView` with `.slice(0, 6)` instead of `FlatList` with pagination/category filters, lacks item removal, clear-cart confirmation, item/invoice discount controls, persistent bottom cart summary, and double-tap protection.
   - `barcode-scanner.tsx` lacks debouncing, flashlight toggle, and online fallback lookup when product is not in SQLite.
   - `sales/index.tsx` and `sales/[id].tsx` only show local sales without server-confirmed sales merge/deduplication, date filtering, provisional local receipt badge, or CGST/SGST breakdown.
   - `sync-center.tsx` lacks detailed transaction/conflict modal inspection, retry eligibility display, and batch/reconciliation controls.
   - `src/i18n/index.ts` only translates ~22 keys; most screens use hardcoded English strings.
7. **Placeholder Screens:** `app/returns.tsx`, `app/suppliers.tsx`, `app/reports.tsx`, and `app/tax-compliance.tsx` remain labeled `MOCK DATA` shells (Phase 2).
8. **Performance & Test Coverage:** No benchmark suite for 100–10,000 products; only 13 unit tests exist (no GST parity fixtures, no online checkout tests, no multi-environment isolation tests, no store-switch guard tests).
