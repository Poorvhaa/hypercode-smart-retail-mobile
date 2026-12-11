# Offline Invoice & Receipt Numbering Policy — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09

---

## 1. Current Verified Web POS Strategy
- Central PostgreSQL `sales` table generates authoritative sequential `sale_number` / `invoice_number` values per company/store/financial year inside `SalesService`.
- Uniqueness is enforced per company (`company_id`, `sale_number`).

## 2. Mobile Offline Numbering Strategy (Active)
- **Provisional Local Receipt Reference:** While offline, mobile generates a collision-resistant provisional reference:
  `MOB-<DEVICE_SHORT>-<TIMESTAMP_BASE36>-<RAND4>` (alongside a `clientTransactionId` UUIDv4).
- **Clear Labeling:** All offline/unsynchronized receipts are explicitly labeled **`PROVISIONAL LOCAL RECEIPT (NOT A FINAL GST TAX INVOICE)`** in the UI, PDF export, and thermal printouts.
- **Server-Issued Final Invoice Number:** Upon synchronization, the backend remains the sole authority for issuing the final GST `serverSaleNumber`. Mobile stores both `invoice_number` (updated to `serverSaleNumber` when confirmed) and `provisional_reference` / `server_sale_id`.
- **Prohibition:** Mobile never fabricates final sequential GST invoice numbers offline, and never allows duplicate invoice numbers.

## 3. GST & E-Invoicing Compliance Notes
- B2B GST invoices requiring IRN/QR e-invoicing (for applicable turnover thresholds) or instant GSTIN validation must remain **online-dependent**.
- Offline cash billing for B2C retail is restricted to **DEMO** mode until backend P0 #5 (`provisional_reference` column + authoritative `serverSaleNumber` mapping in `OfflineSyncResult`) is approved and deployed.
