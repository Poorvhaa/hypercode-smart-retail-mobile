# Apple Signing Setup Guide — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Bundle Identifier:** `in.hypercode.smartretail.pos`

---

## 1. Why Non-Interactive iOS Builds Failed Previously

The previous EAS iOS build failed with:
> `Failed to set up credentials. You're in non-interactive mode. EAS CLI couldn't find any credentials suitable for internal distribution.`

Interactive Apple Developer authentication (Apple ID + password + 2FA OTP) is required to generate or select:
- Apple Distribution Certificate
- App Identifier (`in.hypercode.smartretail.pos`)
- Ad Hoc Provisioning Profile (for internal distribution)
- Registered test device UDIDs

---

## 2. Interactive Setup Steps for the Developer

> **Security Rule:** Never paste Apple ID passwords, private keys, or 2FA OTPs into AI chat. Execute these commands directly in your local interactive terminal.

1. **Verify Apple Developer Program Membership:**
   - Ensure HyperCode IT has an active Apple Developer Program membership (Organization account preferred) at https://developer.apple.com/account.
2. **Register Authorized Test iPhone & iPad:**
   ```bash
   npx eas-cli device:create
   ```
   Open the generated registration URL on each authorized iPhone/iPad and install the configuration profile to register its UDID. Verify with:
   ```bash
   npx eas-cli device:list
   ```
3. **Configure iOS Signing Credentials in EAS:**
   ```bash
   npx eas-cli credentials --platform ios
   ```
   - Select `preview` (Ad Hoc / internal distribution).
   - Sign in to your Apple Developer account when prompted and complete 2FA.
   - Preserve any existing distribution certificates used by other apps (do not revoke existing certificates).
   - Allow EAS to create/update the Ad Hoc provisioning profile including the registered test devices.
4. **Run the Native iOS Build:**
   ```bash
   npx eas-cli build --platform ios --profile preview
   ```
