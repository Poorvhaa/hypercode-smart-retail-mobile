# Mobile Manual Test Checklist — Physical Android Verification

**Prerequisites:**
- Expo Go (SDK 54) or standalone Android preview build installed on Android device.
- Note on Expo Go: Expo Go requires the Metro development server to reload JS bundles on cold start; use a standalone EAS preview APK (`eas build --profile preview --platform android`) for true independent offline cold-start verification.

---

## Verification Steps

| # | Scenario | Expected Result | Status |
| :---: | :--- | :--- | :---: |
| 1 | Open the application | Splash screen initializes SQLite migrations (`001`, `002`) and routes to Login | [ ] |
| 2 | Enter Isolated Demo Mode | `DEMO` environment selected; Company/Store auto-selected or selectable | [ ] |
| 3 | Add products to cart | Tap products in POS Billing; quantity, GST, and bottom summary update | [ ] |
| 4 | Enable Airplane Mode | Status banner switches to `No Internet — Offline Mode Active` | [ ] |
| 5 | Complete a permitted demo Cash sale | Sale saves atomically; `PROVISIONAL LOCAL RECEIPT` (`MOB-...`) shown | [ ] |
| 6 | Verify local Sales History | New sale appears in Sales History with `PENDING` sync status | [ ] |
| 7 | Verify pending Sync Center entry | Sync Center shows 1 pending outbox item with amount and reference | [ ] |
| 8 | Force-close the application | Swipe app away from Android recent apps | [ ] |
| 9 | Reopen the application | App restores session and tenant context | [ ] |
| 10 | Verify transaction persistence | Local sale and pending outbox entry remain intact in SQLite | [ ] |
| 11 | Disable Airplane Mode | Status banner updates connectivity; Demo mode stays isolated from real APIs | [ ] |
| 12 | Test Barcode Scanner | Camera permission prompt, torch toggle, duplicate scan debounce, manual fallback | [ ] |
| 13 | Test Language Switcher | Switch `English` -> `हिन्दी` -> `ગુજરાતી` in Settings; restart app and verify persistence | [ ] |
