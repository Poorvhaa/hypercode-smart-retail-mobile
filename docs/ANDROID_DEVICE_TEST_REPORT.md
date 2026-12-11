# ANDROID DEVICE TEST REPORT — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Target Package:** `in.hypercode.smartretail.pos` (`1.0.1`, `versionCode: 2` — upgrade from `1.0.0`, `versionCode: 1`)  
**Status:** **PENDING PHYSICAL DEVICE EXECUTION** (Automated Jest/In-Memory SQLite suites pass; physical APK sideloading & hardware tests pending)

---

## 1. Device & Environment Matrix (To Be Completed by QA / Developer)

| Field | Device A (Budget Phone) | Device B (Mid-Range Phone) | Device C (Android Tablet) |
| :--- | :--- | :--- | :--- |
| **Manufacturer / Model** | _TBD_ | _TBD_ | _TBD_ |
| **Android Version** | _TBD_ | _TBD_ | _TBD_ |
| **APK Build ID / Commit** | _TBD_ | _TBD_ | _TBD_ |
| **Environment Profile** | `DEMO` / `STAGING` | `STAGING` | `STAGING` |

---

## 2. Native SQLite Offline Durability Test (Task I — 15-Step Physical Protocol)

1. [ ] Install standalone APK (`in.hypercode.smartretail.pos`) with Expo Go uninstalled/closed.
2. [ ] Initialize DEMO catalogue and verify products load from `hypercode_pos_demo.db`.
3. [ ] Complete 1 DEMO cash sale while online.
4. [ ] Disconnect Wi-Fi and mobile data (Airplane Mode).
5. [ ] Complete **5 offline cash sales** consecutively.
6. [ ] Verify all 6 local sales records appear in **Sales History**.
7. [ ] Verify local payment records (`CASH`, `RECORDED`) match sale totals.
8. [ ] Verify estimated inventory deductions on sold SKUs.
9. [ ] Verify 5 pending outbox records in **Sync Center / Diagnostics**.
10. [ ] **Force-stop application** via Android Settings -> Apps -> Force Stop.
11. [ ] Reopen application while still offline.
12. [ ] Verify all 6 sales, payments, stock deductions, and 5 outbox records persist intact.
13. [ ] **Restart Android device** completely.
14. [ ] Reopen application while offline.
15. [ ] Verify all records remain intact with zero duplicates or data loss.

---

## 3. Application Update Safety Test (Task J)

1. [ ] On a device with `1.0.0` (`versionCode: 1`, Build `58a0c9ec-a8b7-4d0c-aa59-4b4b82dbbfcb`) installed and containing local sales, payments, outbox items, draft cart, store context, language setting, and saved printer config:
2. [ ] Install `1.0.1` (`versionCode: 2`) **over** the existing installation (`adb install -r <apk>` or Android package installer) **without uninstalling or clearing storage**.
3. [ ] Verify all local SQLite tables (`local_sales`, `local_payments`, `sync_outbox`, `products`, `draft_carts`) and `SecureStore` keys (store context, language, printer preference) are 100% preserved.
