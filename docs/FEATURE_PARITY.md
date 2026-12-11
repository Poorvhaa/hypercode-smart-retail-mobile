# Feature Parity Matrix — HyperCode Smart Retail OS (Web POS vs Mobile)

**Reference Web POS:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-os` (`fix/unified-production-bugs` @ `c4e70e3`)  
**Mobile App:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-mobile`  
**Last Updated:** 2026-12-09 (Day 6–9 Audit)

---

## Status Legend
- **IMPLEMENTED AND VERIFIED**: Implemented in mobile and verified by automated tests / code audit.
- **IMPLEMENTED — TESTING PENDING**: Implemented in mobile; requires live staging API or physical Android device/hardware verification.
- **PARTIALLY IMPLEMENTED**: Core subset implemented; secondary web sub-features deferred or limited.
- **ONLINE ONLY BY DESIGN**: Intentionally requires live backend connectivity (financial/master-data/statutory safety).
- **BLOCKED**: Blocked by external dependency (staging credentials, Android SDK/EAS auth, or backend P0).
- **OUT OF APPROVED SCOPE**: Not present in verified backend or excluded from mobile scope (e.g. standalone CRM/loyalty).

---

## Complete Web-to-Mobile Feature Parity Matrix

| Web Module / Feature | Verified Backend API Endpoint(s) | Mobile Status | Mobile Screen | Required Role(s) | Online | Offline | Pending / Backend Dependency | Test Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Environment & Tenant Isolation** | `X-Company-Id`, `X-Store-Id` | **IMPLEMENTED AND VERIFIED** | `app/login.tsx`, `app/company-select.tsx`, `app/store-select.tsx` | All | Yes | Yes (SQLite DB per env) | None | Unit tested (`environment-and-checkout.test.ts`) |
| **Authentication & Session** | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me` | **IMPLEMENTED — TESTING PENDING** | `app/login.tsx` | All | Yes | Yes (24h device-bound lease) | Staging auth test; Backend P0 device revocation (`/devices/register`) | Unit tested (`auth-security.test.ts`, `api-client.test.ts`) |
| **Dashboard** | Local SQLite + `/products`, `/inventory/balances/:storeId` | **IMPLEMENTED AND VERIFIED** | `app/(tabs)/index.tsx` | All | Yes | Yes | Live staging verification | Automated + UI verified |
| **POS Billing & Checkout** | `POST /sales/complete`, `POST /sales/draft`, `GET /sales` | **IMPLEMENTED — TESTING PENDING** | `app/(tabs)/pos.tsx`, `app/sales/*` | `OWNER`, `MANAGER`, `CASHIER` | Yes | Yes (Cash only, gated by feature flag) | Backend P0 persistent `Idempotency-Key` & `by-client-tx` | Unit tested (`gst-and-pos.test.ts`, `fault-tolerance-and-state-machine.test.ts`) |
| **Smart Add Products** | `POST /products`, `POST /products/:id/image`, `POST /voice/product-draft` | **IMPLEMENTED — TESTING PENDING** | `app/products/add.tsx` | `OWNER`, `MANAGER` | Yes | **ONLINE ONLY BY DESIGN** (DEMO local allowed) | Camera barcode + photo preview + duplicate SKU/barcode check; OCR/Voice online notice | Unit tested + typecheck |
| **Product Management** | `GET/POST /products`, `PATCH/DELETE /products/:id`, `GET /products/barcode/:barcode` | **IMPLEMENTED — TESTING PENDING** | `app/(tabs)/products.tsx`, `app/products/add.tsx` | Read: All; Write: `OWNER`, `MANAGER` | Yes | Read cached; Write **ONLINE ONLY BY DESIGN** | Backend P1 `updatedSince` & tombstones | Unit tested (`product.repository`) |
| **Bulk Spreadsheet Import** | `POST /products/import/preview`, `/confirm`, `/bulk-import/*` | **PARTIALLY IMPLEMENTED** | Web POS / Future Mobile | `OWNER`, `MANAGER` | Yes | No | CSV/XLSX picker deferred to Web POS; mobile directs to Web for bulk CSV | Documented |
| **Barcode Management** | `GET /products/barcode/:barcode`, Camera + HID Wedge | **IMPLEMENTED — TESTING PENDING** | `app/barcode-scanner.tsx`, `app/(tabs)/pos.tsx` | All | Yes | Yes (SQLite barcode index) | Physical Bluetooth HID scanner test pending | Unit tested (`hid-scanner.ts`) |
| **Inventory & Adjustments** | `GET /inventory/balances/:storeId`, `POST /inventory/adjustments`, `GET /inventory/movements/:storeId`, `PATCH /inventory/stock-settings` | **IMPLEMENTED — TESTING PENDING** | `app/(tabs)/inventory.tsx` | Read: All; Adjust: `OWNER`, `MANAGER`, `INVENTORY_CLERK` | Yes | Read cached + pending deductions; Adjustments **ONLINE ONLY BY DESIGN** | Live staging verification | Unit tested |
| **Purchasing & Supplier Bills** | `GET/POST /inventory/receiving/*`, `POST /inventory/supplier-bills/extract`, `/commit` | **IMPLEMENTED — TESTING PENDING** | `app/purchases.tsx` | `OWNER`, `MANAGER`, `INVENTORY_CLERK` | Yes | **ONLINE ONLY BY DESIGN** | Live staging verification | Typecheck + service unit tests |
| **Supplier Management** | `GET /suppliers`, `GET /suppliers/:id`, `POST /suppliers`, `PATCH /suppliers/:id` | **IMPLEMENTED — TESTING PENDING** | `app/suppliers.tsx` | Read: All; Write: `OWNER`, `MANAGER` | Yes | **ONLINE ONLY BY DESIGN** (DEMO sandbox supported) | Live staging verification | Typecheck + service unit tests |
| **Sales Returns & Refunds** | `GET /returns`, `GET /returns/sale/:saleId`, `POST /returns`, `POST /returns/:id/refund` | **IMPLEMENTED — TESTING PENDING** | `app/returns.tsx` | Return: All POS roles; Refund: `OWNER`, `MANAGER` | Yes | **ONLINE ONLY BY DESIGN** | Live staging verification | Typecheck + service unit tests |
| **Expense Management** | `GET /expenses`, `GET /expenses/summary`, `POST/PATCH/DELETE /expenses` | **IMPLEMENTED — TESTING PENDING** | `app/expenses.tsx` | `OWNER`, `MANAGER` | Yes | **ONLINE ONLY BY DESIGN** | Live staging verification | Typecheck + service unit tests |
| **Reports** | `GET /reports/daily-summary`, `/inventory-summary`, `/low-stock`, `/stock-movements`, `/supplier-receiving` | **IMPLEMENTED — TESTING PENDING** | `app/reports.tsx` | Daily: All; Others: `OWNER`, `MANAGER` | Yes | Shows confirmed vs pending offline figures separately | Live staging verification | Typecheck + service unit tests |
| **Receipts & PDF Sharing** | `GET /sales/:id/receipt`, `GET /receipts/:saleId`, `expo-print`, `expo-sharing` | **IMPLEMENTED — TESTING PENDING** | `app/sales/[id].tsx` | All POS roles | Yes | Yes (Provisional local receipt) | Physical Android share sheet test pending | Unit tested (`payments-receipts-hardware.test.ts`) |
| **Thermal Printing (ESC/POS)** | `escpos-formatter.ts`, `thermal-printer.service.ts` | **PARTIALLY IMPLEMENTED** | `app/printer-settings.tsx`, `app/sales/[id].tsx` | All POS roles | N/A | Yes | Native Bluetooth transport requires custom dev build (Expo Go uses simulated transport) | Unit tested (`payments-receipts-hardware.test.ts`) |
| **Razorpay Payments** | `GET /payments/pos-methods`, `POST /payments/attempts*` | **IMPLEMENTED — TESTING PENDING** | `app/(tabs)/pos.tsx`, `src/features/payments/razorpay.service.ts` | `OWNER`, `MANAGER`, `CASHIER` | Yes | **Blocked offline by safety policy** | Live Razorpay Test-Mode & native checkout URL/SDK test pending | Unit tested (`network-and-payments.test.ts`, `payments-receipts-hardware.test.ts`) |
| **GST, Accounting & ITR** | `GET/PUT /tax-compliance/profile`, `/dashboard`, `/rules`, `/documents`, `/purchases`, `/reports`, `/accounting/statements`, `/itr/history` | **IMPLEMENTED — TESTING PENDING** | `app/tax-compliance.tsx` | Read: All/Manager; Write: `OWNER`, `MANAGER` | Yes | Local GST parity in `gst-calculator.ts`; Compliance writes **ONLINE ONLY BY DESIGN** | Live staging verification; statutory filing remains external | Unit tested (`gst-and-pos.test.ts`) |
| **Staff & Role Permissions** | `GET /staff`, `GET /staff/roles`, `POST /staff`, `PATCH /staff/:id`, `PATCH /staff/:id/status`, `DELETE /staff/:id` | **IMPLEMENTED — TESTING PENDING** | `app/staff.tsx` | `OWNER`, `MANAGER` (`DELETE` is `OWNER` only) | Yes | **ONLINE ONLY BY DESIGN** | Live staging verification | Unit tested (`auth-security.test.ts`) |
| **Company & Store Settings** | `GET /company/profile`, `GET /company/stores`, `GET /company/stores/:id` | **IMPLEMENTED — TESTING PENDING** | `app/(tabs)/settings.tsx`, `app/company-select.tsx`, `app/store-select.tsx` | Read: All; Settings: `OWNER`, `MANAGER` | Yes | Device-local settings (language, printer) persisted offline | Live staging verification | Typecheck + unit tests |
| **Offline Synchronization** | `GET /offline/queue`, `POST /offline/sync`, `POST /offline/batch-sync` | **IMPLEMENTED — TESTING PENDING** | `app/sync-center.tsx`, `app/offline-recovery.tsx` | All POS roles | Yes | Yes (SQLite outbox) | Backend P0s (`by-client-tx`, conflict payload, offline invoice mapping) | Unit tested (`sqlite-and-outbox.test.ts`, `fault-tolerance-and-state-machine.test.ts`) |
| **Admin Diagnostics & Support** | Local SQLite + Store + Network + Printer state | **IMPLEMENTED AND VERIFIED** | `app/diagnostics.tsx` | `OWNER`, `MANAGER` | Yes | Yes (Redacted export) | None | Unit tested |
| **Standalone Customer CRM / Loyalty** | Not present in reference backend | **OUT OF APPROVED SCOPE** | N/A | N/A | N/A | N/A | Excluded per scope rules | N/A |
