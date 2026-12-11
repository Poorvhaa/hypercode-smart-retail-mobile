# Architecture — HyperCode Smart Retail POS Mobile

## 1. High-Level Design

`hypercode-smart-retail-mobile` is a native Expo / React Native (TypeScript strict) mobile POS client that shares the central NestJS + PostgreSQL/Supabase backend of `hypercode-smart-retail-os` (`fix/unified-production-bugs` @ `c4e70e3`), while adding a local-first SQLite persistence and durable outbox layer for business continuity during internet outages, backend downtime, or desktop POS failures.

## 2. Module Map

- **`app/` (Expo Router):** 19 routes organized into root Stack screens (Splash, Login, Company Select, Store Select, Add Product, Barcode Scanner, Sales History, Invoice Details, Returns, Suppliers, Reports, Tax & Compliance, Sync Center, Offline Recovery) and 5 bottom-tab screens (Dashboard, POS Billing, Product Catalogue, Inventory, Settings).
- **`src/services/api/`:** `RetailApiClient` with configurable base URL, `Authorization: Bearer`, `X-Company-Id`, `X-Store-Id`, `Idempotency-Key`, `AbortController` timeouts/cancellation, and single-flight refresh token rotation.
- **`src/security/`:** `expo-secure-store` token vault, device ID binding, and `evaluateOfflineAuthorization()` (enforcing 24h offline lease expiry and blocking unverified first-time logins).
- **`src/database/`:** Versioned SQLite migrations (`001_initial_mobile_schema`) with WAL mode, foreign keys, tenant/store composite keys, and rollback support.
- **`src/repositories/`:** Parameterized SQL repositories for product/barcode/stock cache, draft cart recovery, atomic local sales + outbox insertion, and outbox state management.
- **`src/sync/`:** `OfflineSyncEngine` (crash recovery, exponential backoff with jitter, error classification, Razorpay verification guard) and `network-monitor.ts` (NetInfo + `/health` probe).
- **`src/features/payments/`:** `evaluatePaymentMethodEligibility()` keeping payment verification status (`RECORDED` / `PROVIDER_VERIFIED` / `FAILED`) strictly separate from outbox sync status.
- **`src/i18n/`:** Localization dictionary for English (`en`), Hindi (`hi`), and Gujarati (`gu`).
