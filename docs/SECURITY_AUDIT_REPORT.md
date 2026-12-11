# SECURITY AUDIT REPORT — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Auditor:** HyperCode Security & Engineering Team  
**Scope:** Mobile application source (`app/`, `src/`, `modules/`), local storage (`SecureStore`, `expo-sqlite`), API client, payment safety, Android manifest & backup config, and `npm audit --omit=dev`.  
**Note:** No intrusive testing was performed against production services.

---

## 1. Security Controls Verified

| Control Area | Implementation | Status | Notes |
| :--- | :--- | :--- | :--- |
| **Secret & Token Storage** | `src/security/secure-storage.ts` (`expo-secure-store`) | **PASS** | Access/refresh tokens, device ID, pending Razorpay attempt metadata, and printer config stored in Android Keystore / EncryptedSharedPreferences. Plaintext passwords are never stored. |
| **No Embedded Production Secrets** | `.env.example`, `eas.json`, `src/constants/config.ts` | **PASS** | `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, and Razorpay secret keys (`key_secret`, webhook secret) are absent from mobile source and bundle. |
| **Environment Isolation** | `src/constants/config.ts`, `src/database/client.ts` | **PASS** | `DEMO`, `STAGING`, `PRODUCTION` use separate SQLite database files; `DEMO` blocks all network API calls; `PRODUCTION` is locked (`EXPO_PUBLIC_PRODUCTION_ENABLED=false`). |
| **Offline Authorization Policy** | `evaluateOfflineAuthorization()` (`src/features/auth/auth.service.ts`) | **PASS** | Blocks first-time offline login, enforces device ID match, checks `user.isActive`, and enforces 24h (`EXPO_PUBLIC_OFFLINE_AUTH_MAX_HOURS`) expiry. |
| **Tenant & Store Isolation** | `src/services/api/client.ts`, `src/repositories/*` | **PASS** | Every API request sends `Authorization`, `X-Company-Id`, `X-Store-Id`. All SQLite queries are parameterized and scoped by `company_id` and `store_id`. |
| **SQL Injection Protection** | `src/repositories/*` | **PASS** | All SQLite queries use bound `?` parameters; zero string interpolation of user input in SQL. |
| **Role-Based Permissions** | `getPermissions(role)` + backend guards | **PASS** | `CASHIER` is restricted from product writes, stock adjustments, expenses, staff management, tax edits, and refunds. |
| **Payment Safety** | `src/features/payments/payment-safety.ts`, `razorpay.service.ts` | **PASS** | Unverified digital/card payments are blocked offline; `PROVIDER_VERIFIED` requires authoritative backend verification; duplicate callbacks are suppressed. |
| **Redacted Diagnostics & Receipts** | `src/features/diagnostics/diagnostics.service.ts`, `app/diagnostics.tsx` | **PASS** | Automated test (`tests/day6-modules.test.ts`) verifies `accessToken` and `refreshToken` are never present in exported diagnostic JSON or receipt exports. |
| **Android Backup & Permissions** | `app.json` (`allowBackup: false`, `blockedPermissions`), `AndroidManifest.xml` | **PASS** | `allowBackup: false` + `fullBackupContent` / `dataExtractionRules` for SecureStore; `RECORD_AUDIO` removed via `tools:node="remove"`. |

---

## 2. Dependency Security Findings (`npm audit --omit=dev`)

- **Summary (Baseline & Post `npm audit fix`):** `40 vulnerabilities` (`0 critical`, `6 high`, `34 moderate`) in production dependency graph (`42` total including devDependencies).
- **Non-Breaking `npm audit fix` Attempted:** Executed `npm audit fix` without `--force`; Expo SDK 54 pins `expo-router ~6.0.24`, `expo ~54.0.36`, and `react-native 0.81.5`, so semver-locked transitive dependencies did not change without major SDK upgrades.

### High-Severity Findings Breakdown

| Package | Installed / Range | Advisory / Issue | Severity | Dependency Path | Exposure & Exploitability | Compatible Fix / Remediation |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `decode-uri-component` | `<=0.5.0` | `GHSA-vcc3-ghjq-m6fr` / `GHSA-qr28-fpjm-wq7f` (ReDoS/quadratic DoS on malformed `%` input) | **High** | `expo-router` -> `query-string` -> `decode-uri-component` | **Runtime (Low Practical Risk):** Only reachable via malformed `hypercode-pos://` deep links; no arbitrary remote HTML/JS injection. | Fixed in `expo-router@58.0.35` (requires Expo SDK 55+/58 upgrade; incompatible with SDK 54). |
| `query-string` | `5.0.0 - 9.4.1` | Inherits `decode-uri-component` advisories | **High** | `expo-router` -> `query-string` | **Runtime (Transitive):** Same as `decode-uri-component`. | Track Expo SDK 54/55 patch releases. |
| `expo-router` | `~6.0.24` | Flagged transitively via `query-string` | **High** | Direct dependency | **Runtime (Transitive):** Deep-link URL parsing only. | Requires major Expo SDK upgrade (`expo-router@58.0.35`). |
| `postcss` | `<=8.5.22` | `GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849` | **High** | `expo` -> `@expo/metro-config` -> `postcss` | **Build-Time Only (Not Exploitably Exposed in APK):** Metro bundler CSS transform on build machine; not shipped in Hermes `.hbc`. | Proposes `expo@52.0.49` downgrade via `--force` (rejected). Upgrade with next Expo SDK release. |
| `image-size` | `0.6.3 - 2.0.2` | `GHSA-9r7x` / infinite loop DoS in JXL/HEIF/ICNS parsers | **High** | `@expo/cli` / asset tooling | **Build-Time Only:** Processes local `assets/` PNG/JPEG on build machine; not in APK runtime. | Upgrade Expo CLI in next SDK cycle. |
| `tar` | `<=8.0.1` | `GHSA-25mm-r35j-6hgm` et al. (22 extraction/symlink advisories) | **High** | `@expo/cli` / EAS tooling | **Build-Time Only:** Used by CLI archive tooling on developer/CI machine; not in APK runtime. | Upgrade Expo CLI in next SDK cycle. |

### Moderate-Severity Findings (34 Prod / 36 Total)
- Transitive build/codegen/test packages: `glob` (`<=14.0.5`), `minimatch` (`7.0.0 - 11.0.7`), `rimraf`, `@react-native/codegen`, `@react-native/community-cli-plugin`, `@react-native/dev-middleware`, `babel-preset-expo`, `chromium-edge-launcher`, and dev-only Jest packages. None execute in the Android APK runtime.

### Expo SDK Upgrade Proposal
- **Recommendation:** Do **not** force-upgrade to `expo@58` / `react-native@0.88` mid-RC. Schedule a dedicated post-RC migration to Expo SDK 55/56+ with full regression and native module compatibility testing (`HyperCodeThermalPrinter`, `expo-sqlite`, `expo-camera`).

---

## 3. Open Security Blockers

1. **P0 — Server-Side Device Revocation (`docs/BACKEND_P0_RESOLUTION_PLAN.md` #4):** Backend lacks `/devices/register` and `/devices/:id/revoke`.
2. **P1 — Native SQLite Encryption at Rest:** Standard `expo-sqlite` relies on OS sandbox + Android File-Based Encryption (FBE), not SQLCipher.
3. **P1 — Live Staging Auth & Cross-Tenant Penetration Test:** Blocked pending staging URL and test credentials.
