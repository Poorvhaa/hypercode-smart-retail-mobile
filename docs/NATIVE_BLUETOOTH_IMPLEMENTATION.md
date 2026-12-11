# Native Bluetooth Thermal Printing Implementation — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Module:** `modules/hypercode-thermal-printer` (`HyperCodeThermalPrinter`)  
**Service:** `src/features/printing/thermal-printer.service.ts`  
**Formatter:** `src/features/printing/escpos-formatter.ts`  
**UI:** `app/printer-settings.tsx`, `app/sales/[id].tsx`  
**Status:** **IMPLEMENTED — PHYSICAL HARDWARE TESTING PENDING**

---

## 1. Architecture & Expo SDK 54 Compatibility

- **Why a Local Expo Native Module (`expo-modules-core`):** Legacy third-party packages (`react-native-bluetooth-escpos-printer`, etc.) are unmaintained and incompatible with React Native `0.81.5`, Android API 35, and New Architecture (`newArchEnabled: true`).
- **Implemented Native Module:** `modules/hypercode-thermal-printer/android/src/main/java/in/hypercode/smartretail/pos/printer/HyperCodeThermalPrinterModule.kt`
  - Uses Android `BluetoothManager` / `BluetoothAdapter` and standard RFCOMM Serial Port Profile (`SPP_UUID = 00001101-0000-1000-8000-00805F9B34FB`).
  - Auto-linked by `npx expo prebuild --platform android` (verified).
  - Safely returns `isNativeAvailable() === false` in Expo Go, Jest, and Web via `requireOptionalNativeModule('HyperCodeThermalPrinter')`.

---

## 2. Implemented Capabilities

| Capability | Implementation | Notes |
| :--- | :--- | :--- |
| **Android 12+ Permissions** | `requestAndroidBluetoothPermissions()` + Kotlin `BLUETOOTH_CONNECT` guard | Requests `BLUETOOTH_CONNECT` and `BLUETOOTH_SCAN` on API >= 31. |
| **Paired Printer Discovery** | `getPairedPrinters()` -> `discoverPairedBluetoothPrinters()` | Lists bonded Android Bluetooth devices with MAC address and type. |
| **Connection & Timeout** | `connectWithTimeout(adapter, device, timeoutMs)` | Configurable timeout (2s–30s, default 8s), cancels discovery before connect. |
| **ESC/POS Binary Encoding** | `buildEscPosBinaryPayload()` + `uint8ArrayToBase64()` | Sends `ESC @` (`0x1B 0x40`), sanitized ASCII lines (`₹` -> `Rs.`), `GS V 66 0` partial cut. |
| **Chunked Transmission** | `printBytes()` (512-byte chunks, 20ms pacing) | Prevents buffer overflow on 58mm/80mm thermal printers; closes socket in `finally`. |
| **58mm & 80mm Paper** | 32 columns (58mm), 48 columns (80mm) | Configurable in `app/printer-settings.tsx`, persisted in `SecureStore`. |
| **Disconnect Recovery** | `IOException` caught -> `PRINT_DISCONNECTED` | Returns `{ printed: false, error }` without crashing or mutating sales/stock. |
| **Reprint Safety** | `printThermalReceipt()` | Reads existing `LocalSaleRecord` only; never creates a sale or deducts inventory. |
| **Honest Simulated Guard** | `simulated: !transport.isNativeAvailable()` | UI explicitly alerts *"Simulated Preview Only — Physical printing did NOT occur"* when simulated. |
| **BLE Note** | Explicit guard in `createNativeBluetoothTransport()` | BLE GATT printing is not supported by the SPP driver and throws an explicit error rather than faking success. |

---

## 3. Physical Printer Test Instructions

1. Pair a 58mm or 80mm Bluetooth Classic (SPP) ESC/POS thermal printer (e.g., Rugtek, Epson TM-P20, Sunmi, TVSE) in **Android Settings -> Bluetooth**.
2. Install the updated standalone Android APK (`1.0.1`, `versionCode: 2`).
3. Open **Settings -> Printer Settings** in the app.
4. Confirm **Native SPP Driver: Available (Android Native)**.
5. Tap **Check / Request Bluetooth Permissions** and grant permissions.
6. Tap **Scan Paired Bluetooth Printers**, select the paired printer, choose **58 mm** or **80 mm**, and select **BT Classic**.
7. Tap **Test Bluetooth Connection** -> verify connection succeeds.
8. Tap **Test Print** -> verify physical paper prints the test slip cleanly.
9. Complete a DEMO offline sale, open the receipt, tap **Print Thermal Receipt**, and tap it a second time to verify reprinting works without duplicating sales or deducting stock.
10. Turn off the printer mid-print and tap **Print Thermal Receipt** -> verify error banner/alert appears and the sale record remains intact.
