# FINAL ANDROID BUILD AND VERIFICATION REPORT — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Application Name:** HyperCode Smart Retail OS  
**Release Candidate:** `1.0.0-rc.1` (`app.json` version `1.0.0`, `versionCode: 1`)  
**Android Package Identifier:** `in.hypercode.smartretail.pos`  
**Expo SDK:** `54.0.0` (`expo ~54.0.36`, `react-native 0.81.5`)  
**EAS Project:** `@purvapansara/hypercode-smart-retail-mobile` (`e32a54fc-8b2d-4c67-8aab-9176bc03135b`)  

---

## 1. Executive Build Status

| Field | Verified Value |
| :--- | :--- |
| **Build Status** | **FINISHED (SUCCESS)** |
| **Build ID** | `58a0c9ec-a8b7-4d0c-aa59-4b4b82dbbfcb` |
| **Build Profile** | `preview` (`distribution: "internal"`, `android.buildType: "apk"`) |
| **Environment Mode** | **DEMO** (`EXPO_PUBLIC_APP_ENV=DEMO`, `EXPO_PUBLIC_PRODUCTION_ENABLED=false`, `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=false`) |
| **Application Version** | `1.0.0` (`versionCode: 1`, RC `1.0.0-rc.1`) |
| **APK Download URL** | https://expo.dev/artifacts/eas/0QO0gIdWsfp48wKr1m8WuZXhV5G-E00SVZqYg8N-lBA.apk |
| **EAS Build Page** | https://expo.dev/accounts/purvapansara/projects/hypercode-smart-retail-mobile/builds/58a0c9ec-a8b7-4d0c-aa59-4b4b82dbbfcb |
| **Actual APK Size** | `115,026,571` bytes (**109.7 MB**) — verified via HTTP `200` `Content-Length` |
| **Artifact Expiration** | `2026-12-23T05:52:59.857Z` |
| **Physical Device Testing** | **PENDING — NOT YET PERFORMED** (APK built and verified downloadable; on-device QA required) |

---

## 2. Expo & EAS Configuration Verification

### 2.1 Authentication & Project Linking
- **Authenticated Account:** `purvapansara` (`purva@hypercodeit.com`) via `npx eas-cli whoami`.
- **Available Accounts:** `purvapansara` (Owner), `purvap` (Owner).
- **EAS Project Linked:** `npx eas-cli init --account purvapansara --non-interactive` created/linked `@purvapansara/hypercode-smart-retail-mobile` (`e32a54fc-8b2d-4c67-8aab-9176bc03135b`) and recorded `extra.eas.projectId` and `owner: "purvapansara"` in `app.json`. No duplicate projects were created.

### 2.2 Build Profile & APK vs AAB Confirmation (`eas.json`)
- **`preview` profile:** Configured with `"distribution": "internal"` and `"android": { "buildType": "apk" }`. Confirmed to produce a standalone installable `.apk` (`0QO0gIdWsfp48wKr1m8WuZXhV5G-E00SVZqYg8N-lBA.apk`), **not** an `.aab`.
- **`production` profile:** Configured with `"android": { "buildType": "app-bundle" }`, `"EXPO_PUBLIC_PRODUCTION_ENABLED": "false"`, and `"EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES": "false"`. Not invoked.

### 2.3 Isolated DEMO Mode Verification
- `eas.json` (`preview.env`) sets:
  - `EXPO_PUBLIC_APP_ENV=DEMO`
  - `EXPO_PUBLIC_PRODUCTION_ENABLED=false`
  - `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=false`
- `src/constants/config.ts`: `validateEnvironmentConfig('DEMO')` maps to `apiUrl: 'demo://isolated-local-sandbox'` and `dbName: 'hypercode_pos_demo.db'`. `PRODUCTION` is explicitly blocked when `EXPO_PUBLIC_PRODUCTION_ENABLED !== 'true'`.
- `src/services/api/client.ts`: `RetailApiClient.executeRequest()` throws `ApiClientError` (`code: 'DEMO_NETWORK_BLOCKED'`) whenever `getEnvironment() === 'DEMO'` or `isDemoSession()` is true, preventing any outbound production or staging API requests.

### 2.4 Branding, Assets, Permissions & Package Identifier (`app.json`)
- **Package Identifier:** `in.hypercode.smartretail.pos` (`allowBackup: false`, `newArchEnabled: true`).
- **Assets Verified:**
  - `assets/company-logo.png`: `1024x1024` (`444,892` bytes) — used for `icon`, `splash.image`, and `android.adaptiveIcon.foregroundImage`.
  - `assets/company-logo.jpeg`: `1170x1161` (`61,176` bytes).
  - Splash & adaptive icon background color: `#0F4C81`.
