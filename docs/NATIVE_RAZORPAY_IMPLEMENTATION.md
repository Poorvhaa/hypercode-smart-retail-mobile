# Native Razorpay Checkout Implementation — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Service:** `src/features/payments/razorpay.service.ts`  
**Safety Policy:** `src/features/payments/payment-safety.ts`  
**UI Integration:** `app/(tabs)/pos.tsx`  
**Status:** **IMPLEMENTED — STAGING & SANDBOX TESTING PENDING**

---

## 1. Selected Integration Method

- **Method:** Backend-orchestrated **Razorpay Hosted Checkout** via `expo-web-browser` (`WebBrowser.openAuthSessionAsync`) + `expo-linking` (`hypercode-pos://razorpay-callback`).
- **Why Hosted Checkout over `react-native-razorpay`:**
  - Zero unmaintained native SDK dependency conflicts with React Native `0.81.5` New Architecture.
  - Uses existing `expo-web-browser (~15.0.11)` and `expo-linking (~8.0.12)` already compiled into the binary.
  - Keeps all Razorpay secret keys (`key_secret`, webhook secrets) strictly on the NestJS backend (`apps/api/src/payments/`).

---

## 2. Financial Safety & Recovery Controls

| Requirement | Implementation |
| :--- | :--- |
| **Test Mode Only** | `launchRazorpayHostedCheckout()` throws if `session.sandboxMode !== true`. |
| **Amount & Currency Validation** | `validateGatewaySessionConsistency()` rejects any currency mismatch (`INR`) or amount delta > `₹0.05` or expired order. |
| **Offline / DEMO Guard** | `pos.tsx` and `payment-safety.ts` block `CARD` Razorpay checkout when offline, backend unreachable, or in `DEMO` mode. |
| **Crash / App-Closure Recovery** | `savePendingRazorpayAttempt()` persists `{ attemptId, saleId, providerOrderId, idempotencyKey, amount }` in `SecureStore` *before* opening the browser. Next checkout attempt reconciles via `handleRazorpayCallbackAndReconcile()` before creating any new order. |
| **Never Trust Callback Alone** | `handleRazorpayCallbackAndReconcile()` always calls backend `POST /payments/attempts/:id/verify-card` or `POST /payments/attempts/:id/reconcile`. Only `status === 'SUCCEEDED'` transitions to `PROVIDER_VERIFIED`. |
| **Cancellation Handling** | Dismissing/cancelling the browser calls `POST /payments/attempts/:id/cancel` and clears the pending attempt without completing the sale. |
| **Network Failure / Uncertainty** | Network failure during verification transitions to `VERIFICATION_PENDING` and instructs the cashier to reconcile — never auto-initiates a duplicate charge. |
| **Duplicate Callback Suppression** | `completedAttemptGuard` suppresses duplicate `/verify-card` calls for an already-verified `attemptId` and queries authoritative status via `GET /payments/attempts/:id`. |

---

## 3. Native Build & Staging Requirements

- **Deep Link Scheme:** `hypercode-pos://razorpay-callback` (already configured in `app.json` `"scheme": "hypercode-pos"` and `AndroidManifest.xml`).
- **Blocker for Live Verification:** Staging backend URL + Razorpay Test Merchant configuration (`SANDBOX_ACTIVE` with `checkoutUrl` returned by `POST /api/v1/payments/attempts`) are not yet available.
