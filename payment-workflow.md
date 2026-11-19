# Wompi Payment Gateway & Transaction Lifecycle Workflow

## 1. Overview

The payment subsystem in [`lib/commerce/payments.ts`](lib/commerce/payments.ts:1), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1411), and [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:1) implements Wompi Colombia's official specification for COP transactions (`PSE`, `Nequi`, `Botón Bancolombia`, `Credit/Debit Cards`).

---

## 2. Transaction State Machine

```mermaid
stateDiagram-v2
  [*] --> CREATED: createCheckoutOrder()
  CREATED --> PENDING: Reserve Stock (30m TTL)
  PENDING --> APPROVED: Verified Wompi Webhook / Reconciliation
  PENDING --> DECLINED: Bank Rejection / Error
  PENDING --> EXPIRED: Session Timeout / Voided
  APPROVED --> REFUNDED: Full RMA Refund
  APPROVED --> PARTIALLY_REFUNDED: Partial RMA Refund
```

- **`CREATED → PENDING`**:
  - Calculates authoritative total on the server (`amountInCents = Math.round(order.total * 100)`).
  - Generates an unpredictable cryptographic reference (`WMP-2026-<12-HEX-CHARS>`) via [`generateUnpredictablePaymentReference()`](lib/commerce/payments.ts:56).
  - Computes the Wompi SHA-256 Integrity Signature:
    `SHA256("<Referencia><MontoEnCentavos><Moneda><SecretoIntegridad>")` via [`computeWompiIntegritySignature()`](lib/commerce/payments.ts:76).
  - Atomically reserves inventory (`available -= qty`, `reserved += qty`) for 30 minutes.
- **`PENDING → APPROVED`**:
  - Triggered only after server-side signature verification and parameter validation (`amountInCents`, `currency === "COP"`, `reference === order.paymentTransactionRef`).
  - Converts reserved stock to committed stock (`reserved -= qty`, `committed += qty`), logs `SALE_COMMIT` movement, marks order `paid` / `APPROVED`, and cancels pending abandoned-cart reminders.
- **`PENDING → DECLINED` / `EXPIRED`**:
  - Releases reserved stock back to available (`reserved -= qty`, `available += qty`), logs `RESERVATION_RELEASE`, and marks payment `DECLINED` or `EXPIRED`.

---

## 3. Authenticated Wompi Webhook Verification

[`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:144) validates incoming `POST /api/v1/webhooks/payments` requests:

1. Extracts the property paths listed in `payload.signature.properties` (e.g. `["transaction.id", "transaction.status", "transaction.amount_in_cents"]`) from `payload.data`.
2. Concatenates the resolved property values in order, followed by `payload.timestamp` and `WOMPI_EVENTS_SECRET`.
3. Computes the SHA-256 hex digest and compares it against `x-event-checksum` / `payload.signature.checksum` using `crypto.timingSafeEqual`.
4. Logs every webhook delivery in `db.webhookEvents` ([`recordWebhookEventLog`](lib/commerce/engine.ts:1822)) and enforces idempotency via `db.processedIdempotencyKeys`.
