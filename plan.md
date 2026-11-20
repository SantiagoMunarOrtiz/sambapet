# Production Readiness Audit & Implementation Plan — Quavite Enterprise E-Commerce (Colombia · COP)

## 1. Current Architecture & Audit Findings

### 1.1 Frontend & Backend Architecture
- **Framework**: Next.js 16.4.6 (App Router, Server Actions, Route Handlers), React 19.3, TypeScript 5, Tailwind CSS v4 (`@tailwindcss/turbopack`), GSAP 3.15.
- **Storefront**: Product catalog, product detail pages ([`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:1)), slide-over cart drawer ([`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:1)), native Colombian checkout ([`app/checkout/page.tsx`](app/checkout/page.tsx:1)), payment gateway ([`app/checkout/pasarela/page.tsx`](app/checkout/pasarela/page.tsx:1)), and cryptographic order tracking ([`app/rastrear/page.tsx`](app/rastrear/page.tsx:1)).
- **Persistence Layer**:
  - Relational schema defined in [`prisma/schema.prisma`](prisma/schema.prisma:1) for PostgreSQL.
  - Transactional runtime engine in [`lib/commerce/db.ts`](lib/commerce/db.ts:20) (`TransactionalCommerceDB`) providing mutex-serialized ACID transactions, deep-clone rollback on error, Outbox event emission ([`lib/commerce/events.ts`](lib/commerce/events.ts:1)), and atomic write-rename persistence.

---

## 2. Official Wompi Colombia Production Architecture & Requirements

### 2.1 Environment Isolation (`PRODUCTION` vs `SANDBOX`)
- **Production Environment (`WOMPI_ENVIRONMENT=production`)**:
  - REST API Base URL: `https://production.wompi.co/v1`
  - Web Checkout URL: `https://checkout.wompi.co/p/`
  - Widget Script: `https://checkout.wompi.co/widget.js`
  - Key Validation Rules:
    - `NEXT_PUBLIC_WOMPI_PUBLIC_KEY` / `WOMPI_PUBLIC_KEY` MUST start with `pub_prod_`
    - `WOMPI_PRIVATE_KEY` MUST start with `prv_prod_`
    - `WOMPI_INTEGRITY_SECRET` MUST start with `prod_integrity_`
    - `WOMPI_EVENTS_SECRET` MUST start with `prod_events_`
    - **Explicit Merchant Authorization Gate**: Requires `WOMPI_LIVE_PAYMENTS_AUTHORIZED=true` (or explicit merchant authorization recorded in the Admin Dashboard Audit Log) before live real-money transactions are permitted.
    - **Zero Simulation Guarantee**: Simulated payment actions (`executeSandboxWompiTransactionAction`) are strictly blocked (`403 Forbidden`) when `WOMPI_ENVIRONMENT=production`.
- **Sandbox Environment (`WOMPI_ENVIRONMENT=sandbox`)**:
  - REST API Base URL: `https://sandbox.wompi.co/v1`
  - Web Checkout URL: `https://checkout.wompi.co/p/`
  - Key Validation Rules:
    - Keys MUST use `pub_test_`, `prv_test_`, `test_integrity_`, `test_events_` prefixes. Production keys (`pub_prod_` / `prv_prod_`) are rejected in Sandbox mode to prevent accidental real charges.

### 2.2 Official Wompi Payment & Verification Flow
```mermaid
sequenceDiagram
  participant C as Customer Browser
  participant S as Quavite Server (Next.js)
  participant W as Wompi Production API (production.wompi.co/v1)
  participant WH as Webhook /api/v1/webhooks/payments

  C->>S: submitCheckoutOrderAction (COP items, customer data)
  S->>S: Reserve stock (30m TTL), create Order + PaymentTransaction (PENDING)
  S->>S: Compute SHA-256 Integrity Signature (reference + amountInCents + COP + secret)
  S-->>C: Redirect to https://checkout.wompi.co/p/?public-key=pub_prod_...&signature:integrity=...
  C->>W: Customer pays in COP (PSE / Nequi / Bancolombia / Card)
  W->>WH: POST transaction.updated (x-event-checksum SHA-256)
  WH->>S: Verify SHA-256 event checksum + query GET /v1/transactions/{id}
  W-->>C: Redirect to /rastrear?orden=ORD-...&token=...&id={wompi_tx_id}
  C->>S: Load /rastrear with ?id={wompi_tx_id}
  S->>W: Authenticated GET /v1/transactions/{wompi_tx_id} (Bearer prv_prod_...)
  W-->>S: Authoritative transaction JSON (APPROVED / DECLINED / VOIDED / ERROR)
  S->>S: Validate amount_in_cents, currency=COP, reference, merchant ownership
  S->>S: Commit stock once, mark Order PAID, cancel abandoned cart, send Confirmation Email
```

