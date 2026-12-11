# Payment Integration Guide — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09

---

## 1. Razorpay Test-Mode Checkout Flow (`src/features/payments/razorpay.service.ts`)
1. **Check Available Methods:** `fetchPosPaymentMethods()` -> `GET /api/v1/payments/pos-methods`
2. **Create Draft & Initiate Attempt:** `createDraftAndInitiateRazorpayAttempt()` -> `POST /api/v1/sales/draft` + `POST /api/v1/payments/attempts` (`channel: 'CARD_CHECKOUT' | 'UPI_DYNAMIC_QR'`) with `Idempotency-Key`.
3. **Verify Signature:** `verifyRazorpayCardCheckout()` -> `POST /api/v1/payments/attempts/:id/verify-card` with `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }`.
4. **Reconcile / Poll:** `pollOrReconcileRazorpayAttempt()` -> `GET /api/v1/payments/attempts/:id` or `POST /api/v1/payments/attempts/:id/reconcile`.
5. **Cancel Pending Attempt:** `cancelRazorpayAttempt()` -> `POST /api/v1/payments/attempts/:id/cancel`.

## 2. Failure & Offline Rules
- Razorpay online checkout is blocked when offline or when backend is unreachable.
- `validateGatewaySessionConsistency()` rejects currency or amount mismatches and expired orders.
- Unverified callbacks transition to `VERIFICATION_PENDING` ("Payment verification pending") and never mark a sale `PROVIDER_VERIFIED`.
- Offline mode permits Cash and manually declared methods (`CASH`, `UPI`, `BANK_TRANSFER`, `CREDIT_KHATA`) only in `DEMO` mode until backend P0s are approved.
