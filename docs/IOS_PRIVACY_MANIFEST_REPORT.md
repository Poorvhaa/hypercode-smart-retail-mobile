# iOS Privacy Manifest & Export Compliance Report

**Date:** 2026-12-11  
**Configuration Source:** `app.json` (`expo.ios.privacyManifests`, `expo.ios.config.usesNonExemptEncryption`)

---

## 1. Apple Export Compliance (`ITSAppUsesNonExemptEncryption`)

- **Audit Scope:**
  - Network transport: Standard HTTPS/TLS via OS `URLSession` / `fetch`.
  - Token/secret vault: `expo-secure-store` using Apple Keychain Services (`Security.framework`).
  - Local database: `expo-sqlite` using standard unencrypted SQLite (no SQLCipher, no custom cryptographic ciphers).
  - Custom crypto: None (`expo-crypto` is not even imported in `src/` or `app/`).
- **Conclusion:** Application uses only standard OS encryption exempt from BIS export compliance reporting.
- **Configuration:** `ios.config.usesNonExemptEncryption: false` and `ios.infoPlist.ITSAppUsesNonExemptEncryption: false` configured consistently in `app.json`.

---

## 2. Apple Privacy Manifest (`PrivacyInfo.xcprivacy` via `ios.privacyManifests`)

- **`NSPrivacyTracking`:** `false`
- **`NSPrivacyTrackingDomains`:** `[]`
- **`NSPrivacyAccessedAPITypes` (Required Reason APIs):**
  1. `NSPrivacyAccessedAPICategoryUserDefaults` — Reason `CA92.1` (App-only user defaults used by React Native / Expo).
  2. `NSPrivacyAccessedAPICategoryFileTimestamp` — Reason `C617.1` (Inside app container, used by `expo-sqlite` / React Native).
  3. `NSPrivacyAccessedAPICategorySystemBootTime` — Reason `35F9.1` (Elapsed time / animations, used by React Native / Reanimated).
  4. `NSPrivacyAccessedAPICategoryDiskSpace` — Reason `E174.1` (Disk space checks before local writes, used by `expo-sqlite` / React Native).

---

## 3. Data Collection & Retention Summary (For App Store Connect Privacy Disclosures)

| Data Category | Stored Locally | Transmitted to Backend | Purpose |
| :--- | :--- | :--- | :--- |
| **Account Credentials / User ID / Email** | Session tokens in iOS Keychain (`SecureStore`); user metadata in SQLite | Yes (HTTPS to NestJS API / Supabase Auth) | Staff authentication & tenant/store authorization |
| **Sales, Receipts & Inventory Records** | Yes (environment-isolated SQLite) | Yes (when online / synced in STAGING or PRODUCTION) | Retail POS billing, GST invoicing, inventory sync |
| **Device Identifier (`dev-<uuid>`)** | Yes (iOS Keychain) | Yes (`X-Device-Id` / `/devices/register`) | Device-bound offline authorization lease |
| **Diagnostics Export** | Generated on demand (redacted) | Only if user manually shares | Support troubleshooting (tokens redacted) |
