# TestFlight Readiness — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Bundle Identifier:** `in.hypercode.smartretail.pos`  
**Status:** **NOT READY FOR SUBMISSION (External Apple Developer & Backend P0 Gates Pending)**

---

## 1. Requirements for Future TestFlight Distribution

1. **Apple Developer Program Membership:** Active organization membership for HyperCode IT.
2. **App Store Connect Record:** Create app record for `in.hypercode.smartretail.pos` in App Store Connect.
3. **Store Distribution Signing (Separate from Ad Hoc Preview):**
   - Do **not** submit the `preview` Ad Hoc IPA to TestFlight.
   - Use a store-distribution build profile (`distribution: "store"` in `eas.json`) with an Apple Distribution Certificate and App Store Provisioning Profile.
4. **Build Versioning:** Increment `ios.buildNumber` (`"2"` -> `"3"`, etc.) for each TestFlight upload.
5. **Export Compliance & Privacy:** `ITSAppUsesNonExemptEncryption: false` and `PrivacyInfo.xcprivacy` (`ios.privacyManifests`) are configured in `app.json`.
6. **Testing Tiers:**
   - **Internal Testing:** Up to 100 App Store Connect team members (no Beta App Review required).
   - **External Testing:** Requires Beta App Review and test account credentials for Apple reviewers.
