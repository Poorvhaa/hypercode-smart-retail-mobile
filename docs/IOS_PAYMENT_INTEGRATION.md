# iOS Razorpay Payment Integration & Apple Policy Review

**Date:** 2026-12-11  
**Service:** `src/features/payments/razorpay.service.ts`  
**Status:** **IMPLEMENTED — STAGING & SANDBOX TESTING PENDING**

---

## 1. Hosted Checkout & iOS Callback Security

- **Browser Session:** Uses `WebBrowser.openAuthSessionAsync(session.checkoutUrl, redirectUrl)` (`ASWebAuthenticationSession` on iOS) with `redirectUrl = Linking.createURL('razorpay-callback')` (`hypercode-pos://razorpay-callback`).
- **Callback Validation (`validateRazorpayCallbackUrl`):**
  - Verifies URL scheme is `hypercode-pos` and path/host contains `razorpay-callback`.
  - Verifies `attempt_id` (if present) matches active `session.attemptId`.
  - Verifies `razorpay_order_id` (if present) matches active `session.providerOrderId`.
  - Rejects mismatched/untrusted callback parameters and falls back to authoritative backend reconciliation (`POST /payments/attempts/:id/reconcile`).
- **Merchant Context Validation (`validateGatewaySessionConsistency`):** Validates `companyId`, `storeId`, `currency` (`INR`), `amount` tolerance (`<= ₹0.05`), and `sandboxMode === true`.
- **Duplicate Callback Suppression:** `completedAttemptGuard` suppresses duplicate `/verify-card` calls and queries authoritative status via `GET /payments/attempts/:id`.
- **Offline & DEMO Guard:** `CARD` Razorpay checkout is blocked offline and in `DEMO` mode.

---

## 2. Apple App Store Payment Policy Assessment (Guideline 3.1.1 / 3.1.3(e))

- **Physical Retail Goods (In-Store POS Checkout):** Permitted to use Razorpay / external payment gateways without Apple In-App Purchase (IAP), as payments are for physical goods/services consumed outside the app.
- **HyperCode SaaS Subscriptions / Digital Features:** Currently **not sold** inside the mobile app. If HyperCode software subscriptions or digital add-ons are ever offered for purchase inside the iOS app, Apple App Store Guideline 3.1.1 requires either Apple In-App Purchase (IAP) or a compliant Reader/Multiplatform exemption flow — Razorpay must **not** be used to sell digital in-app features on iOS.
