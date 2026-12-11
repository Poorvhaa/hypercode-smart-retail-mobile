# iOS Build Report — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**EAS Project:** `@purvapansara/hypercode-smart-retail-mobile` (`e32a54fc-8b2d-4c67-8aab-9176bc03135b`)  
**Bundle Identifier:** `in.hypercode.smartretail.pos`  
**Version / Build Number:** `1.0.1` (`ios.buildNumber: "2"`)

---

## Status Summary

| Artifact / Check | Status | Notes |
| :--- | :--- | :--- |
| **iOS Hermes JS Bundle (`npx expo export --platform ios --clear`)** | **PASSED** | Bundled cleanly (`3.53 MB` `.hbc`). Note: JS export does not compile Swift/Obj-C or sign an IPA. |
| **Native Signed IPA (`eas build --platform ios --profile preview`)** | **BLOCKED (External Credentials)** | Requires interactive Apple Developer login, 2FA, device registration (`eas device:create`), and Ad Hoc provisioning (`eas credentials --platform ios`). |
| **Apple Developer Membership / Team** | **PENDING DEVELOPER VERIFICATION** | Must be verified interactively by developer. |
| **Registered Test Devices** | **PENDING** | Run `npx eas-cli device:create` and `npx eas-cli device:list`. |
