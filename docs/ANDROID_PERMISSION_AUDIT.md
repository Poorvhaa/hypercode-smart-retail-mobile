# Android Permission Audit — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Package:** `in.hypercode.smartretail.pos`  
**Verified Artifact:** `android/app/src/main/AndroidManifest.xml` (generated via `npx expo prebuild --platform android --clean`)

---

## 1. Permission Changes Applied

- **Removed & Blocked `android.permission.RECORD_AUDIO`:**
  - Removed from `app.json` `android.permissions`.
  - Added `"recordAudioAndroid": false` to `expo-camera` plugin in `app.json`.
  - Added `"blockedPermissions": ["android.permission.RECORD_AUDIO"]` to `app.json`.
  - **Verified in `AndroidManifest.xml` line 10:** `<uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove"/>` — guarantees Gradle manifest merger strips `RECORD_AUDIO` from all transitive libraries.

---

## 2. Remaining Permissions Justification

| Permission | Required By | Justification | Runtime Prompt? |
| :--- | :--- | :--- | :--- |
| `CAMERA` | `expo-camera` (`app/barcode-scanner.tsx`) | Barcode scanning (EAN-13, Code-128, QR) at POS counter. | Yes (`useCameraPermissions`) |
| `INTERNET` | `RetailApiClient`, `expo-web-browser` | Staging/Production API sync and Razorpay hosted checkout. | No (normal) |
| `ACCESS_NETWORK_STATE` | `@react-native-community/netinfo` | Offline/online detection and `StatusBanner` state machine. | No (normal) |
| `BLUETOOTH` | `HyperCodeThermalPrinter` | Bluetooth Classic SPP printing on Android <= 11 (API <= 30). | No (normal) |
| `BLUETOOTH_ADMIN` | `HyperCodeThermalPrinter` | Cancelling discovery before RFCOMM socket connect on Android <= 11. | No (normal) |
| `BLUETOOTH_CONNECT` | `HyperCodeThermalPrinter` | Connecting to paired thermal printers on Android 12+ (API >= 31). | Yes (`PermissionsAndroid`) |
| `BLUETOOTH_SCAN` | `HyperCodeThermalPrinter` | Discovering nearby Bluetooth printers on Android 12+ (API >= 31). | Yes (`PermissionsAndroid`) |
| `VIBRATE` | `expo-haptics` | Tactile feedback on barcode scan & POS actions. | No (normal) |
| `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` | React Native / Expo base template | Legacy compatibility on older Android versions; PDF sharing uses `FileProvider` cache dir. | Scoped on API 29+ |
| `SYSTEM_ALERT_WINDOW` | React Native base template | Used only in debug/dev-client builds; inert in release APKs. | No |
