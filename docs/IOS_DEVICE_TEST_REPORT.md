# iOS Physical Device Test Report — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-11  
**Status:** **BLOCKED (Awaiting Signed iOS IPA & Authorized Physical iPhone)**

---

## Physical iPhone Test Checklist (To Execute After `preview` IPA Build)

| # | Test Case | Status |
| :--- | :--- | :--- |
| 1 | Ad Hoc IPA installation on registered iPhone | **BLOCKED** (Pending `eas device:create` + `eas build`) |
| 2 | Cold launch & DEMO login | **NOT STARTED** |
| 3 | Dashboard & DEMO product initialization | **NOT STARTED** |
| 4 | POS billing & cash checkout (online + airplane mode) | **NOT STARTED** |
| 5 | 5 additional offline cash sales & pending outbox verification | **NOT STARTED** |
| 6 | Force-close & reopen while offline (SQLite persistence) | **NOT STARTED** |
| 7 | iPhone restart & reopen while offline (all 6 sales intact) | **NOT STARTED** |
| 8 | Camera barcode scanning + torch + background release | **NOT STARTED** |
| 9 | PDF receipt generation & iOS Share Sheet | **NOT STARTED** |
| 10 | AirPrint / System Print dialog | **NOT STARTED** |
| 11 | Language persistence (`en` / `hi` / `gu`) | **NOT STARTED** |
| 12 | Razorpay hosted checkout (`ASWebAuthenticationSession`) in staging | **BLOCKED** (Pending staging backend + IPA) |
