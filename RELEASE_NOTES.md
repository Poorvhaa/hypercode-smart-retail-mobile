# Release Notes — HyperCode Smart Retail POS Mobile `v1.0.1` (`versionCode: 2`)

**Company:** HyperCode IT (`www.hypercodeit.com`) — *WE SOLVE. WE BUILD. YOU GROW.*  
**Package ID:** `in.hypercode.smartretail.pos` (`version: 1.0.1`, `versionCode: 2`)  
**Designation:** **Staging Release Candidate (DEMO Locked)** — NOT authorized for production transactions until Backend P0s, Staging E2E, and Physical Device/Hardware QA pass.

---

## What's New in `1.0.1`
- **Cross-Platform Android, iOS & iPadOS Support:** Unified single codebase with iOS 15.1+ configuration, opaque 1024×1024 iOS icon, Apple Privacy Manifest, encryption compliance (`ITSAppUsesNonExemptEncryption: false`), AirPrint / System Print + PDF sharing, iPhone home-indicator safe areas, and adaptive iPad split-pane POS grid.
- **Native Android Bluetooth SPP Thermal Printing:** Local Kotlin Expo module (`HyperCodeThermalPrinter`) with paired printer discovery, 58mm/80mm ESC/POS binary printing, disconnect recovery, and reprint safety.
- **Razorpay Hosted Checkout & Recovery:** `expo-web-browser` hosted checkout flow with `SecureStore` crash/restart recovery, callback URL/order/tenant validation, backend signature verification, duplicate callback suppression, and offline/DEMO guardrails.
- **Least-Privilege Permissions:** Removed unused `RECORD_AUDIO` permission from `app.json` and `AndroidManifest.xml`; configured iOS Camera and Bluetooth usage descriptions only.
- **APK Optimization:** Enabled R8/resource shrinking, native `.so` compression, and ARM-only (`armeabi-v7a`, `arm64-v8a`) release ABIs.

## Known Limitations & Release Locks
- **Production Mode Locked:** `EXPO_PUBLIC_PRODUCTION_ENABLED=false` and `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=false`.
- **Backend P0s & Staging Blocked:** Staging API URL/credentials and Backend P0-1..P0-5 (`docs/BACKEND_P0_RESOLUTION_PLAN.md`) are required before staging E2E sync.
- **Physical Device & Printer QA Pending:** Native SQLite 15-step durability, 58mm/80mm Bluetooth printer hardware verification, and `1.0.0` -> `1.0.1` in-place APK upgrade testing must be executed on physical Android hardware.

## Installation & Update Instructions
- Always install `1.0.1` (`versionCode: 2`) **over** `1.0.0` (`versionCode: 1`) without uninstalling or clearing storage.
