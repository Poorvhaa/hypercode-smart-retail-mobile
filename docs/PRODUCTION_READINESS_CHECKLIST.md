# Production Readiness Checklist — HyperCode Smart Retail POS Mobile

> **Current Status:** **NOT PRODUCTION-READY** — Staging/Production backend deployment compatibility, PostgreSQL migrations `011`–`025`, P0 backend idempotency/offline endpoints (`docs/BACKEND_P0_RESOLUTION_PLAN.md`), and physical Android on-device/hardware testing remain pending.

---

## 1. Backend & Infrastructure Gates
- [ ] Verify deployed Git branch & commit on Render (NestJS API) and Vercel (Next.js Web).
- [ ] Verify PostgreSQL migrations `001`–`025` are applied on staging and production databases.
- [ ] Implement P0 backend requirements in `docs/BACKEND_P0_RESOLUTION_PLAN.md` (persistent `Idempotency-Key` deduplication, `by-client-tx` lookup, structured conflict policy, device registration/revocation, offline invoice mapping).
- [ ] Obtain staging API URL (`EXPO_PUBLIC_STAGING_API_URL`) and test credentials for live end-to-end integration tests.

## 2. Mobile Security & Encryption Gates
- [ ] Enable `EXPO_PUBLIC_PRODUCTION_ENABLED=true` only after backend P0s are verified.
- [ ] Enable `EXPO_PUBLIC_ALLOW_REAL_OFFLINE_SALES=true` only after offline invoice numbering and stock conflict policies are approved.
- [ ] Evaluate SQLCipher / native dev build for at-rest SQLite encryption on shared counter tablets (standard `expo-sqlite` relies on OS sandbox + Android FBE).
- [x] Implement Razorpay hosted checkout flow (`expo-web-browser`) with backend `PROVIDER_VERIFIED` confirmation and crash recovery (`tests/native-hardware-and-payments.test.ts`).
- [x] Implement native Android Bluetooth SPP thermal printer module (`modules/hypercode-thermal-printer`) and remove unused `RECORD_AUDIO` permission (`tools:node="remove"`).
- [ ] Execute physical Razorpay sandbox test and physical 58mm/80mm Bluetooth printer verification.

## 3. Physical Device & QA Gates
- [x] Build initial standalone Android preview APK (`58a0c9ec-a8b7-4d0c-aa59-4b4b82dbbfcb`, `115,026,571` bytes).
- [ ] Build updated `1.0.1` (`versionCode: 2`) preview APK with native Bluetooth SPP module, `RECORD_AUDIO` removal, and APK size optimizations.
- [ ] Execute all 15 native SQLite durability steps and `1.0.0` -> `1.0.1` update safety test in `docs/ANDROID_DEVICE_TEST_REPORT.md` on a physical Android phone and tablet.
- [ ] Execute physical 58mm/80mm Bluetooth thermal printer & HID scanner tests (`docs/HARDWARE_TEST_REPORT.md`).

## 4. iOS & iPadOS Release Gates
- [x] Configure `app.json` for iOS (`in.hypercode.smartretail.pos`, `buildNumber: "2"`, `deploymentTarget: "15.1"`, `usesNonExemptEncryption: false`, `privacyManifests`, opaque 1024×1024 `assets/icon-ios.png`).
- [x] Implement cross-platform capability guards, iOS AirPrint / PDF sharing, Keychain `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, Razorpay callback URL validation, and responsive iPhone/iPad layouts (`12/12` Jest suites, `50/50` tests passing).
- [ ] Complete interactive Apple Developer signing (`npx eas-cli credentials --platform ios`) and test device registration (`npx eas-cli device:create`).
- [ ] Build signed internal preview IPA (`npx eas-cli build --platform ios --profile preview`) and execute physical iPhone & iPad QA (`docs/IOS_DEVICE_TEST_REPORT.md`, `docs/IPAD_COMPATIBILITY_REPORT.md`).
