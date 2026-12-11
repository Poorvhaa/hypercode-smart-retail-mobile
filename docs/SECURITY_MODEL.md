# Security Model — HyperCode Smart Retail POS Mobile

## 1. Credential & Token Storage

- Access tokens, refresh tokens, device IDs, and active tenant selections are stored in **Expo SecureStore** (`Keychain` on iOS / `EncryptedSharedPreferences` / Keystore on Android), never in plain `AsyncStorage` or SQLite.
- Plaintext passwords are **never** stored on the device.
- `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, and Razorpay secrets are **never** embedded in the mobile bundle.

## 2. Offline Authorization Policy

Evaluated by `evaluateOfflineAuthorization(session, currentDeviceId, nowMs, maxOfflineHours)`:
- **No First-Time Offline Login:** Requires `session.accessToken` and `session.lastOnlineVerifiedAt` from a prior online `/auth/login` verification.
- **Device Binding:** `session.deviceId` must match the current device's SecureStore `deviceId`.
- **Explicit Expiry:** Offline access is capped at `EXPO_PUBLIC_OFFLINE_AUTH_MAX_HOURS` (default `24` hours) from `lastOnlineVerifiedAt`. Expired leases require online re-authentication.
- **Active User Check:** `session.user.isActive` must be `true`.

## 3. Multi-Tenant & Role Isolation

- Every API request attaches `X-Company-Id` and `X-Store-Id` matching the user's selected membership.
- Every local SQLite cache, cart, sale, and outbox query is parameterized and scoped by `company_id` and `store_id`.
- UI navigation and actions are gated by `getPermissions(role)` (`OWNER`, `MANAGER`, `CASHIER`).

## 4. SQLite Encryption & Device Hardening Notes

- Standard `expo-sqlite` provides OS-level app sandbox isolation and WAL durability.
- For production retail deployments with sensitive pricing/sales data on shared counter tablets, enable Android full-disk/file-based encryption (standard on Android 10+) and consider SQLCipher integration if regulatory compliance requires database-level encryption at rest.
- Never store payment card numbers, CVVs, or PAN data in SQLite.
