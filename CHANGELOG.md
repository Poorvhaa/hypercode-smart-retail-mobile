# Changelog — HyperCode Smart Retail POS Mobile

## [1.0.1-rc.3] — 2026-12-11 (Cross-Platform Android, iOS & iPadOS Update)

### Added
- **iOS & iPadOS Configuration (`app.json`, `eas.json`):** Configured `ios.buildNumber: "2"`, `ios.supportsTablet: true`, `ios.requireFullScreen: false`, 4-way iPad orientations, `deploymentTarget: "15.1"`, opaque 1024×1024 `assets/icon-ios.png`, `usesNonExemptEncryption: false` (`ITSAppUsesNonExemptEncryption: false`), `NSCameraUsageDescription`, `NSBluetoothAlwaysUsageDescription`, `ios.privacyManifests`, and `ios-simulator` EAS profile.
- **Platform Capabilities & iOS AirPrint (`src/platform/capabilities.ts`, `src/features/receipts/receipt.service.ts`, `app/printer-settings.tsx`, `app/sales/[id].tsx`):** Added cross-platform capability detection, `AIRPRINT` printer connection mode (`Print.printAsync`), and explicit iOS rejection of incompatible Bluetooth Classic SPP printers without silent simulation.
- **Responsive iPhone & iPad Layouts (`src/utils/responsive.ts`, `app/(tabs)/_layout.tsx`, `app/(tabs)/pos.tsx`):** Added safe-area bottom inset handling for the iPhone home indicator, `KeyboardAvoidingView` on POS billing, and multi-column tablet product grid.
- **iOS Security & Lifecycle Hardening (`src/security/secure-storage.ts`, `src/features/payments/razorpay.service.ts`, `app/barcode-scanner.tsx`):** Configured `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` for iOS Keychain, added `validateRazorpayCallbackUrl()` and merchant context validation, and released the camera on `AppState` background.
- **Cross-Platform Automated Tests (`tests/cross-platform-ios.test.ts`):** Added 6 new tests (total: `12/12` suites, `50/50` tests passing).

## [1.0.1-rc.2] — 2026-12-09 (Native Hardware, Razorpay & Optimization Update)

### Added
- **Native Android Bluetooth SPP Thermal Printer (`modules/hypercode-thermal-printer`):** Local Expo Kotlin module supporting paired printer discovery, Bluetooth Classic SPP RFCOMM sockets, configurable connection timeout, chunked ESC/POS binary byte transmission (`ESC @` + `GS V 66 0`), disconnect error recovery, and honest native availability detection (`isNativeThermalTransportAvailable()`).
- **Razorpay Hosted Checkout & Crash Recovery (`src/features/payments/razorpay.service.ts`, `app/(tabs)/pos.tsx`):** `expo-web-browser` hosted checkout flow (`CARD_CHECKOUT`), `SecureStore` pending-attempt persistence across app restarts, backend signature verification/reconciliation, duplicate callback suppression, and offline/DEMO guards.
- **Backend P0 Resolution Plan (`docs/BACKEND_P0_RESOLUTION_PLAN.md`):** Implementation-ready specification, API contracts, PostgreSQL migration `025`, and acceptance criteria for all 5 P0 blockers.
- **Automated Regression Suite (`tests/native-hardware-and-payments.test.ts`):** Added tests for native transport detection, Android 12+ Bluetooth permissions, ESC/POS binary encoding & disconnect/reprint safety, Razorpay cancellation/uncertainty/duplicate callbacks, and migration update safety.

### Changed
- **Android Permissions (`app.json`, `AndroidManifest.xml`):** Removed `RECORD_AUDIO`, set `recordAudioAndroid: false` on `expo-camera`, and added `blockedPermissions: ["android.permission.RECORD_AUDIO"]` (`tools:node="remove"`).
- **APK Size Optimization (`app.json` -> `expo-build-properties`):** Enabled R8 minification (`enableMinifyInReleaseBuilds`), resource shrinking (`enableShrinkResourcesInReleaseBuilds`), compressed native `.so` packaging (`useLegacyPackaging: true`), and ARM-only release ABIs (`armeabi-v7a`, `arm64-v8a`).
- **Versioning (`app.json`):** Incremented `version` to `1.0.1` and `versionCode` to `2` while preserving `in.hypercode.smartretail.pos`.

## [1.0.0-rc.1] — 2026-12-09 (Release Candidate 1 — Pre-Pilot)

### Added (Day 6 & Day 7)
- **Product Management & Smart Add (`app/products/add.tsx`, `app/(tabs)/products.tsx`, `src/features/products/products.service.ts`):** Online `POST /products`, `PATCH /products/:id`, `DELETE /products/:id` (archive), duplicate SKU/barcode detection, unit & GST slab selectors, and camera barcode scan integration.
- **Inventory Adjustments & Movements (`app/(tabs)/inventory.tsx`, `src/features/inventory/inventory.service.ts`):** Online-only `POST /inventory/adjustments` with `Idempotency-Key` and audit reason, plus `GET /inventory/movements/:storeId` history viewer.
- **Supplier Management (`app/suppliers.tsx`, `src/features/suppliers/suppliers.service.ts`):** Replaced mock shell with API-backed supplier directory, search, detail view, and creation.
- **Purchasing & Receiving (`app/purchases.tsx`):** Draft creation (`POST /inventory/receiving/draft`) and server-confirmed stock receiving (`POST /inventory/receiving/:id/confirm`).
- **Sales Returns & Refunds (`app/returns.tsx`, `src/features/returns/returns.service.ts`):** Replaced mock shell with sale lookup, eligible quantity validation, `POST /returns`, and manager-gated `POST /returns/:id/refund`.
- **Expense Management (`app/expenses.tsx`, `src/features/expenses/expenses.service.ts`):** Expense summary, list, creation, and deletion for `OWNER` / `MANAGER`.
- **Reports (`app/reports.tsx`, `src/features/reports/reports.service.ts`):** Replaced mock shell with `/reports/daily-summary`, `/inventory-summary`, `/low-stock`, `/supplier-receiving`, and separated local pending vs confirmed offline sales.
- **GST & Tax Compliance (`app/tax-compliance.tsx`, `src/features/tax/tax-compliance.service.ts`):** Replaced mock shell with live GST profile, liability/ITC summary, HSN/SAC rules, and ITR history.
- **Staff & Role Permissions (`app/staff.tsx`, `src/features/staff/staff.service.ts`):** Staff directory, creation, and activation/deactivation for `OWNER` / `MANAGER`.
- **Admin Diagnostics (`app/diagnostics.tsx`, `src/features/diagnostics/diagnostics.service.ts`):** Redacted diagnostic snapshot & share export (zero tokens/secrets).
- **Multilingual (`src/i18n/index.ts`):** Extended English, Hindi, and Gujarati translations across all new modules.
- **Regression Suite (`tests/day6-modules.test.ts`):** Added 6 new automated tests (total: 10 suites, 39 tests passing).

### Changed
- Fixed Gujarati cart confirmation label typo in `src/i18n/index.ts`.
- Updated `tests/environment-and-checkout.test.ts` reconciliation timestamp fixture to be time-independent.
- Preserved `versionCode: 1` and package `in.hypercode.smartretail.pos`.
