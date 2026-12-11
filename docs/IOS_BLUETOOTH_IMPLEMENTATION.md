# iOS Bluetooth & Printing Implementation — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Status:** **IMPLEMENTED — PHYSICAL HARDWARE TESTING PENDING**

---

## 1. Why Android Bluetooth Classic (RFCOMM SPP) Cannot Be Reused on iOS

- Android (`modules/hypercode-thermal-printer/android/.../HyperCodeThermalPrinterModule.kt`) uses Bluetooth Classic RFCOMM Serial Port Profile (`00001101-0000-1000-8000-00805F9B34FB`).
- Apple iOS/iPadOS blocks uncertified Bluetooth Classic RFCOMM SPP connections. Supporting Classic Bluetooth printers on iOS requires **MFi (Made for iPhone/iPad)** hardware certification, `UISupportedExternalAccessoryProtocols` in `Info.plist`, and the printer manufacturer's proprietary iOS SDK.

---

## 2. Implemented iOS Printing Architecture

1. **AirPrint / System Print (`expo-print` -> `Print.printAsync`):**
   - Implemented `printReceiptViaSystemPrint()` and `printTestPageViaSystemPrint()` in `src/features/receipts/receipt.service.ts`.
   - Integrated into `app/printer-settings.tsx` (`AIRPRINT` connection mode) and `app/sales/[id].tsx` (**Print via AirPrint / System Print**).
2. **PDF Generation & iOS Share Sheet (`expo-print` + `expo-sharing`):**
   - Generates multi-page, UTF-8 (English, Hindi, Gujarati) PDF receipts and shares via `UIActivityViewController` (`UTI: com.adobe.pdf`).
3. **Platform Capability Guard (`src/platform/capabilities.ts`):**
   - `isNativeThermalTransportAvailable()` returns `false` on iOS; `discoverPairedBluetoothPrinters()` and `isPrinterCompatibleWithPlatform()` explicitly report `"This printer is not compatible with your device"` instead of silently simulating a print.
4. **BLE Thermal Printers (Pending Hardware Model Selection):**
   - Per strict engineering rules, proprietary BLE GATT Service/Characteristic UUIDs were **not** invented. When a specific BLE ESC/POS printer model (e.g., Epson TM-m30II, Star mC-Print3, Rugtek BLE) is selected for deployment, a dedicated Swift `CoreBluetooth` module or manufacturer SDK will be added and compiled via EAS iOS Cloud Build.
