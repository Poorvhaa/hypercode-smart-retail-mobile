# iOS Permission Audit — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Configuration Source:** `app.json` (`expo.ios.infoPlist` and `expo.plugins`)

---

## 1. Declared iOS Permissions

| Info.plist Key | Configured Purpose Description | Trigger / Feature | Required? |
| :--- | :--- | :--- | :--- |
| `NSCameraUsageDescription` | `"HyperCode Smart Retail OS uses the camera to scan product barcodes and capture product images for inventory management."` | `app/barcode-scanner.tsx` (`expo-camera`) | **Yes** |
| `NSBluetoothAlwaysUsageDescription` | `"HyperCode Smart Retail OS uses Bluetooth to connect to supported thermal receipt printers and retail accessories."` | Future BLE / retail accessory support & printer settings | **Yes** |

---

## 2. Explicitly Excluded Permissions (Least-Privilege Policy)

| Permission | Status | Reason |
| :--- | :--- | :--- |
| `NSMicrophoneUsageDescription` | **Not Requested** | Voice product draft is not active on iOS; microphone is disabled (`recordAudioAndroid: false`). |
| `NSLocationWhenInUseUsageDescription` / `NSLocationAlwaysUsageDescription` | **Not Requested** | No GPS or location-based features exist in the POS. |
| `NSContactsUsageDescription` | **Not Requested** | No device contacts access required. |
| `NSUserTrackingUsageDescription` | **Not Requested** | Zero advertising/cross-app tracking (`NSPrivacyTracking: false`). |
| `NSPhotoLibraryUsageDescription` / `NSPhotoLibraryAddUsageDescription` | **Not Requested** | `expo-sharing` and `expo-print` use `UIActivityViewController` and `UIPrintInteractionController` without requiring Photo Library access. |