- **Android Permissions (`app.json`):**
  - `android.permission.CAMERA`
  - `android.permission.INTERNET`
  - `android.permission.ACCESS_NETWORK_STATE`
  - `android.permission.BLUETOOTH`
  - `android.permission.BLUETOOTH_ADMIN`
  - `android.permission.BLUETOOTH_CONNECT`
  - `android.permission.BLUETOOTH_SCAN`
  - `android.permission.RECORD_AUDIO` *(added automatically by Expo config/plugin sync during `eas init`)*

---

## 3. Quality Gate Results (Re-Verified)

| Check | Command | Result |
| :--- | :--- | :--- |
| **TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit code `0`) |
| **ESLint** | `npm run lint` (`expo lint`) | **PASS** (exit code `0`) |
| **Automated Tests** | `npm test -- --ci --verbose` | **PASS** (`10/10` suites, `39/39` tests passed in `32.12 s`) |
| **Expo Doctor** | `npx expo-doctor` | **PASS** (`18/18` checks passed) |

---

## 4. Dependency Security Audit

### 4.1 Audit Summary
- **Production dependencies (`npm audit --omit=dev`):** `0 critical`, `6 high`, `34 moderate` (`40` total).
- **All dependencies (`npm audit`):** `0 critical`, `6 high`, `36 moderate` (`42` total).
- **Constraint Applied:** `npm audit fix --force` was **not** executed, as it would introduce breaking major-version changes to `expo`, `expo-router`, and `react-native` outside Expo SDK 54.

### 4.2 High-Severity Findings & Exposure Analysis

| Package | Severity | Dependency Chain | Exposure Type | Compatible Fix / Status |
| :--- | :--- | :--- | :--- | :--- |
| `decode-uri-component` (`<=0.5.0`) | **High** | `expo-router` -> `query-string` -> `decode-uri-component` | **Runtime (Low Practical Risk)** — DoS on malformed percent-encoded URLs; app only parses internal `hypercode-pos://` deep links and typed routes. | No non-breaking fix (`npm audit fix --force` proposes `expo-router@58.0.35`, incompatible with SDK 54). |
| `query-string` (`5.0.0 - 9.4.1`) | **High** | `expo-router` -> `query-string` | **Runtime (Transitive)** — inherits `decode-uri-component` advisory. | Track Expo SDK 54 patch releases for `expo-router`. |
| `expo-router` (`~6.0.24`) | **High** | Direct dependency | **Runtime / Dev** — flagged transitively via `query-string` (and `@testing-library/react-native` in full audit). | Pinned to Expo SDK 54 (`~6.0.24`). |
| `postcss` (`<=8.5.22`) | **High** | `expo` -> `@expo/metro-config` -> `postcss` | **Build-Time Only** — not shipped in the Android Hermes `.apk` bundle. | No non-breaking fix (`--force` downgrades `expo@52.0.49`). |
| `image-size` (`0.6.3 - 2.0.2`) | **High** | Expo CLI / asset tooling | **Build-Time Only** — asset dimension inspection during build/export, not in runtime APK. | `fixAvailable: true` (verify compatibility with Expo CLI before updating). |
| `tar` (`<=8.0.1`) | **High** | Expo CLI / EAS tooling | **Build-Time Only** — CLI archive handling on developer/CI machine, not in runtime APK. | `fixAvailable: true` (build-machine tooling only). |

### 4.3 Moderate-Severity Findings (34 Prod / 36 Total)
- Primarily transitive build/test tooling packages: `glob` (`<=14.0.5`), `minimatch` (`7.0.0 - 11.0.7`), `rimraf`, `@react-native/codegen`, `@react-native/community-cli-plugin`, `@react-native/dev-middleware`, `babel-preset-expo`, `chromium-edge-launcher`, and dev-only Jest packages (`jest`, `jest-expo`, `babel-jest`, `jest-config`, `jest-runtime`, `test-exclude`, `@testing-library/react-native`).
- **Remaining Risk:** None of the build-time/dev-only advisories execute inside the Android APK runtime. Runtime exposure is limited to `decode-uri-component` via `expo-router` deep-link parsing.

---

## 5. Native Dependencies & Hardware/Payment Status

