# GOOGLE PLAY STORE READINESS — HyperCode Smart Retail POS Mobile

**Status:** **PREPARATION ONLY — NOT SUBMITTED / NOT APPROVED BY GOOGLE**

---

## 1. Store Listing & Build Metadata
- **Application ID:** `in.hypercode.smartretail.pos`
- **App Title:** `HyperCode Smart Retail OS`
- **Short Description:** Mobile POS, GST billing, inventory & offline business continuity for retail stores.
- **Build Format:** Android App Bundle (`.aab`) via `eas build --platform android --profile production` (requires release keystore and `EXPO_PUBLIC_PRODUCTION_ENABLED=true` only after approval).
- **Version:** `1.0.0` (`versionCode: 1`)

## 2. Permissions & Data Safety Disclosures (Based on Actual App Behavior)
- **Camera (`CAMERA`):** Used strictly for in-app barcode scanning (`expo-camera`). No background recording.
- **Bluetooth (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`, etc.):** Used for thermal receipt printers and HID barcode scanners.
- **Network (`INTERNET`, `ACCESS_NETWORK_STATE`):** Used for syncing products, inventory, sales, and payments with the store's HyperCode backend.
- **Data Safety:** Email/auth tokens are encrypted in Android Keystore (`expo-secure-store`); no third-party ad SDKs; account deletion/deactivation handled by Store Owner / HyperCode Support.
- **Payments:** Physical retail POS payments (Cash / Razorpay merchant checkout); no digital in-app content purchases.

## 3. Remaining Assets Needed Before Submission
- Phone & 7"/10" tablet screenshots (Login, Dashboard, POS Billing, Receipt, Sync Center)
- 1024x500 Feature Graphic
- Hosted Privacy Policy URL on `www.hypercodeit.com`
