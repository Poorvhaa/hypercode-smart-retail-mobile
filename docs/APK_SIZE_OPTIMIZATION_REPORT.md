# APK Size Optimization Report — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Previous Verified APK Size (Build `58a0c9ec-a8b7-4d0c-aa59-4b4b82dbbfcb`):** `115,026,571` bytes (**109.7 MiB**)  
**Updated Build Status:** **PENDING EAS BUILD** (Android native configuration updated and verified via `expo prebuild --clean`)

---

## 1. Root-Cause Analysis of 109.7 MiB Baseline APK

Inspection of the generated `android/gradle.properties` and `android/app/build.gradle` before optimization revealed four contributors:
1. **All 4 CPU Architectures Included:** `reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64` — packaged emulator-only `x86` and `x86_64` `.so` libraries (Hermes, React Native, Reanimated, SQLite, Camera) into every release APK.
2. **Uncompressed Native Libraries:** `expo.useLegacyPackaging=false` stored `.so` files uncompressed inside the APK zip.
3. **R8 / ProGuard Minification Disabled:** `android.enableMinifyInReleaseBuilds` was not enabled.
4. **Android Resource Shrinking Disabled:** `android.enableShrinkResourcesInReleaseBuilds=false` retained unused Android resources.

---

## 2. Safe Optimizations Applied (`app.json` -> `expo-build-properties`)

| Optimization | Setting | Safety Verification |
| :--- | :--- | :--- |
| **ARM-Only Release ABIs** | `buildArchs: ["armeabi-v7a", "arm64-v8a"]` | Covers 100% of physical Android phones/tablets; excludes emulator-only `x86`/`x86_64`. |
| **Compress Native `.so` Libs** | `useLegacyPackaging: true` | Verified in `android/gradle.properties`; preserves Hermes and `expo-sqlite`. |
| **R8 Code Shrinking** | `enableMinifyInReleaseBuilds: true` | Strips unused Java/Kotlin bytecode while preserving Expo/RN keep rules. |
| **Resource Shrinking** | `enableShrinkResourcesInReleaseBuilds: true` | Removes unused Android drawable/XML resources. |
| **Asset Audit** | `assets/company-logo.png` (`444,892` B), `assets/company-logo.jpeg` (`61,176` B) | Both are actively used (`app.json` icon/splash and `BrandMark.tsx`); neither removed. |
| **Hermes Bytecode** | `hermesEnabled=true` (`3.53 MB` `.hbc`) | Preserved for fast startup and low RAM usage. |
| **Play Store Distribution** | `eas.json` `production.android.buildType: "app-bundle"` | AAB splits per-ABI on Google Play Store. |

---

## 3. Before & After Measurements

- **Before (`versionCode: 1`, `58a0c9ec-a8b7-4d0c-aa59-4b4b82dbbfcb`):** `115,026,571` bytes (`109.7 MiB`).
- **After (`versionCode: 2`, `1.0.1`):** Exact APK byte size will be recorded once the updated EAS `preview` build completes (no unverified reduction is claimed prior to build output).
