# CONTROLLED CUSTOMER PILOT PLAN — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Release Candidate:** `v1.0.0-rc.1` (`in.hypercode.smartretail.pos`, `versionCode: 1`)  
**Status:** **PLAN PREPARED — DO NOT ACTIVATE WITHOUT GATE SIGN-OFF**

---

## 1. Pilot Scope
- **Business:** 1 authorized retail business
- **Store:** 1 test store
- **Users:** 1 Owner/Manager + 1–2 Cashiers
- **Devices:** 1–2 Android devices (minimum Android 10+, 3 GB+ RAM)
- **Environment:** Approved `STAGING` environment first; `PRODUCTION` only after all P0 backend and physical APK gates pass.

## 2. Pilot Execution Sequence
1. Install approved signed APK (`in.hypercode.smartretail.pos`).
2. Verify business profile, GSTIN, and store selection.
3. Log in with authorized staging account and download product catalogue.
4. Verify stock balances match Web POS.
5. Train cashier on billing, barcode scanning, PDF receipt sharing, and offline indicators.
6. Execute supervised online cash & Razorpay test sales; verify Web POS parity.
7. Test offline continuity (disconnect Wi-Fi/data, bill cash sale, force-stop/restart, reconnect, sync).
8. Compare Web POS vs Mobile totals, GST, and stock; record defects and customer feedback.
