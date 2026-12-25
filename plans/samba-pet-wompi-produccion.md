# Samba Pet — Wompi Production Credentials Preparation Plan

## 1. Objective

Prepare the Samba Pet e-commerce platform with its official Wompi Colombia production public key (`pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH`) and live-payment authorization pre-enabled so live COP transactions activate immediately upon pasting the Integrity Secret ([`WOMPI_INTEGRITY_SECRET`](.env.example:67)) and Events Secret ([`WOMPI_EVENTS_SECRET`](.env.example:68)) either in [`.env.local`](.env.local), in the `/admin` Wompi panel ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:3651)), or in hosting production environment variables.

## 2. Architecture & Payment Flow

```mermaid
flowchart LR
  EnvLocal[Archivo .env.local gitignored] --> Inspect[inspectWompiConfiguration en payments.ts]
  AdminPanel[Panel Admin Pagos Wompi] --> SaveAction[adminSaveWompiCredentialsAction]
  SaveAction --> EnvLocal
  Inspect --> Checkout[createPaymentGatewaySession Web Checkout COP]
  Checkout --> WompiGateway[Pasarela Oficial checkout.wompi.co]
  WompiGateway --> Webhook[POST /api/v1/webhooks/payments]
  Webhook --> VerifySig[verifyWompiWebhookSignature con WOMPI_EVENTS_SECRET]
  WompiGateway --> ReturnTrack[Retorno /rastrear verificacion API Wompi]
```

## 3. Implementation Steps

1. **Local Secrets File ([`.env.local`](.env.local), protected by [`.gitignore`](.gitignore:34)):**
   - Pre-configure [`WOMPI_ENVIRONMENT`](.env.example:60) as `production` and [`WOMPI_LIVE_PAYMENTS_AUTHORIZED`](.env.example:62) as `true`.
   - Set [`NEXT_PUBLIC_WOMPI_PUBLIC_KEY`](.env.example:64) and [`WOMPI_PUBLIC_KEY`](.env.example:65) to `pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH`.
   - Provide clean, empty assignment slots for [`WOMPI_INTEGRITY_SECRET`](.env.example:67) (`prod_integrity_...`), [`WOMPI_EVENTS_SECRET`](.env.example:68) (`prod_events_...`), and optional [`WOMPI_PRIVATE_KEY`](.env.example:66) (`prv_prod_...`) so [`inspectWompiConfiguration()`](lib/commerce/payments.ts:103) preserves `isolationValid: true` before and after pasting.
2. **Admin Panel Wompi Setup ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:363)):**
   - Replace the legacy hardcoded public key in [`wompiPubInput`](components/admin/EnterpriseAdminClient.tsx:363) with Samba Pet's `pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH` (hydrating from [`NEXT_PUBLIC_WOMPI_PUBLIC_KEY`](.env.example:64) when present).
   - Clarify in the Wompi credentials card ([`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:3576)) that Public Key, Integrity Secret, and Events Secret are the 3 required keys for Web Checkout + Webhook verification, while Private Key is optional for back-office reference lookup.
3. **Local Persistence from `/admin` ([`app/actions/commerce.ts`](app/actions/commerce.ts:2758)):**
   - Enhance [`adminSaveWompiCredentialsAction()`](app/actions/commerce.ts:2758) in local non-production/non-Vercel environments so saving Integrity and Events secrets from `/admin` safely upserts them into [`.env.local`](.env.local) in addition to updating runtime memory and authorizing live payments.
4. **3-Key Production Readiness & Test Suite Isolation ([`lib/commerce/payments.ts`](lib/commerce/payments.ts:205), [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:19)):**
   - Update [`readyForLiveProduction`](lib/commerce/payments.ts:205) so Web Checkout + Signed Webhooks report ready when Public Key + Integrity Secret + Events Secret + Live Authorization are active (without blocking on optional [`WOMPI_PRIVATE_KEY`](.env.example:66)).
   - Guard [`ensureEnvLocalLoaded()`](lib/commerce/postgres.ts:19) during `node:test` runs (`process.env.NODE_TEST_CONTEXT`) so live Wompi credentials in [`.env.local`](.env.local) never leak into automated sandbox test suites ([`tests/samba-pet-e2e.test.mts`](tests/samba-pet-e2e.test.mts:545)).
5. **Templates & Launch Documentation ([`.env.example`](.env.example:57), [`production-checklist.md`](production-checklist.md:36), [`auditoria-samba-pet.md`](auditoria-samba-pet.md:89)):**
   - Update templates and launch instructions with Samba Pet's public key `pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH` and the Wompi Events webhook URL `/api/v1/webhooks/payments`.
6. **Verification:**
   - Run `npm test` and `npx tsc --noEmit`, plus verify [`inspectWompiConfiguration()`](lib/commerce/payments.ts:103) transitions cleanly to `readyForLiveProduction: true` once `prod_integrity_...` and `prod_events_...` are provided.
