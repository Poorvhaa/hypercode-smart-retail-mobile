# VERSION 1.0.1 BUILD REPORT — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Project Directory:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-mobile`  
**EAS Project:** `@purvapansara/hypercode-smart-retail-mobile` (`e32a54fc-8b2d-4c67-8aab-9176bc03135b`)  
**Android Package:** `in.hypercode.smartretail.pos`  
**Application Version:** `1.0.1` (`versionCode: 2`)  
**Release Readiness:** **NOT PRODUCTION-READY** (DEMO preview APK built; physical device/printer QA, Backend P0 deployment, and Staging E2E verification remain pending)

---

## 1. Updated Preview APK Build Result

| Field | Value |
| :--- | :--- |
| **Build ID** | `ecc8835f-067e-4b97-a5f6-b3ec031872d5` |
| **Build Status** | `FINISHED` |
| **Build Profile** | `preview` (`distribution: internal`, `buildType: apk`) |
| **Platform** | `ANDROID` |
| **SDK / RN** | Expo SDK `54.0.0` (`expo ~54.0.36`), React Native `0.81.5` |
| **App Version / Code** | `1.0.1` / `versionCode: 2` |
| **Package Identifier** | `in.hypercode.smartretail.pos` |
| **Signing Keystore** | Existing remote Android credentials (`2QMBWLa4do`, default) preserved |
| **Environment Isolation** | `EXPO_PUBLIC_APP_ENV=DEMO`, `EXPO_PUBLIC_PRODUCTION_ENABLED=false`, `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=false` |
| **APK Download URL** | https://expo.dev/artifacts/eas/cG1HCOeLes5X3Luo_fXSwTkdHu8W8cXraj1LP20CCwU.apk |
| **Exact APK Size (Bytes)** | `28,894,407` bytes |
| **APK Size (MiB)** | `27.56 MiB` |
| **Build Duration** | `636.7s` (~`10m 37s`; Gradle `BUILD SUCCESSFUL in 9m 33s`) |

---

## 2. APK Size Comparison (1.0.0 vs 1.0.1)

| Metric | Previous (`1.0.0`, `versionCode: 1`) | Updated (`1.0.1`, `versionCode: 2`) | Change |
| :--- | :--- | :--- | :--- |
| **Build ID** | `58a0c9ec-a8b7-4d0c-aa59-4b4b82dbbfcb` | `ecc8835f-067e-4b97-a5f6-b3ec031872d5` | — |
| **Exact Size (Bytes)** | `115,026,571` bytes | `28,894,407` bytes | **`-86,132,164` bytes** |
| **Size (MiB)** | `109.70 MiB` | `27.56 MiB` | **`-82.14 MiB`** |
| **Percentage Reduction** | — | — | **`74.88%` reduction** |

### Optimization Configuration Verified (`app.json` -> `expo-build-properties`)
- `buildArchs: ["armeabi-v7a", "arm64-v8a"]`: Confirmed in Gradle CMake tasks (emulator-only `x86` / `x86_64` `.so` libraries excluded).
- `useLegacyPackaging: true`: Native `.so` libraries compressed inside the APK archive.
- `enableProguardInReleaseBuilds: true` & `enableShrinkResourcesInReleaseBuilds: true`: `:app:minifyReleaseWithR8` executed and passed cleanly without breaking native module compilation.

---

## 3. Native Build & Bluetooth Module Compilation

### Diagnostic & Fix Applied
An earlier `1.0.1` build attempt (`9f398844-8c68-49e1-8539-da71cd399631`) failed in `:hypercode-thermal-printer:compileReleaseKotlin` due to two Kotlin syntax/API incompatibilities:
1. `in` is a reserved Kotlin keyword in `package in.hypercode.smartretail.pos.printer` — escaped with backticks as ``package `in`.hypercode.smartretail.pos.printer`` in `modules/hypercode-thermal-printer/android/src/main/java/in/hypercode/smartretail/pos/printer/HyperCodeThermalPrinterModule.kt`.
2. `expo.modules.kotlin.exception.CodedException` in Expo SDK 54 defines `CodedException(message: String?, cause: Throwable? = null)` and `CodedException(code: String, message: String?, cause: Throwable?)` — updated 6 two-argument `CodedException(code, message)` calls to `CodedException(code, message, null)`.

### Verification Results
- **Expo Autolinking (`npx expo-modules-autolinking resolve --platform android`):** Resolved `hypercode-thermal-printer` (`in.hypercode.smartretail.pos.printer.HyperCodeThermalPrinterModule`).
- **Gradle Kotlin Compilation:** `:hypercode-thermal-printer:compileReleaseKotlin` and `:app:compileReleaseKotlin` succeeded (`BUILD SUCCESSFUL in 9m 33s`).
- **Module Capabilities Verified in Source:** `isNativeAvailable`, `getPairedPrinters` (bonded Bluetooth devices), `testConnection` (RFCOMM SPP UUID `00001101-0000-1000-8000-00805F9B34FB` with timeout), and `printBytes` (Base64 decode + 512-byte chunked ESC/POS stream transmission).
- **Hardware Status:** **NOT PHYSICALLY VERIFIED** — physical 58mm/80mm Bluetooth thermal printer testing has not been executed yet.

---