### 5.1 Verified Native Expo Modules (Compiled into APK)
- **SQLite (`expo-sqlite ~16.0.10`):** Real native implementation in `src/database/client.ts` (`openDatabaseAsync`, WAL mode, `PRAGMA foreign_keys = ON`, environment-scoped DB files).
- **SecureStore (`expo-secure-store ~15.0.8`):** Real native implementation in `src/security/secure-storage.ts` and `src/features/printing/thermal-printer.service.ts` (Android Keystore / EncryptedSharedPreferences).
- **Camera (`expo-camera ~17.0.10`):** Real native implementation in `app/barcode-scanner.tsx` (`CameraView`, `useCameraPermissions`, torch toggle, scan debounce).
- **Print & Sharing (`expo-print ~15.0.8`, `expo-sharing ~14.0.8`):** Real native implementation in `src/features/receipts/receipt.service.ts` (`printToFileAsync`, `shareAsync`).

### 5.2 Service Abstractions Without Native SDKs (Current Status)
- **Bluetooth Thermal Printing (`src/features/printing/thermal-printer.service.ts`):**
  - **Current Status:** **Service Abstraction + ESC/POS Formatter Only.**
  - Implements Android 12+ runtime permission requests (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`), printer config persistence in `SecureStore`, 58mm/80mm ESC/POS formatting (`escpos-formatter.ts`), and `ThermalPrinterTransport` interface.
  - Defaults to `defaultSimulatedTransport` (`isNativeAvailable: () => false`). No native Bluetooth Classic SPP or BLE printer library (e.g., `react-native-bluetooth-escpos-printer` or `react-native-ble-plx`) is installed.
- **Razorpay Payments (`src/features/payments/razorpay.service.ts`):**
  - **Current Status:** **Backend-Orchestrated API Service Abstraction Only.**
  - Implements `fetchPosPaymentMethods`, `createDraftAndInitiateRazorpayAttempt`, `verifyRazorpayCardCheckout`, `pollOrReconcileRazorpayAttempt`, and `cancelRazorpayAttempt` against backend endpoints (`/payments/pos-methods`, `/sales/draft`, `/payments/attempts/*`).
  - No native `react-native-razorpay` SDK is installed. Offline/unverified Razorpay sales are blocked by `src/features/payments/payment-safety.ts`, and all network calls are blocked in `DEMO` mode.
- **Bluetooth HID Barcode Scanner (`src/features/scanner/hid-scanner.ts`):**
  - **Current Status:** Keyboard-wedge text-input capture with debounce; works with standard Android HID Bluetooth/USB scanners without a custom native SDK.

---

## 6. Physical Android Device Testing Instructions

> **Status:** **NOT YET EXECUTED.** Perform all 10 checks below on a physical Android device after sideloading the `preview` APK.

### Installation
1. Download the APK on the Android test device (or via PC + `adb install`):  
   `https://expo.dev/artifacts/eas/0QO0gIdWsfp48wKr1m8WuZXhV5G-E00SVZqYg8N-lBA.apk`
2. Enable **Install unknown apps** if installing directly from the browser/Files app.

### Required Device Verification Checklist
1. **Independent Application Launch (No Expo Go):** Confirm **HyperCode Smart Retail OS** (`in.hypercode.smartretail.pos`) launches directly from the Android launcher with the `#0F4C81` splash screen and company logo, with Expo Go uninstalled or closed.
2. **Offline Cash Checkout:** Enable Airplane Mode on the device, sign into DEMO mode, add items to cart, and complete a Cash checkout. Verify provisional `MOB-...` receipt creation.
3. **Native SQLite Persistence:** Complete at least 2 DEMO sales and 1 product/cart update, then inspect the Sales / Diagnostics screens to confirm records are read from `hypercode_pos_demo.db`.
4. **Force-Stop Recovery:** Open Android **Settings -> Apps -> HyperCode Smart Retail OS -> Force Stop**, then relaunch the app. Verify DEMO session, cached products, and completed local sales remain intact.
5. **Device Restart Recovery:** Reboot the Android device completely, relaunch the app, and verify all cached catalogue items and local transactions persist without data loss.
6. **Product and Inventory Cache:** Search products by name/SKU in DEMO mode while offline and verify stock counts update locally after a DEMO sale.
7. **Pending Transaction Persistence:** Verify local outbox/pending transaction records remain visible in Diagnostics/Reports across app restarts and never attempt outbound network calls in DEMO mode.
8. **PDF Generation and Sharing:** Open a completed receipt and tap **Share / Export PDF** (`expo-print` + `expo-sharing`). Verify Android's native share sheet opens with a valid PDF receipt.
9. **Barcode Scanning:** Open the Barcode Scanner screen, grant Camera permission, scan a test EAN-13/Code-128 barcode, and verify the matching product is added to the POS cart.
10. **Bluetooth Printer Testing (Where Available):** Open Printer Settings, grant `BLUETOOTH_CONNECT` / `BLUETOOTH_SCAN` permissions, and test receipt/test-page preview. Confirm ESC/POS preview renders cleanly and note that physical paper printing requires a native SPP/BLE transport module (see Section 8).

---

## 7. Remaining P0 Backend Blockers (Actionable Checklist for POS Backend Developer)

Per `docs/BACKEND_CHANGE_REQUESTS.md` (no changes made to `hypercode-smart-retail-os`):

- [ ] **P0-1: Persistent Server-Side Idempotency Across Write Endpoints**
  - Enforce `Idempotency-Key` header on `POST /api/v1/sales/complete` and `POST /api/v1/offline/sync`.
  - Add `client_transaction_id UUID` + unique partial index `idx_sales_company_client_tx ON sales (company_id, client_transaction_id) WHERE client_transaction_id IS NOT NULL`.
  - Return original `200 OK` payload with `X-Idempotent-Replay: true` on duplicate submissions.
- [ ] **P0-2: Operation Lookup by Client Transaction ID (Timeout Reconciliation)**
  - Implement `GET /api/v1/sales/by-client-tx/:clientTransactionId` protected by `TenantGuard` + `StoreMembershipGuard`.
  - Return `SaleDetailView` (`200 OK`) if committed, or `404` if not found.
- [ ] **P0-3: Atomic Offline Replay & Structured Stock Conflict Policy**
  - Standardize conflict responses on `/offline/sync`: return `{ synced: false, outcome: 'CONFLICT', conflictType: 'INSUFFICIENT_STOCK' | 'PRICE_MISMATCH', serverSnapshot: {...} }` (`200` or `409`).
  - Restrict conflict overrides/resolutions to `OWNER` / `MANAGER`.
- [ ] **P0-4: Offline Device Authorization & Lease Revocation**
  - Create `mobile_devices` table (`id, company_id, store_id, user_id, device_id, revoked_at, last_seen_at`).
  - Implement `POST /api/v1/devices/register` and `POST /api/v1/devices/:id/revoke`, and return `offlineLeaseExpiresAt` in `/auth/login` and `/auth/refresh`.
  - Return `403 DEVICE_REVOKED` on `/auth/refresh` and `/offline/sync` for revoked devices.
- [ ] **P0-5: Offline Invoice Numbering Policy**
  - Add `provisional_reference TEXT` column to `sales`.
  - Accept `provisionalReference` (`MOB-...`) on `/offline/sync` and return authoritative `serverSaleNumber` (`INV-...`) in `OfflineSyncResult`.

---

## 8. Remaining Hardware Blockers

1. **Native Bluetooth Thermal Printer Driver:** Install and wire a native Bluetooth Classic SPP / BLE ESC/POS module implementing `ThermalPrinterTransport` in `src/features/printing/thermal-printer.service.ts` (requires EAS/custom dev client rebuild).
2. **Physical Peripheral Validation:** Test with physical 58mm/80mm Bluetooth thermal printers and physical Bluetooth HID barcode scanners on Android hardware.
3. **Razorpay Native / WebView Checkout:** Decide between integrating `react-native-razorpay` native SDK or `expo-web-browser` / WebView checkout flow for `CARD_CHECKOUT`, and validate against Razorpay sandbox.

---

## 9. Production Release Restrictions

- **DEMO Mode Only:** This `preview` APK is strictly locked to isolated `DEMO` mode (`EXPO_PUBLIC_APP_ENV=DEMO`, `EXPO_PUBLIC_PRODUCTION_ENABLED=false`, `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=false`).
- **No Production API or DB Access:** `RetailApiClient` blocks all network requests in `DEMO` mode.
- **Not Play Store Ready:** Do **not** publish to Google Play Store until all P0 backend blockers (Section 7), physical device QA (Section 6), native Bluetooth/Razorpay integrations (Section 8), and staging/production security tests are completed.

---

## 10. Exact Next Actions Required

1. **QA / Pilot Team:** Sideload the `preview` APK (`https://expo.dev/artifacts/eas/0QO0gIdWsfp48wKr1m8WuZXhV5G-E00SVZqYg8N-lBA.apk`) onto a physical Android device and execute all 10 checks in Section 6.
2. **Backend Developer:** Implement and deploy the 5 P0 items in Section 7 on the NestJS POS backend (`hypercode-smart-retail-os`) and provide a Staging API URL.
3. **Mobile Developer:** Integrate a native Bluetooth SPP/BLE `ThermalPrinterTransport` and finalize Razorpay checkout UI, then build a `staging` APK (`npx eas-cli build --platform android --profile staging`) for end-to-end staging verification.
