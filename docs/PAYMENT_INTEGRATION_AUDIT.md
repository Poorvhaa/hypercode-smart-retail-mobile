# Payment Integration Audit — HyperCode Smart Retail OS

**Date:** 2026-12-09  
**Source Audited:** `apps/api/src/payments/*` (`payments.controller.ts`, `payments.service.ts`, `payment-webhooks.controller.ts`, `payments.types.ts`, `dto/initiate-payment.dto.ts`)

---

## 1. Verified Existing Backend Architecture
1. **Merchant Onboarding & Credentials (`GET/PUT/DELETE /api/v1/payments/config`):**
   - Razorpay key ID, key secret, and webhook secret are encrypted at rest by `CredentialEncryptionService` on the backend.
   - Mobile clients **never** receive or store Razorpay secret keys or webhook secrets; only `publicKeyId` and `sandboxMode` are returned in `PaymentSessionResponse` / `MerchantPaymentConfigView`.
2. **POS Payment Method Discovery (`GET /api/v1/payments/pos-methods`):**
   - Returns `{ cashEnabled, upiQrEnabled, cardCheckoutEnabled, provider, sandboxMode, onboardingStatus }`.
3. **Order & Attempt Initiation (`POST /api/v1/payments/attempts`):**
   - Requires an existing `saleId` (created via `POST /api/v1/sales/draft`) and `channel: 'UPI_DYNAMIC_QR' | 'CARD_CHECKOUT'`.
   - Supports `Idempotency-Key` header to prevent duplicate Razorpay order creation.
   - Returns `PaymentSessionResponse` including `attemptId`, `providerOrderId`, `qrImageUrl`, `qrPayload`, `checkoutUrl`, `publicKeyId`, `sandboxMode`, `expiresAt`, and `saleCompleted`.
4. **Card Signature Verification (`POST /api/v1/payments/attempts/:id/verify-card`):**
   - Accepts `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }`.
   - Backend cryptographically verifies HMAC-SHA256 signature and atomically calls `SalesService.completeSaleFromVerifiedGatewayPayment`.
5. **Polling, Reconciliation & Cancellation:**
   - `GET /api/v1/payments/attempts/:id` returns authoritative attempt status (`CREATED`, `PENDING`, `SUCCEEDED`, `FAILED`, `EXPIRED`, `CANCELLED`, `RECONCILIATION_NEEDED`).
   - `POST /api/v1/payments/attempts/:id/reconcile` queries Razorpay API directly to resolve delayed callbacks or webhook race conditions.
   - `POST /api/v1/payments/attempts/:id/cancel` cancels an unpaid pending attempt.
6. **Webhook Verification (`POST /api/v1/webhooks/payments/:provider`):**
   - Requires raw `Buffer` body (`main.ts` captures `req.rawBody`) and `x-razorpay-signature` + `x-razorpay-event-id` headers for idempotent webhook processing.

---

## 2. Mobile Security & Safety Rules
- **Test Mode Only:** Mobile development and pilot builds must use `sandboxMode: true` (Razorpay Test Mode).
- **No Client-Side Trust:** Mobile never marks a digital payment `PROVIDER_VERIFIED` from a client callback alone; it must receive `status === 'SUCCEEDED'` (and `saleCompleted === true` or verified sale completion) from `/payments/attempts/:id/verify-card`, `/payments/attempts/:id`, or `/payments/attempts/:id/reconcile`.
- **Offline Restriction:** Digital gateway checkout (`UPI_DYNAMIC_QR` / `CARD_CHECKOUT`) is strictly disabled when offline or when backend is unreachable.
- **No Card Data Storage:** Full card numbers, CVVs, and PINs are never collected or stored in SQLite or logs.
