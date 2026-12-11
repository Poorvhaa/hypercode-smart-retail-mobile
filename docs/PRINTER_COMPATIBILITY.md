# Printer Compatibility — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09

---

## 1. Supported Protocols & Paper Sizes
- **Protocol:** ESC/POS text-mode formatting (`src/features/printing/escpos-formatter.ts`)
- **Paper Widths:**
  - **58 mm:** 32 columns per line
  - **80 mm:** 48 columns per line
- **Connection Types:** Bluetooth Classic (SPP) and BLE (via native transport bridge in standalone/dev builds), plus Simulated ESC/POS Preview mode in Expo Go.

## 2. Android Permissions
- Android 12+ (API 31+): `BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN` requested at runtime via `requestAndroidBluetoothPermissions()`.
- Android 11 and below: `BLUETOOTH`, `BLUETOOTH_ADMIN` declared in `app.json`.

## 3. Multilingual & Currency Formatting Notes
- Standard 8-bit ESC/POS thermal printers often lack UTF-8 support for `₹`, Gujarati, and Hindi glyphs.
- `sanitizeForEscPos()` converts `₹` to `Rs.` and replaces unsupported non-ASCII characters with `?` in text mode.
- Full Gujarati/Hindi thermal printing requires raster-image ESC/POS (`GS v 0`) rendering and physical hardware verification.
