# iOS Offline Storage & Keychain Security Report

**Date:** 2026-12-11  
**Status:** **IMPLEMENTED — PHYSICAL iOS DEVICE VERIFICATION PENDING**

---

## 1. SQLite Storage (`expo-sqlite`)

- **Directory & Isolation:** `expo-sqlite (~16.0.10)` stores databases inside the iOS app sandbox (`Documents/SQLite/`). Environment isolation (`hypercode_pos_demo.db`, `hypercode_pos_staging.db`, `hypercode_pos_production.db`) is enforced in `src/constants/config.ts` and `src/database/client.ts`.
- **Durability Settings:** `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;` and atomic `withTransactionAsync` writes for sales + outbox + inventory deductions.
- **Migrations (`001`, `002`, `003`):** Idempotent schema migrations preserve local financial records across app updates.
- **Production Locks:** `EXPO_PUBLIC_PRODUCTION_ENABLED=false` and `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=false` remain enforced.

---

## 2. iOS Keychain (`expo-secure-store`)

- **Accessibility Level:** Updated `src/security/secure-storage.ts` to use `SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, preventing Keychain items from syncing to other devices via iCloud Keychain while remaining accessible after first unlock.
- **Logout Safety:** `clearSecureSession()` deletes only `SESSION`, `ACTIVE_COMPANY`, and `ACTIVE_STORE` keys; unsynchronized SQLite sales and outbox records are never deleted on logout.
- **Reinstall Consideration:** iOS Keychain items may persist across app uninstall/reinstall; offline access still requires a valid 24-hour `lastOnlineVerifiedAt` lease and matching `deviceId`, and `evaluateOfflineAuthorization()` blocks expired or mismatched sessions.