### 2.3 Settlement & Bank Disbursement Tracking
- Wompi collects funds into the merchant's verified Wompi account and disburses net proceeds to the merchant's registered Colombian bank account according to the merchant's Wompi settlement schedule (daily/weekly or immediate Bancolombia transfer).
- Note on Wompi API capabilities: Wompi's public/private `/v1/transactions/{id}` endpoint provides `status`, `amount_in_cents`, `currency`, `payment_method_type`, `payment_method`, `finalized_at`, and `merchant` data, while bank payout disbursements are managed in the official Wompi Merchant Portal (`comercios.wompi.co`).
- Therefore, the Admin Dashboard's **Payment Monitoring & Settlement Tracking** view displays:
  - Real-time Wompi transaction status (`PENDING`, `APPROVED`, `DECLINED`, `VOIDED`, `ERROR`) and `finalized_at` timestamp fetched from Wompi's API.
  - Verified Merchant Account info (`GET /v1/merchants/{public_key}`).
  - Settlement tracking state (`PENDING_APPROVAL` → `AWAITING_WOMPI_PAYOUT` → `SETTLED_TO_MERCHANT_BANK`) with reconciliation controls to record bank payout references from `comercios.wompi.co`.

---

## 3. Implementation Phases & Verification Tracker

- [x] **Phase 1**: Project Audit & Comprehensive [`plan.md`](plan.md:1).
- [x] **Phase 2**: Official Wompi Production & Sandbox REST API Client ([`lib/commerce/payments.ts`](lib/commerce/payments.ts:1)):
  - Environment isolation validator (`inspectWompiConfiguration`, rejecting mixed test/prod keys).
  - Explicit merchant authorization gate (`WOMPI_LIVE_PAYMENTS_AUTHORIZED` + Admin authorization toggle).
  - Live Merchant Account verification (`fetchWompiMerchantAccount`: `GET /v1/merchants/{publicKey}`).
  - Live Transaction verification & reconciliation (`fetchWompiTransactionById`: `GET /v1/transactions/{id}` and `fetchWompiTransactionsByReference`: `GET /v1/transactions?reference={ref}`).
  - Strict block on simulated payments in production mode.
- [x] **Phase 3**: Return-URL Server Verification & Real Transactional Order Confirmation Emails:
  - When Wompi redirects back to `/rastrear?orden=...&token=...&id=<wompi_tx_id>`, automatically verify `<wompi_tx_id>` against Wompi's REST API on the server and synchronize order/inventory status.
  - Send real HTML & plaintext Order Confirmation Email ([`sendOrderConfirmationEmail`](lib/commerce/email.ts:294)) upon `APPROVED` payment.
- [x] **Phase 4**: Admin Dashboard Wompi Production Status, API Reconciliation & Settlement Tracking ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:860)):
  - Display live Wompi Environment badge (`PRODUCTION` vs `SANDBOX`), key validation checklist, and explicit Merchant Live Payment Authorization control.
  - Add **"Consultar API Oficial Wompi"** button to reconcile transactions directly against `production.wompi.co/v1` / `sandbox.wompi.co/v1` and track bank settlement/disbursement status.
- [x] **Phase 5**: Automated Sandbox Tests & Production Readiness Verification ([`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1)):
  - Test environment isolation (rejecting test keys in production and prod keys in sandbox).
  - Test explicit merchant authorization gate (blocking live payments unless authorized).
  - Test blocking simulated approvals in production mode.
  - Test authoritative Wompi REST API verification, webhook checksum validation, order confirmation email dispatch, and settlement status tracking.
- [x] **Phase 6**: Dual Business Line (`WATER_FILTERS` & `ECOLOGICAL_PRODUCTS`), VIDECOL Branding (`logo-videcol.png`), Content Isolation, Dedicated `"Reseñas"` (`/resenas`), Redesigned `"Ser Distribuidores"` (`/distribuidores`, replacing `"Contacto B2B"`), Mobile Checkout Redesign, Free Shipping on Prepaid Orders, and Cash on Delivery Rejected-Order Controls (Coordinadora):
  - **Navigation & Dedicated Views**:
    - Remove `"Contacto B2B"` / `"Contactos"` and maintain two separate routes in navigation:
      - **`"Reseñas"` (`/resenas`)**: Dedicated solely to authentic customer reviews (`commerceDb.reviews`), supporting water filters, replacement cartridges, compostable bags, and ecological products, with verified purchase validation against real orders (`db.orders`) and Admin moderation/import.
      - **`"Ser Distribuidores"` (`/distribuidores`)**: Redesigned high-conversion distributor program page & section for becoming an authorized VIDECOL distributor across both business lines.
  - **Strict Content Isolation**: Filter views show only filters/cartridges; ecological views show only ecological products; bag views show only bags, descriptions, stock, and reviews; product detail pages load product-specific technical accordions, same-line related products, and DB-calculated review counts.
  - **Free Shipping & COD Controls**: **Todo envío que no sea Contra Entrega es GRATIS (`$0 COP` / `"Envío gratis"`)** para cualquier método de pago distinto a Contra Entrega (`WOMPI`, `MERCADO_PAGO`, `MANUAL_TRANSFER`, conservando `internalCarrierCostCop` internamente y preservando `$0 COP` al crear la guía en `createShipmentForOrder`), cotización explícita de envío únicamente para Contra Entrega, opción de anticipo de envío (`"Paga el envío ahora y los productos al recibir"`, `COD_SHIPPING_PREPAID`), validación de historial de entregas del cliente (`UNKNOWN_HISTORY` para clientes nuevos) y seguimiento de 12 estados de entrega y liquidación de transportadora.

