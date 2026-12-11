# RELEASE CANDIDATE REPORT & GATE MATRIX — `v1.0.0-rc.1`

**Date:** 2026-12-09  
**Package:** `in.hypercode.smartretail.pos` (`1.0.0`, `versionCode: 1`)

---

## Final Release Gate Matrix (Gates 1–10)

| Gate | Requirement Summary | Status | Evidence / Blocker |
| :--- | :--- | :--- | :--- |
| **GATE 1 — Application Quality** | TypeScript, ESLint, Jest, Expo Doctor, Android JS export | **PASS (Bundle) / BLOCKED (APK)** | `tsc` 0 errors; `eslint` 0 errors; Jest 10/10 suites (39/39 tests); `expo-doctor` 18/18; Android Hermes export `3.49 MB` passed. APK build blocked on `eas login` / Android SDK. |
| **GATE 2 — Native Durability** | Standalone APK launch, native SQLite, offline cold-start, reboot, upgrade | **BLOCKED** | Blocked on standalone APK generation and physical Android device testing. |
| **GATE 3 — Backend Compatibility** | Deployed Render/Vercel branch, API version, PG migrations 001–024, staging auth | **BLOCKED** | Staging API URL, credentials, and Render/Supabase dashboard access not available in this environment. |
| **GATE 4 — Financial Integrity** | Duplicate prevention, atomic sales, inventory consistency, invoice uniqueness, GST | **PARTIAL / BLOCKED** | Mobile GST & idempotency unit-tested; server-side `client_transaction_id` & `by-client-tx` P0s documented in `docs/BACKEND_CHANGE_REQUESTS.md`. |
| **GATE 5 — Fault Tolerance** | Internet/backend outage, crash, lost ack, offline sync, conflict reconciliation | **PASS (In-Memory) / BLOCKED (APK & Staging)** | 12/12 scenarios pass in Jest (`InMemorySqliteAdapter`); native APK & live staging E2E pending. |
| **GATE 6 — Payments** | Razorpay test workflow, authoritative confirmation, interruption recovery | **BLOCKED (STAGING & APK)** | API service unit-tested; live Razorpay test-mode verification pending. |
| **GATE 7 — Hardware** | Camera scanner, Bluetooth printer, external HID scanner | **PARTIAL / PENDING HARDWARE** | Camera & HID logic implemented/unit-tested; native Bluetooth transport requires custom dev client + physical printer/scanner testing. |
| **GATE 8 — Security** | No secrets, SecureStore, offline lease, tenant isolation, audit | **PASS (Code) / PENDING (Native SQLite & Staging)** | `docs/SECURITY_AUDIT_REPORT.md` complete; `npm audit --omit=dev` (0 critical); server-side device revocation P0 pending. |
| **GATE 9 — Operational Readiness** | User guide, Support guide, SOP, Known limitations, Pilot plan | **PASS** | `USER_GUIDE.md`, `ADMIN_SUPPORT_GUIDE.md`, `BUSINESS_CONTINUITY_SOP.md`, `CUSTOMER_PILOT_PLAN.md` complete. |
| **GATE 10 — Release Authorization** | Business owner, Backend owner, QA, Release manager sign-off | **BLOCKED** | Pending formal sign-off after Gates 1–7 are unblocked. |

> **Release Decision:** **DO NOT ENABLE PRODUCTION.** Proceed only to EAS Preview/Staging APK generation and controlled internal/staging QA.
