# Production Readiness & Launch Checklist — Quavite Colombia

## 1. Final Verification Checklist

- [x] **Wompi Payment Scenarios**: `CREATED → PENDING → APPROVED`, `DECLINED`, and `EXPIRED` transitions verified with official SHA-256 event checksums.
- [x] **Webhook Idempotency**: Duplicate payment callbacks are safely ignored and never duplicate orders or double-deduct stock.
- [x] **Exact Inventory Synchronization**: Confirmed sales deduct exact quantities once (`150 → 149` for 1 unit, `-3` for 3 units, plus BOM bundle components), while failed/expired payments release reserved stock.
- [x] **Abandoned Cart Recovery**: 1h / 24h / 72h sequence, retry handling, HMAC token restoration, unsubscribe links, and automatic cancellation on purchase verified.
- [x] **Clean Initial State**: `0` demo orders, `0` demo transactions, `0` demo customers, `0` abandoned demo carts, `0` fake movements, `COP 0` fake revenue; genuine catalog and `150` units of Geyser Euro preserved.
- [x] **Security Hardening**: Client payment approval bypass removed; `/api/v1/automation/run` and `/api/v1/shipments/[id]/label` authenticated; XSS escaped; RBAC privilege escalation prevented; constant-time secret comparisons enforced.
- [x] **Build & Test Verification**: `npm test` (15/15 passing), `npx tsc --noEmit` (0 errors), and `npm run build` (30 routes compiled) all succeed.

---

## 2. Required Production Environment Variables (`.env.local` / Secret Manager)

Before switching from Sandbox to Live Production traffic, configure the following secrets in your hosting provider (never commit `.env.local` to Git):

```bash
NEXT_PUBLIC_SITE_URL=https://www.quavite.co
NODE_ENV=production

# Cryptographic Secrets (generate with: openssl rand -hex 32)
JWT_SECRET=<64-char-hex-secret>
TRACKING_TOKEN_SECRET=<64-char-hex-secret>
AUTOMATION_CRON_SECRET=<64-char-hex-secret>

# Admin Access Control
# Set ADMIN_PANEL_ENABLED=false on public storefront nodes if running a split admin deployment
ADMIN_PANEL_ENABLED=true
ADMIN_ALLOWED_HOSTS=admin.quavite.co
ADMIN_MASTER_EMAIL=admin@quavite.co
ADMIN_MASTER_PASSWORD=<strong-production-password>
ADMIN_SECURITY_PIN=<6-digit-pin>

# Wompi Colombia Live Credentials — SAMBA PET S.A.S.
WOMPI_ENVIRONMENT=production
WOMPI_LIVE_PAYMENTS_AUTHORIZED=true
NEXT_PUBLIC_WOMPI_PUBLIC_KEY=pub_prod_dTPRUzaX50ZXQF4CJnzHpZO01Kqm3TjH
WOMPI_PRIVATE_KEY=prv_prod_xxxxxxxxxxxxxxxxxxxxxxxx
WOMPI_INTEGRITY_SECRET=prod_integrity_xxxxxxxxxxxxxxxxxxxxxxxx
WOMPI_EVENTS_SECRET=prod_events_xxxxxxxxxxxxxxxxxxxxxxxx

# Mercado Libre / Mercado Pago Live Credentials — SAMBA PET S.A.S.
MERCADOPAGO_ACCESS_TOKEN=APP_USR-xxxxxxxxxxxxxxxxxxxxxxxx
MERCADOPAGO_WEBHOOK_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Transactional Email Provider (Resend or SendGrid)
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxx
EMAIL_FROM_ADDRESS="Quavite Colombia <notificaciones@quavite.co>"
```

---

## 3. Deployment & Rollback Procedure

1. **Pre-Deployment Backup**:
   - If using the file-backed store (`QUAVITE_DATA_DIR`), snapshot `commerce-store.json` (`cp $QUAVITE_DATA_DIR/commerce-store.json $QUAVITE_DATA_DIR/commerce-store.backup.$(date +%s).json`).
   - If using PostgreSQL (`DATABASE_URL`), run `pg_dump $DATABASE_URL > quavite_predeploy_$(date +%s).sql` before applying `npx prisma migrate deploy`.
2. **Build & Smoke Test**:
   - Run `npm test && npx tsc --noEmit && npm run build`.
   - Start with `npm run start` and verify `GET /` (`200 OK`) and `POST /api/v1/webhooks/payments` with a signed test event.
3. **Rollback Procedure**:
   - Revert container image / deployment commit to the previous release tag.
   - If operational state must be rolled back, restore the pre-deployment database snapshot without deleting historical financial audit logs.
