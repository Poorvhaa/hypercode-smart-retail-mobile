# iOS Build Guide — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**EAS Project:** `@purvapansara/hypercode-smart-retail-mobile` (`e32a54fc-8b2d-4c67-8aab-9176bc03135b`)  
**Bundle Identifier:** `in.hypercode.smartretail.pos`  
**Version:** `1.0.1` (`ios.buildNumber: "2"`)

---

## 1. Prerequisites

1. Active **Apple Developer Program** membership (Company/Organization account preferred: HyperCode IT).
2. Interactive terminal session logged into Expo (`npx eas-cli whoami` -> `purvapansara`).
3. Registered physical iPhone / iPad test devices (for `preview` / `staging` Ad Hoc internal distribution).

---

## 2. EAS Build Profiles (`eas.json`)

| Profile | Distribution | Target | Environment | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `preview` | `internal` | Physical iPhone/iPad (`simulator: false`) | `DEMO` (`PRODUCTION_ENABLED=false`) | Internal Ad Hoc IPA QA |
| `ios-simulator` | `internal` | iOS Simulator (`simulator: true`) | `DEMO` (`PRODUCTION_ENABLED=false`) | macOS Simulator testing (no Apple signing) |
| `staging` | `internal` | Physical iPhone/iPad (`simulator: false`) | `STAGING` (`PRODUCTION_ENABLED=false`) | Live staging backend & Razorpay sandbox QA |
| `production` | `store` | App Store / TestFlight | `PRODUCTION` (`PRODUCTION_ENABLED=false`) | Locked until P0 & QA sign-off |

---

## 3. Build Commands (Interactive Terminal)

1. **Register test iPhone / iPad:**
   ```bash
   npx eas-cli device:create
   ```
2. **Configure Apple signing credentials (first-time setup):**
   ```bash
   npx eas-cli credentials --platform ios
   ```
3. **Build internal DEMO preview IPA:**
   ```bash
   npx eas-cli build --platform ios --profile preview
   ```
4. **Build iOS Simulator preview (macOS only, no Apple Developer account required):**
   ```bash
   npx eas-cli build --platform ios --profile ios-simulator
   ```
