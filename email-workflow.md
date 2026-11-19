# Abandoned Cart Recovery & Transactional Email Workflow

## 1. Architecture Overview

The abandoned-cart recovery system in [`lib/commerce/abandoned-carts.ts`](lib/commerce/abandoned-carts.ts:1) and [`lib/commerce/email.ts`](lib/commerce/email.ts:1) persists customer and guest checkout carts, detects abandonment after configurable inactivity, and dispatches a 3-stage personalized email sequence with cryptographic cart restoration and unsubscribe compliance.

---

## 2. Recovery Lifecycle & Configurable Sequence

```mermaid
flowchart LR
  ACT[Active Checkout Cart] -->|Inactivity >= 30m| ABD[Abandoned Cart Detected]
  ABD -->|+1 Hour| E1[Reminder #1 Sent]
  E1 -->|+24 Hours| E2[Reminder #2 Sent]
  E2 -->|+72 Hours| E3[Final Reminder #3 Sent]
  E1 -->|Click HMAC Token Link| REC[Cart Restored /cart?recover=TOKEN]
  E2 -->|Click HMAC Token Link| REC
  E3 -->|Click HMAC Token Link| REC
  REC -->|Payment APPROVED| CONV[Converted Order & Pending Reminders Cancelled]
```

1. **Cart Persistence**:
   - As soon as a customer enters a valid email in [`app/checkout/page.tsx`](app/checkout/page.tsx:95) (or via [`upsertPersistentCartSession()`](lib/commerce/abandoned-carts.ts:36)), the cart items, quantities, COP prices, marketing consent flag, and an HMAC-SHA256 `recoveryToken` ([`signCartRecoveryToken()`](lib/commerce/email.ts:62)) are persisted in `db.abandonedCarts`.
2. **Abandonment Detection & 3-Stage Scheduling**:
   - [`evaluateAndProcessAbandonedCarts()`](lib/commerce/abandoned-carts.ts:328) checks active carts against `inactivityThresholdMinutes` (default `30` minutes).
   - Eligible carts (with `marketingConsent === true` and `unsubscribed === false`) are scheduled for:
     - **Stage 1**: `firstReminderHours` (default `1` hour after last activity)
     - **Stage 2**: `secondReminderHours` (default `24` hours after last activity)
     - **Stage 3**: `finalReminderHours` (default `72` hours after last activity)
3. **Delivery, Retries & Idempotency**:
   - [`sendTransactionalEmail()`](lib/commerce/email.ts:218) dispatches emails via Resend (`RESEND_API_KEY`), SendGrid (`SENDGRID_API_KEY`), or the deterministic transactional outbox ledger.
   - Each stage uses a deterministic idempotency key (`cart-rec-<cartId>-stage-<1|2|3>`) so duplicate reminders are never sent. Failed deliveries retry up to `maxRetries` (default `3`).
4. **Secure Cart Restoration**:
   - Clicking the recovery link (`/cart?recover=<token>` or `GET /api/v1/cart/recover?token=<token>`) verifies the HMAC signature via [`restoreAbandonedCartByToken()`](lib/commerce/abandoned-carts.ts:194), repopulates the shopping cart cookie, and marks the cart `RECOVERED`.
5. **Immediate Cancellation on Purchase**:
   - When an order payment is confirmed ([`markAbandonedCartConvertedInTx()`](lib/commerce/abandoned-carts.ts:144)), all pending `SCHEDULED` reminders are immediately marked `CANCELLED`, the cart transitions to `CONVERTED`, and `recoveredRevenueCop` is credited.
6. **Unsubscribe Compliance**:
   - Clicking `/api/v1/cart/unsubscribe?email=...&token=...` verifies the HMAC unsubscribe token ([`verifyUnsubscribeToken()`](lib/commerce/email.ts:49)), adds the address to `db.unsubscribedEmails`, and cancels all pending reminders.
