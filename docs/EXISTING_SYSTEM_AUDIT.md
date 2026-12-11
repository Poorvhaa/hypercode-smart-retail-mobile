# Existing System Audit — HyperCode Smart Retail OS

**Reference Repository:** `D:\HyperCode-POS-Workspace\hypercode-smart-retail-os`  
**Reference Branch:** `fix/unified-production-bugs`  
**Reference Commit:** `c4e70e32d7ff8daadd1e53f7b016fd9c04da3d7b` (`c4e70e3`)  

---

## 1. Architecture Summary

- **Web Frontend (`apps/web`):** Next.js `14.2.35` (App Router), React `^18`, TypeScript `^5`, Tailwind CSS `^3.4.1`, `lucide-react` `^1.66.0`.
- **Backend API (`apps/api`):** NestJS `^12.0.1` on Express (`@nestjs/platform-express`), TypeScript `^6.0.2`, Node.js `>=22.22.3 <23`, global prefix `/api/v1`.
- **Database (`database/`):** PostgreSQL with 24 sequential SQL migrations (`001`–`024`) and Row-Level Security (RLS) policies.
- **Data Access:** Raw `pg` (`^8.23.1`) via `DatabaseService` and custom `scripts/migrate.mjs` (no ORM). Includes an in-memory simulation fallback (`memoryStore`) when `DATABASE_URL` is not connected.
- **Authentication:** Supabase Auth (`@supabase/supabase-js` `^2.118.0`, GoTrue). Backend verifies Bearer JWTs via asymmetric JWKS/RS256 or HS256 in `SupabaseService.verifyToken()` and loads active `store_memberships` joined with `roles`.
- **Multi-Tenant Isolation:**
  - `SupabaseAuthGuard` verifies Bearer JWT and populates `request.user` + `memberships`.
  - `TenantGuard` resolves `companyId` (from `X-Company-Id` header, query, or body; auto-selects only if user has 1 membership) and `storeId` (from `X-Store-Id` header, query, body, or membership default).
  - `StoreMembershipGuard` enforces store-level access for store-scoped controllers.
  - `RolesGuard` enforces `@Roles(...)` decorators (`OWNER`, `MANAGER`, `CASHIER`, `INVENTORY_CLERK`, etc.).
- **Idempotency & Offline Sync:** `operation_requests` table stores idempotency keys (`Idempotency-Key` / `X-Idempotency-Key`) and offline sync records under `/offline/sync/%` when PostgreSQL is live.
- **Hosting:**
  - `apps/api/Dockerfile`: Multi-stage Node 22 Alpine container, non-root `node` user, port `3001`, `/health` probe; intended for Render / container hosts.
  - `apps/web`: Intended for Vercel (`main.ts` CORS allows `*.vercel.app` and `retail.hypercode.in`).
- **Testing:**
  - Backend: Vitest `^4.1.2` + Supertest `^7.0.0`.
  - Web: Node built-in test runner (`node --test`) + `playwright-core`.

---

## 2. Backend Modules Verified (`apps/api/src`)

1. `app.controller.ts` — Health & root probes (`/health`).
2. `auth/` — Registration, login, session, profile (`/me`), logout, refresh token rotation, `RateLimiterGuard`.
3. `company/` — Company profile and authorized stores (`/company/profile`, `/company/stores`).
4. `products/` — CRUD, search, barcode lookup, image upload/retrieval, bulk/CSV import (`product-import.controller.ts`).
5. `inventory/` — Opening stock, stock receiving drafts/confirmation, sale deduction, adjustments, balances, movements, stock settings, supplier bill OCR (`tesseract.js` / `pdf-parse`).
6. `sales/` — POS lookup, draft sales, cancel, add payments, complete sale, sales list/detail, receipt generation (`receipts.controller.ts`).
7. `returns/` — Return lookup by sale/id, process return, process refund.
8. `payments/` — Merchant Razorpay config, POS available payment methods, payment attempts, card verification, reconciliation, refunds, reports, and `payment-webhooks.controller.ts` (HMAC-SHA256 `rawBody`).
9. `expenses/` — Expense summary and CRUD.
10. `suppliers/` — Supplier CRUD.
11. `reports/` — Daily summary, inventory summary, low stock, stock movements, supplier receiving.
12. `staff/` — Roles list and staff CRUD/status management.
13. `tax-compliance/` — Universal GST engine, tax profile, registrations, rules, product tax mapping, B2B/B2C tax documents, ITC purchases, accounting COA/journals/statements/assets, ITR preparation, tax audit.
14. `voice/` — Multilingual (`en`, `hi`, `gu`) voice intent parsing and product draft extraction.
15. `offline/` — Offline queue, single-item sync, batch sync, clear resolved.
16. `audit/` — Audit event logging.
