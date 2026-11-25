# Complete 100% Application Security Audit & Remediation Plan

## 1. Executive Summary

A full-spectrum security audit was performed across 100% of the application codebase, covering:
1. **Authentication, MFA (TOTP RFC 6238), & Session Management** ([`lib/commerce/auth.ts`](lib/commerce/auth.ts:1), [`components/admin/AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx:1))
2. **Role-Based Access Control (RBAC), Custom Roles, & Warehouse Isolation** ([`lib/commerce/auth.ts`](lib/commerce/auth.ts:818), [`app/actions/commerce.ts`](app/actions/commerce.ts:1), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:8763))
3. **Payment Gateways (Wompi & Mercado Pago), Webhooks, & Financial Integrity** ([`lib/commerce/payments.ts`](lib/commerce/payments.ts:1), [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:1), [`app/api/v1/checkout/mercadopago/route.ts`](app/api/v1/checkout/mercadopago/route.ts:1))
4. **Database Persistence, Transactions, & Error Sanitization** ([`lib/commerce/db.ts`](lib/commerce/db.ts:1), [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:1), [`lib/commerce/postgres-sync-bridge.mjs`](lib/commerce/postgres-sync-bridge.mjs:1))
5. **Public Endpoints, Server Actions, CSRF, Rate Limiting, & Privacy / Ley 1581** ([`app/actions/cart.ts`](app/actions/cart.ts:1), [`app/actions/contact.ts`](app/actions/contact.ts:1), [`lib/commerce/abandoned-carts.ts`](lib/commerce/abandoned-carts.ts:1), [`lib/commerce/email.ts`](lib/commerce/email.ts:1))
6. **Next.js Configuration, HTTP Security Headers, CSP, & XSS Defense** ([`next.config.ts`](next.config.ts:1), [`app/layout.tsx`](app/layout.tsx:1), [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:1))

---

## 2. Security Architecture & Defense-in-Depth Flow

```mermaid
flowchart TD
    Client[Client Browser or Mobile App] --> Headers[Next.js Security Headers CSP HSTS XFO]
    Headers --> OriginCheck[CSRF Origin vs Host Verification]
    OriginCheck --> RateLimit[Per-IP and Account Rate Limiter]
    
    RateLimit --> PublicRoutes[Storefront Actions and API v1]
    RateLimit --> AdminGate[Zero-Trust 2FA Admin Gate]
    RateLimit --> Webhooks[Payment Webhooks Wompi and Mercado Pago]
    
    AdminGate --> Step1[Step 1 Scrypt Password Verification]
    Step1 --> Step2[Step 2 RFC 6238 TOTP Anti-Replay and AES-256-GCM]
    Step2 --> SessionCookie[Signed HttpOnly Session Cookie with UA Hash and JTI]
    SessionCookie --> RBAC[Effective Role and Warehouse Scope Enforcement]
    
    Webhooks --> SigVerify[Constant-Time Signature and Timestamp Verification]
    SigVerify --> Idempotency[Idempotency Key and Cross-Order Binding Guard]
    
    PublicRoutes --> AcidTx[PostgreSQL ACID Transaction Coordinator]
    RBAC --> AcidTx
    Idempotency --> AcidTx
```

---

## 3. Verified Security Controls Currently in Place

| Domain | Verified Control | Implementation Reference | Status |
| :--- | :--- | :--- | :--- |
| **Password & TOTP Cryptography at Rest** | Passwords hashed with random-salted `scrypt` ([`hashPasswordScrypt`](lib/commerce/auth.ts:402)); TOTP secrets encrypted at rest with `AES-256-GCM` ([`encryptTotpSecretAtRest`](lib/commerce/auth.ts:455)); recovery codes hashed with `scrypt` ([`hashRecoveryCode`](lib/commerce/auth.ts:616)). | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:398) | **PASS** |
| **2FA TOTP Anti-Replay & Pre-Login Protection** | TOTP step replay blocked via `lastUsedTotpStep` ([`verifyTotpCodeWithReplayProtection`](lib/commerce/auth.ts:560)); pre-login TOTP overwrite blocked once `totpConfirmed` is true ([`prepareOrConfirmStaffTotpEnrollment`](lib/commerce/engine.ts:8003)). | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:560), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:8040) | **PASS** |
| **Session Binding & Instant Revocation** | `quavite_admin_session` cookie is `httpOnly`, HMAC-SHA256 signed, bound to User-Agent hash ([`computeUserAgentHash`](lib/commerce/auth.ts:157)), and checked against `revokedSessionIds` and `credentialVersion` on every request ([`validateActiveStaffSession`](lib/commerce/auth.ts:1322)). | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1322) | **PASS** |
| **Compromised Key Denylist** | Historical public signing keys from git history are explicitly denylisted by SHA-256 digest ([`isCompromisedSigningKey`](lib/commerce/auth.ts:26)). | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:18) | **PASS** |
| **Payment Integrity & Cross-Order Binding** | Server-side calculation of prices/shipping ([`createCheckoutOrder`](lib/commerce/engine.ts:1842)); prevents reusing an external transaction ID across orders ([`confirmOrderPaymentInternal`](lib/commerce/engine.ts:2619)); caps gateway refunds to net online paid amount ([`getMaxGatewayRefundableAmountCop`](lib/commerce/engine.ts:4522)). | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:2619), [`lib/commerce/payments.ts`](lib/commerce/payments.ts:829) | **PASS** |
| **Parameterized SQL & DB Error Redaction** | All PostgreSQL queries in [`syncRelationalTablesInTx`](lib/commerce/postgres.ts:776) use parameterized `$1..$n` placeholders; connection strings/passwords are redacted from errors ([`sanitizeDatabaseError`](lib/commerce/postgres.ts:79)). | [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:79) | **PASS** |
| **SMTP CRLF & CSV Formula Injection** | SMTP headers sanitized against `\r\n\0<>` ([`sendViaDirectTlsSmtp`](lib/commerce/email.ts:46)); CSV exports neutralized against `=+\-@\t\r` ([`sanitizeCsvCell`](lib/commerce/engine.ts:1243)). | [`lib/commerce/email.ts`](lib/commerce/email.ts:46), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1243) | **PASS** |

---

## 4. Residual Vulnerabilities & Security Gaps Discovered (To Remediate for 100% Hardening)

### FINDING-01 (HIGH): Production Fallback to Hardcoded Default Credentials & Predictable Secrets When Environment Variables Are Missing
- **Location:**
  - [`getCustomerTokenSecret()`](lib/commerce/auth.ts:70) falls back to `NON_PROD_FALLBACK_TRACKING_SECRET` (a deterministic hash of `process.cwd()`, which is predictable in container/serverless environments like `/var/task` or `/app`) even when `NODE_ENV === "production"`.
  - [`verifyAdminLoginCredentials()`](lib/commerce/auth.ts:692), [`verifyAdminPasswordStep1Action()`](app/actions/commerce.ts:486), and [`completeAdminStep2TotpLoginAction()`](app/actions/commerce.ts:619) fall back to hardcoded `DEFAULT_DEV_PASS` (`"QuaviteAdmin2026!"`) and `DEFAULT_DEV_PIN` (`"202600"`) if a staff account has no custom password in the DB and `ADMIN_MASTER_PASSWORD` is unset.
  - [`getWompiIntegritySecret()`](lib/commerce/payments.ts:87) and [`getWompiEventsSecret()`](lib/commerce/payments.ts:93) fall back to hardcoded `"test_integrity_quavite_colombia_2026"` and `"test_events_quavite_colombia_2026"` when the environment variables are unset.
- **Impact:** If a production deployment is missing `TRACKING_TOKEN_SECRET`, `ADMIN_MASTER_PASSWORD`, or `WOMPI_EVENTS_SECRET`, an attacker could forge customer tracking/unsubscribe/recovery tokens, authenticate to un-enrolled seed accounts using the default password, or forge webhook signatures in non-production-flagged environments.
- **Remediation:**
  1. In [`getCustomerTokenSecret()`](lib/commerce/auth.ts:70), derive from the environment anchor (`DATABASE_URL` / `ADMIN_SESSION_SECRET`) with a distinct domain separator (`videcol-prod-customer-token-v2:`) or fail closed in production.
  2. Disable fallback to `DEFAULT_DEV_PASS` (`"QuaviteAdmin2026!"`) and `DEFAULT_DEV_PIN` (`"202600"`) when `process.env.NODE_ENV === "production"` or `process.env.VERCEL === "1"`.
  3. In [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:729), reject webhooks if `inspectWompiConfiguration().environment === "PRODUCTION"` and `process.env.WOMPI_EVENTS_SECRET` is not explicitly configured.

### FINDING-02 (HIGH): Custom Role RBAC Bypass in Legacy Admin Server Actions
- **Location:** [`app/actions/commerce.ts`](app/actions/commerce.ts:1535) (`adminAdjustInventoryAction`, `adminCreateProductAction`, `adminUpdateProductAction`, `adminDeleteProductAction`, `adminCreateTransferAction`, `adminReceiveTransferAction`, `adminCreatePurchaseOrderAction`, `adminReceivePurchaseOrderAction`, `adminCreateShipmentAction`, `adminCreateDiscountAction`, `adminDeleteDiscountAction`, `adminUpdateOrderFulfillmentAction`, `adminModerateReviewAction`).
- **Mechanics:** These actions call [`assertPermission(session, "...")`](lib/commerce/auth.ts:911) directly instead of [`assertEffectiveModuleAction(session, customRoles, ...)`](lib/commerce/auth.ts:1220). When a staff member has an underlying `baseRole` (e.g., `INVENTORY_MANAGER` or `ADMIN`) but is assigned a more restrictive `customRoleId` (e.g., view-only or restricted to specific warehouses in `customRole.allowedWarehouseIds`), `assertPermission()` checks only `session.role` and ignores the active `CustomRoleDefinition`.
- **Impact:** A staff account restricted via a Custom Role could still invoke server actions permitted by their underlying `baseRole` or outside their `customRole.allowedWarehouseIds`.
- **Remediation:** Enforce [`assertEffectiveModuleAction()`](lib/commerce/auth.ts:1220) (or validate against `resolveEffectiveRolePermissions(session, customRoles)`) across all administrative server actions in [`app/actions/commerce.ts`](app/actions/commerce.ts:1517).

### FINDING-03 (MEDIUM): Non-Constant-Time `===` Short-Circuit Before `verifyTrackingToken()`
- **Location:**
  - [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:99)
  - [`lookupPublicOrderTracking()`](lib/commerce/engine.ts:4433)
  - [`evaluateShippingLabelEligibility()`](lib/commerce/engine.ts:9134)
- **Mechanics:** Expressions such as `providedToken === order.trackingToken || verifyTrackingToken(...)` perform a standard JavaScript `===` string comparison against `order.trackingToken` *before* calling `verifyTrackingToken()`.
- **Impact:** Short-circuiting with `===` leaks byte-by-byte timing differences on `order.trackingToken`, undermining `crypto.timingSafeEqual`.
- **Remediation:** Add a constant-time token comparison helper [`verifyOrderTrackingTokenMatch()`](lib/commerce/auth.ts:1415) that uses `crypto.timingSafeEqual` for both stored `order.trackingToken` and HMAC recomputation, and replace all `=== order.trackingToken` checks.

### FINDING-04 (MEDIUM): Mercado Pago Webhook Signature Bypass on Non-Payment Topics, Synthetic ID `"123456"` in Production, & Missing Timestamp Freshness Window
- **Location:** [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:16) and [`lib/commerce/payments.ts`](lib/commerce/payments.ts:729).
- **Mechanics:**
  1. In [`verifyMercadoPagoSignature()`](app/api/v1/webhooks/payments/route.ts:22), `if (input.dataId === "123456") return { valid: true };` is allowed unconditionally, and non-payment topics (lines 267-297) are logged to `webhookEvents` with `signatureValid: true` without verifying `x-signature`.
  2. Neither [`verifyMercadoPagoSignature()`](app/api/v1/webhooks/payments/route.ts:44) (`ts`) nor [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:739) (`payload.timestamp`) enforces a timestamp freshness window in production.
- **Impact:** Unauthenticated callers can pollute the `webhookEvents` audit table with forged non-payment or `"123456"` events, and captured valid webhook payloads do not expire by timestamp.
- **Remediation:**
  1. Verify `x-signature` for non-payment Mercado Pago topics when `MERCADOPAGO_WEBHOOK_SECRET` is configured, and record `signatureValid` accurately when `dataId === "123456"`.
  2. Enforce a configurable timestamp tolerance window in production when `WOMPI_WEBHOOK_MAX_AGE_SECONDS` / `MERCADOPAGO_WEBHOOK_MAX_AGE_SECONDS` is set.

### FINDING-05 (MEDIUM): Stored XSS / Script Injection Surface via Unsanitized Review Import, SVG Data URIs, and Unescaped JSON-LD `<script>` Tags
- **Location:**
  - [`importAuthenticCustomerReviews()`](lib/commerce/engine.ts:7273) stores `item.title`, `item.comment`, `item.customerDisplayName`, `item.city`, and `item.photoUrl` without calling `escapeHtmlText()` or `validateSafeImageUrlOrDataUri()`.
  - [`validateSafeImageUrlOrDataUri()`](lib/commerce/engine.ts:1249) permits `data:image/svg+xml;base64,...` on public customer review photo submissions (`submitAuthenticCustomerReview`), which can embed executable `<script>` inside SVG documents.
  - [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:158), [`app/products/page.tsx`](app/products/page.tsx:74), [`app/collections/[handle]/page.tsx`](app/collections/[handle]/page.tsx:79), and [`app/layout.tsx`](app/layout.tsx:82) inject raw `JSON.stringify(...)` into `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(...) }} />` without escaping `<` as `\u003c`.
- **Impact:** A crafted `</script><script>...` payload in a product title or imported review could break out of the `<script type="application/ld+json">` block and execute arbitrary JavaScript in the visitor's browser.
- **Remediation:**
  1. Escape `<` as `\u003c` in all JSON-LD `dangerouslySetInnerHTML` blocks.
  2. Apply `escapeHtmlText()` and `validateSafeImageUrlOrDataUri()` to all fields in [`importAuthenticCustomerReviews()`](lib/commerce/engine.ts:7313) and [` updateCatalogProductAndVariant()`](lib/commerce/engine.ts:5731).
  3. Block `image/svg+xml` data URIs in public customer review photo uploads (allow only raster formats `png|jpeg|jpg|webp|gif`, or validate that SVG data URIs contain no `<script` or `on*=` event handlers).

### FINDING-06 (MEDIUM): Rate-Limiting Gaps & `X-Forwarded-For` Spoofing on Public Endpoints
- **Location:**
  - [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:125), [`app/api/v1/checkout/mercadopago/route.ts`](app/api/v1/checkout/mercadopago/route.ts:18), and [`app/actions/contact.ts`](app/actions/contact.ts:33) extract client IP from `x-forwarded-for` first instead of prioritizing platform-verified headers (`x-vercel-forwarded-for`, `x-real-ip`) as done in [`getClientIpAndHost()`](app/actions/commerce.ts:156).
  - [`app/api/v1/cart/recover/route.ts`](app/api/v1/cart/recover/route.ts:12), [`app/api/v1/cart/unsubscribe/route.ts`](app/api/v1/cart/unsubscribe/route.ts:7), [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:32), and [`trackStorefrontTelemetryAction()`](app/actions/commerce.ts:3022) lack per-IP rate limiting (`checkEndpointRateLimit`).
- **Impact:** An attacker can bypass IP rate limits on `/api/v1/checkout/mercadopago` and `submitB2BInquiryAction` by spoofing `X-Forwarded-For`, or flood telemetry/cart-recovery endpoints.
- **Remediation:**
  1. Standardize trusted IP extraction (`x-vercel-forwarded-for` -> `x-real-ip` -> `x-forwarded-for`) across all API routes and server actions.
  2. Add `checkEndpointRateLimit` to `/api/v1/cart/recover`, `/api/v1/cart/unsubscribe`, `/api/v1/shipments/[id]/label`, and `trackStorefrontTelemetryAction`.

### FINDING-07 (LOW / DEFENSE-IN-DEPTH): Weak `Math.random()` Cart Session Cookie ID & Incomplete CSP Directives
- **Location:**
  - [`getOrCreateCartSessionCookieId()`](app/actions/commerce.ts:1195) uses `Math.random().toString(36)` instead of CSPRNG `crypto.randomUUID()`.
  - [`next.config.ts`](next.config.ts:80) `Content-Security-Policy` omits `default-src 'self'`, `script-src`, `style-src`, `img-src`, `font-src`, and `connect-src`.
- **Impact:** Predictable `quavite_cart_session_id` values could allow session collisions on active carts (`upsertPersistentCartSession` matches by `sessionId`), and a partial CSP does not restrict third-party script or connection origins.
- **Remediation:**
  1. Replace `Math.random()` in [`getOrCreateCartSessionCookieId()`](app/actions/commerce.ts:1195) with `crypto.randomUUID()`.
  2. Expand `Content-Security-Policy` in [`next.config.ts`](next.config.ts:80) with explicit `default-src`, `script-src`, `style-src`, `img-src`, `font-src`, `connect-src`, and `frame-ancestors` directives compatible with Next.js, Wompi, and Mercado Pago.

---

## 5. Actionable Remediation Plan

1. **Harden Secrets, Production Defaults, & Constant-Time Token Verification (`lib/commerce/auth.ts`, `lib/commerce/payments.ts`, `lib/commerce/engine.ts`, `app/api/v1/shipments/[id]/label/route.ts`)**
   - Strengthen [`getCustomerTokenSecret()`](lib/commerce/auth.ts:70) with environment anchor derivation.
   - Block fallback to `DEFAULT_DEV_PASS` and `DEFAULT_DEV_PIN` when `NODE_ENV === "production"`.
   - Replace all `=== order.trackingToken` comparisons with a constant-time helper [`verifyOrderTrackingTokenMatch()`](lib/commerce/auth.ts:1415).
2. **Enforce Custom Role RBAC & Warehouse Scope Across All Admin Server Actions (`app/actions/commerce.ts`)**
   - Upgrade legacy `assertPermission()` calls in [`app/actions/commerce.ts`](app/actions/commerce.ts:1517) to validate against `assertEffectiveModuleAction()` / `resolveEffectiveRolePermissions()` so custom roles and warehouse restrictions are strictly enforced on every mutation.
3. **Harden Payment Webhooks, Rate Limiting, & Trusted Client IP Extraction (`app/api/v1/webhooks/payments/route.ts`, `app/api/v1/checkout/mercadopago/route.ts`, `app/api/v1/cart/recover/route.ts`, `app/api/v1/cart/unsubscribe/route.ts`, `app/api/v1/shipments/[id]/label/route.ts`, `app/actions/contact.ts`, `app/actions/commerce.ts`)**
   - Unify trusted IP extraction (`x-vercel-forwarded-for` -> `x-real-ip` -> `x-forwarded-for`).
   - Add per-IP rate limiting to `/api/v1/cart/recover`, `/api/v1/cart/unsubscribe`, `/api/v1/shipments/[id]/label`, and `trackStorefrontTelemetryAction`.
   - Harden Mercado Pago webhook verification on non-payment topics and production synthetic IDs.
   - Replace `Math.random()` in `getOrCreateCartSessionCookieId` with `crypto.randomUUID()`.
4. **Eliminate Stored/Reflected XSS Surfaces & Harden Content-Security-Policy (`lib/commerce/engine.ts`, `app/products/[handle]/page.tsx`, `app/products/page.tsx`, `app/collections/[handle]/page.tsx`, `app/layout.tsx`, `next.config.ts`)**
   - Sanitize all fields in `importAuthenticCustomerReviews` and `updateCatalogProductAndVariant`, and inspect/block executable SVG data URIs.
   - Escape `<` as `\u003c` in all JSON-LD `<script type="application/ld+json">` blocks.
   - Expand `Content-Security-Policy` directives in [`next.config.ts`](next.config.ts:80).
5. **Run Full Verification & Regression Test Suite**
   - Execute `npm test` and `npm run build` to verify zero regressions and 100% security compliance.
