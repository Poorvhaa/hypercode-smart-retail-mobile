# INCIDENT RECOVERY & BUSINESS CONTINUITY SOP — HyperCode Smart Retail POS Mobile

---

## Supported Fault-Tolerance Boundaries
- **Guaranteed:** Local cash sales, draft carts, local inventory deductions, and outbox entries persist across internet outages, backend outages, app crashes, and device restarts once committed to SQLite.
- **Not Guaranteed:** Physical device destruction, OS factory reset, or manual app uninstall/clear-storage **before** outbox synchronization will permanently lose unsynchronized local transactions.

---

## Incident Procedures

| Incident | User Symptom | Immediate Action | Allowed / Prohibited | Recovery & Reconciliation |
| :--- | :--- | :--- | :--- | :--- |
| **Internet Outage** | Amber banner: *No Internet — Offline Mode Active* | Continue cash billing if authorized | **Allowed:** Cash POS, cached lookup. **Prohibited:** Digital payments, returns, stock adjustments, uninstalling app. | Auto-syncs when internet returns; verify in **Sync Center**. |
| **Web POS / Backend Outage** | *Backend Unreachable — Queuing Locally* | Continue mobile cash billing | **Allowed:** Mobile offline cash POS. **Prohibited:** Clearing app data. | Tap **Sync Now** after backend `/health` recovers. |
| **App Crash / Device Restart** | App closed mid-sync or mid-bill | Reopen app | **Prohibited:** Uninstalling app. | Draft cart & outbox auto-recover from SQLite; tap **Recover Stuck** if needed. |
| **Payment Verification Delay** | *Payment verification pending* | Do not mark paid manually | **Prohibited:** Creating a second sale or duplicate charge. | Reconcile via **Sync Center** / Razorpay dashboard. |
| **Sync Conflict (409)** | Red banner: *Sync Attention Needed* | Open **Sync Center** | **Prohibited:** Silently deleting outbox row. | Manager reconciles stock in Web POS, then retries. |
| **Printer / Scanner Failure** | Print or scan fails | Switch to PDF Share / Camera or manual search | **Allowed:** Complete sale & share PDF. **Prohibited:** Re-creating sale to reprint. | Reconnect hardware & use **Reprint Receipt**. |
| **Device Theft / Loss** | Device missing | Revoke user in **Staff Management** / Supabase | **Prohibited:** Leaving user active. | Reconcile last synced sales from Web POS; note un-synced data on lost device cannot be recovered. |
