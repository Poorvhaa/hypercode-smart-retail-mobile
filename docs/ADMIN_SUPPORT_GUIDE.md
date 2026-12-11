# ADMINISTRATOR & SUPPORT GUIDE — HyperCode Smart Retail POS Mobile

**Audience:** HyperCode Technical Support & Store Administrators (`OWNER` / `MANAGER`)

---

## 1. Environment & Connectivity
- **Environments:** `DEMO` (isolated local sandbox), `STAGING` (pilot/QA), `PRODUCTION` (locked until `EXPO_PUBLIC_PRODUCTION_ENABLED=true`).
- **Diagnostics:** Open **Settings -> Admin Diagnostics** to inspect app version, build code, SQLite schema version (`v3`), internet/backend status, last catalogue/outbox sync timestamps, and pending/failed outbox counts.
- **Redacted Export:** Tap **Share Redacted Diagnostics** to send a JSON snapshot to support. Tokens, passwords, and payment secrets are automatically excluded.

## 2. Managing Pending & Failed Sync Items
- **Pending Items:** Remain queued in `transaction_outbox` and auto-sync on connectivity restoration or manual **Sync Now** in **Sync Center**.
- **Stuck (`ACKNOWLEDGEMENT_UNCERTAIN` / `SYNCING`) Items:** Tap **Recover Stuck** in **Sync Center** to reconcile with the backend using the original `idempotencyKey`.
- **Conflicts (`409`):** Usually caused by insufficient central stock after concurrent web/mobile sales. Review in **Sync Center** and reconcile stock in Web POS / Inventory before retrying.

## 3. Hardware & Updates
- **Printers:** Configure 58mm or 80mm paper width in **Settings -> Printer Settings** and run **Test Print**.
- **App Updates:** Always install newer APKs **over** the existing app (same package `in.hypercode.smartretail.pos` and signing key). Never instruct a store to uninstall while `pendingOutboxCount > 0`.