## 4. Automated Regression Testing Results

| Check | Command | Result |
| :--- | :--- | :--- |
| **TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| **Lint** | `npm run lint` (`expo lint`) | **PASS** (0 errors) |
| **Jest Suite** | `npm test -- --ci --verbose` | **PASS** (`11/11` suites, `44/44` tests passed) |
| **Expo Doctor** | `npx expo-doctor` | **PASS** (`18/18` checks passed) |
| **Android Hermes Bundle** | `npx expo export --platform android --clear` | **PASS** (`1,151` modules, `44` assets, `3.53 MB` `.hbc`) |

---

## 5. Android Permission Verification (`app.json`)

- **Granted / Declared Permissions:**
  - `android.permission.CAMERA` (barcode scanning)
  - `android.permission.INTERNET`
  - `android.permission.ACCESS_NETWORK_STATE`
  - `android.permission.BLUETOOTH`
  - `android.permission.BLUETOOTH_ADMIN`
  - `android.permission.BLUETOOTH_CONNECT`
  - `android.permission.BLUETOOTH_SCAN`
- **Removed / Blocked Permissions:**
  - `android.permission.RECORD_AUDIO` explicitly blocked via `android.blockedPermissions` and `expo-camera` `recordAudioAndroid: false`.

---

## 6. Security Review (`npm audit --omit=dev`)

- **Audit Result:** `40 vulnerabilities` (**`0` critical**, **`6` high**, **`34` moderate**).
- **Status:** Unchanged from baseline; all 6 high-severity findings (`decode-uri-component`, `query-string`, `expo-router`, `postcss`, `image-size`, `tar`) are transitive dependencies pinned by Expo SDK 54 (`expo ~54.0.36`, `expo-router ~6.0.24`).
- **Policy Compliance:** `npm audit fix --force` was **not** executed to avoid breaking Expo SDK 54 / React Native 0.81.5 compatibility.
- **Runtime Isolation:** `DEMO` mode blocks all network API calls; `EXPO_PUBLIC_PRODUCTION_ENABLED=false` and `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=false` remain enforced in `eas.json` and `src/constants/config.ts`.

---

## 7. Physical Upgrade Test Preparation & Status (1.0.0 -> 1.0.1)

- **Upgrade Compatibility:** Verified — same Android package (`in.hypercode.smartretail.pos`), higher `versionCode` (`1` -> `2`), and same EAS remote keystore (`2QMBWLa4do`).
- **Install Command (Without Uninstalling 1.0.0):**
  ```powershell
  adb install -r hypercode-pos-1.0.1.apk
  ```
- **Physical Test Execution Status:** **NOT EXECUTED** (requires physical Android device + Bluetooth thermal printer).
- **Prepared Physical Test Checklist:**
  1. Existing DEMO transactions remain visible in Sales History after in-place `1.0.0` -> `1.0.1` upgrade.
  2. Pending offline outbox items remain queued without duplication.
  3. Cached product catalogue and barcodes remain intact.
  4. SQLite migrations run idempotently without schema errors or data loss.
  5. Language preference (`en` / `hi` / `gu`) persists across upgrade.
  6. Offline cold-start (airplane mode) loads POS and cached catalogue cleanly.
  7. Device restart recovery preserves SQLite data and SecureStore preferences.
  8. Native Bluetooth SPP discovery, test connection, and 58mm/80mm ESC/POS receipt printing succeed.
  9. PDF receipt generation (`expo-print`) and sharing (`expo-sharing`) work with R8/resource shrinking enabled.
  10. Camera barcode scanning (`expo-camera`) works without requesting `RECORD_AUDIO`.

---

## 8. Backend P0 Status & Remaining Production Blockers

- **Backend P0 Status (`docs/BACKEND_P0_RESOLUTION_PLAN.md`):** **NOT DEPLOYED** (`P0-1`..`P0-5` and PostgreSQL migration `025` are specified for `hypercode-smart-retail-os` but have not been applied or deployed to staging; web POS repo remains unmodified).
- **Remaining Production Blockers:**
  1. Physical Android device upgrade (`1.0.0` -> `1.0.1`) and hardware QA (Bluetooth thermal printer, camera scanner, PDF sharing, SQLite durability).
  2. Deployment of Backend `P0-1`..`P0-5` + migration `025` to a non-production staging environment.
  3. Staging environment configuration (`EXPO_PUBLIC_STAGING_API_URL`, staging test credentials, Razorpay test-mode merchant config) and 19-step Web/Mobile E2E sync verification.
  4. Resolution of Expo SDK 54 transitive `npm audit` advisories in a scheduled post-RC SDK upgrade.

---

## 9. Exact Next Actions

1. Download the `1.0.1` preview APK from https://expo.dev/artifacts/eas/cG1HCOeLes5X3Luo_fXSwTkdHu8W8cXraj1LP20CCwU.apk and install over `1.0.0` using `adb install -r`.
2. Execute the 10-point physical upgrade, SQLite durability, Bluetooth thermal printer, PDF sharing, and barcode scanner QA checklist.
3. Deploy Backend `P0-1`..`P0-5` and migration `025` to staging and provide `EXPO_PUBLIC_STAGING_API_URL` + staging credentials for `staging` APK E2E verification.
