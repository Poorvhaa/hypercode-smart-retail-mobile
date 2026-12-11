# Android Regression Report — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Android Package:** `in.hypercode.smartretail.pos`  
**Version:** `1.0.1` (`versionCode: 2`)  
**Latest Verified Android Build:** `ecc8835f-067e-4b97-a5f6-b3ec031872d5` (`28,894,407` bytes / `27.56 MiB`)

---

## Preserved Android Configuration

- **Kotlin Bluetooth SPP Module (`modules/hypercode-thermal-printer`):** Untouched (`HyperCodeThermalPrinterModule.kt`, `build.gradle`, `expo-module.config.json` preserved).
- **APK Size Optimizations (`app.json`):** `enableProguardInReleaseBuilds: true`, `enableShrinkResourcesInReleaseBuilds: true`, `useLegacyPackaging: true`, `buildArchs: ["armeabi-v7a", "arm64-v8a"]` preserved.
- **Permissions:** `RECORD_AUDIO` remains blocked; `CAMERA`, `BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN` preserved.
- **JS & Automated Regression:** `npm run typecheck`, `npm run lint`, `npm test`, `npx expo-doctor`, and `npx expo export --platform android --clear` all pass after cross-platform updates.
- **Physical Android Regression QA:** Pending on physical Android phone/tablet.
