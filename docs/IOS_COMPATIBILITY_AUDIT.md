# iOS Compatibility Audit — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Minimum Supported iOS Version:** `iOS 15.1` (verified from `node_modules/expo-modules-core/ExpoModulesCore.podspec`: `:ios => '15.1'`)

---

## 1. Dependency & Native Module Compatibility

| Dependency / Module | iOS Support | Notes |
| :--- | :--- | :--- |
| `expo (~54.0.36)` / `react-native (0.81.5)` | **Supported** | New Architecture (`newArchEnabled: true`) + Hermes enabled. |
| `expo-router (~6.0.24)` | **Supported** | Deep linking scheme `hypercode-pos://` configured. |
| `expo-sqlite (~16.0.10)` | **Supported** | Stores SQLite files in iOS app sandbox `Documents/SQLite/`. |
| `expo-secure-store (~15.0.8)` | **Supported** | Uses iOS Keychain Services (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`). |
| `expo-camera (~17.0.10)` | **Supported** | Requires `NSCameraUsageDescription`. Releases camera on blur & `AppState` background. |
| `expo-print (~15.0.8)` | **Supported** | Native `UIPrintInteractionController` (AirPrint) + PDF file generation. |
| `expo-sharing (~14.0.8)` | **Supported** | Native `UIActivityViewController` (`UTI: com.adobe.pdf`). |
| `expo-web-browser (~15.0.11)` | **Supported** | `ASWebAuthenticationSession` via `openAuthSessionAsync`. |
| `hypercode-thermal-printer` | **Android-Only** | Safely returns `null` via `requireOptionalNativeModule` on iOS; never crashes iOS startup. |

---

## 2. Resolved iOS Compatibility Gaps

1. **App Configuration (`app.json`):** Added `ios.buildNumber: "2"`, `ios.requireFullScreen: false`, `ios.icon: "./assets/icon-ios.png"` (1024x1024 `Format24bppRgb` opaque PNG), `ios.config.usesNonExemptEncryption: false`, `UISupportedInterfaceOrientations~ipad`, `infoPlist` usage descriptions, `privacyManifests`, and `expo-build-properties.ios.deploymentTarget: "15.1"`.
2. **Bluetooth Classic SPP vs iOS:** iOS does not allow uncertified Bluetooth Classic RFCOMM SPP. Added `src/platform/capabilities.ts` and `isPrinterCompatibleWithPlatform()` so iOS defaults to **AirPrint** (`Print.printAsync`) and **PDF Sharing**, and explicitly rejects incompatible Bluetooth Classic SPP printers rather than silently simulating prints.
3. **iOS Keychain Reinstall Persistence:** Configured `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` in `src/security/secure-storage.ts` so Keychain credentials do not migrate across devices via iCloud Keychain.
4. **Safe Area & Home Indicator:** Updated `app/(tabs)/_layout.tsx` to use `useSafeAreaInsets().bottom` and `app/(tabs)/pos.tsx` to use `KeyboardAvoidingView` (`behavior="padding"` on iOS) + multi-column tablet grid.

---

## 3. Remaining External Blockers

1. **Apple Developer Program & Interactive Signing:** `eas credentials --platform ios` and `eas device:create` must be run interactively by an authorized Apple Developer Team member.
2. **macOS / Xcode Native Build Verification:** Windows-based JS exports do not compile Swift/Obj-C/CocoaPods; native compilation requires EAS Cloud Build (`eas build --platform ios --profile preview`).
3. **Physical iPhone & iPad Testing:** Required after signed IPA generation.
