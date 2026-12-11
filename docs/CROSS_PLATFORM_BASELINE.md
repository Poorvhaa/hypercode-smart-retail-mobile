# Cross-Platform Baseline Audit — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Project Directory:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-mobile`  
**EAS Project:** `@purvapansara/hypercode-smart-retail-mobile` (`e32a54fc-8b2d-4c67-8aab-9176bc03135b`)  
**Package / Bundle Identifier:** `in.hypercode.smartretail.pos`  
**Version:** `1.0.1` (`versionCode: 2`, `ios.buildNumber: "2"`)

---

## 1. Verified Android Baseline (Pre-iOS Transformation)

| Metric / Check | Baseline Value |
| :--- | :--- |
| **Latest Android Build ID** | `ecc8835f-067e-4b97-a5f6-b3ec031872d5` (`FINISHED`) |
| **Android APK Size** | `28,894,407` bytes (`27.56 MiB`, `74.88%` reduction) |
| **TypeScript (`npm run typecheck`)** | `0` errors |
| **ESLint (`npm run lint`)** | `0` errors |
| **Jest (`npm test -- --ci --verbose`)** | `11/11` suites, `44/44` tests passed |
| **Expo Doctor (`npx expo-doctor`)** | `18/18` checks passed |
| **Android Hermes Export** | Passed (`1,151` modules, `44` assets, `3.53 MB` `.hbc`) |
| **iOS Hermes Export (Baseline)** | Passed (`1,155` modules, `43` assets, `3.53 MB` `.hbc`) |
| **Dependency Audit (`npm audit --omit=dev`)** | `0` critical, `6` high, `34` moderate |

---

## 2. Shared vs. Platform-Specific Inventory

### Shared Cross-Platform Modules (`app/` & `src/`)
- **Expo Router 6** navigation (`app/_layout.tsx`, `app/(tabs)/_layout.tsx`, all 20+ screens).
- **SQLite Offline Database** (`expo-sqlite ~16.0.10`, WAL mode, environment-isolated DB files, migrations `001`–`003`).
- **Secure Storage** (`expo-secure-store ~15.0.8` -> Android Keystore / iOS Keychain).
- **Networking & Sync Engine** (`@react-native-community/netinfo 11.4.1`, `RetailApiClient`, durable outbox).
- **Camera Barcode Scanning** (`expo-camera ~17.0.10` + `HidBarcodeScannerBuffer`).
- **Receipts & Sharing** (`expo-print ~15.0.8`, `expo-sharing ~14.0.8`).
- **Razorpay Hosted Checkout** (`expo-web-browser ~15.0.11` + `expo-linking ~8.0.12`).
- **State & i18n** (`zustand ^5.0.3`, English / Hindi / Gujarati localization).

### Android-Only Modules & APIs Identified
1. **`modules/hypercode-thermal-printer` (`HyperCodeThermalPrinterModule.kt`)**:
   - Uses Android `BluetoothManager` / `BluetoothAdapter` and RFCOMM SPP (`00001101-0000-1000-8000-00805F9B34FB`).
   - `expo-module.config.json` specifies `"platforms": ["android"]`.
   - `requireOptionalNativeModule('HyperCodeThermalPrinter')` safely returns `null` on iOS.
2. **`PermissionsAndroid`** in `src/features/printing/thermal-printer.service.ts`:
   - Guarded by `Platform.OS !== 'android'` check so iOS never calls `PermissionsAndroid.request`.

---

## 3. Previous iOS Build Failure Root Cause

The prior EAS iOS build failed during credential setup in non-interactive mode:
- **Apple Signing / Credential Issue (External):** No Apple Distribution Certificate or Ad Hoc Provisioning Profile existed in EAS for `in.hypercode.smartretail.pos`, and non-interactive mode cannot prompt for Apple Developer login / 2FA.
- **iOS Configuration Gaps (Resolved in Codebase):**
  - Missing `ios.config.usesNonExemptEncryption` (`ITSAppUsesNonExemptEncryption`).
  - Missing `NSCameraUsageDescription`, `NSBluetoothAlwaysUsageDescription`, `ios.buildNumber`, `ios.privacyManifests`, opaque 1024x1024 `ios.icon`, and `expo-build-properties.ios.deploymentTarget`.
  - Missing iOS AirPrint transport & iOS-specific printer compatibility guards.
