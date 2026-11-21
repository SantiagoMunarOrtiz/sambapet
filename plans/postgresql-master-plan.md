# Master Strategy — Enterprise PostgreSQL Architecture, Migration & Production Implementation (`Filtros-Agua` · VIDECOL)

## 1. Executive Technical Assessment

VIDECOL (`empresa-millonaria`) is an enterprise e-commerce and multi-warehouse operations platform built on Next.js `16.4.6` (App Router) and deployed on Vercel. The Neon PostgreSQL database **`Filtros-Agua`** is connected in Vercel (`Status: Available`) and its connection variables (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `PGHOST`, `PGUSER`, `PGDATABASE`) are configured in `.env.local` and Vercel Environment Variables.

This Master Plan defines the architecture and ordered implementation to replace local `/tmp` JSON persistence in [`lib/commerce/db.ts`](lib/commerce/db.ts:95) and [`lib/commerce/auth.ts`](lib/commerce/auth.ts:105) with **`Filtros-Agua` (Neon PostgreSQL)** as the authoritative, ACID-transactional persistence engine across all 12 phases.

---

## 2. Current-State Architecture vs. Target PostgreSQL Architecture

### 2.1 Current-State Architecture & Identified Risks
- [`TransactionalCommerceDB`](lib/commerce/db.ts:95) stores application state in `${process.env.QUAVITE_DATA_DIR ?? os.tmpdir()}/commerce-store-prod-v2.json`.
- [`lib/commerce/auth.ts`](lib/commerce/auth.ts:105) stores login brute-force and endpoint rate-limit counters in `${os.tmpdir()}/quavite-enterprise-commerce-db/commerce-rate-limits-v2.json`.
- **Risks in Vercel Serverless:**
  1. Ephemeral `/tmp` storage is wiped on cold starts, resetting operational state to seed defaults if not backed by PostgreSQL.
  2. Concurrent Vercel Serverless instances have isolated `/tmp` directories, causing split-brain state between checkout requests and incoming Wompi/Mercado Pago webhooks.

### 2.2 Target PostgreSQL Architecture (`Filtros-Agua`)
- **Authoritative Storage:** Neon PostgreSQL (`Filtros-Agua`) accessed over encrypted TLS (`sslmode=require`).
- **Connection Strategy:**
  - **Runtime Queries & Transactions:** Pooled connection via `DATABASE_URL` (`-pooler` PgBouncer endpoint) with controlled pool size (`max: 5` per serverless worker, `idleTimeoutMillis: 15000`, `connectionTimeoutMillis: 10000`).
  - **DDL Schema Migrations:** Direct unpooled connection via `DATABASE_URL_UNPOOLED` (falling back to `DATABASE_URL` if unpooled is unset).
- **Dual Relational + Transactional Coordinator Architecture:**
  - Every `withTransaction` call acquires a row-level lock (`SELECT version, state_json FROM commerce_state_store WHERE id = $1 FOR UPDATE`) inside a real PostgreSQL `BEGIN ... COMMIT` transaction.
  - Within the same transaction, all 22 normalized relational tables (`warehouses`, `suppliers`, `products`, `product_variants`, `inventory_levels`, `inventory_movements`, `inventory_reservations`, `stock_transfers`, `purchase_orders`, `customers`, `orders`, `order_items`, `payments`, `webhook_events`, `idempotency_keys`, `shipments`, `return_requests`, `discounts`, `customer_reviews`, `staff_accounts`, `revoked_sessions`, `abandoned_carts`, `audit_logs`, `notifications`, `outbox_events`, `rate_limit_buckets`) are atomically synchronized with parameterized SQL statements (`$1, $2, ...`) and strict PostgreSQL `CHECK` constraints.
  - Synchronous `commerceDb.read()` calls automatically hydrate from PostgreSQL on cold start and revalidate against `commerce_state_store.version` so Storefront SSR pages and Admin views are 100% synchronized across all serverless instances.

---

## 3. Entity-Relationship Design & Financial / Inventory Invariants

See [`plans/database-architecture.md`](plans/database-architecture.md:1) for the full ERD and column-level DDL specification. Key database-enforced invariants:
1. **Monetary Precision:** All COP values stored as exact `BIGINT` (`_cop`, `_in_cents`) or `NUMERIC(14,2)` — zero floating-point drift.
2. **Inventory Accounting Equation (`chk_inventory_on_hand_equation` & `chk_inventory_unavailable_equation`):**
   - `on_hand = available + committed + unavailable`
   - `unavailable = reserved + damaged + quality_control + safety_stock`
   - All stock buckets constrained `>= 0`.
3. **Immutable Audit & Movement Ledgers:** Database triggers prevent `UPDATE` or `DELETE` on `inventory_movements` and `audit_logs` in production.

---

## 4. Existing Data Migration Strategy (Non-Destructive)

1. Inspect existing local persistence (`commerce-store-prod-v2.json` if present) and existing rows in `Filtros-Agua`.
2. **Never drop, truncate, or overwrite existing business data in production:**
   - Schema migrations use idempotent `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS` recorded in `schema_migrations`.
   - Initial data seeding runs **only** if `commerce_state_store` and `products` in `Filtros-Agua` are empty; if existing records exist in `Filtros-Agua`, they are preserved as authoritative.
   - If local pre-migration records exist that are not yet in `Filtros-Agua`, they are merged non-destructively by primary key / unique business reference (`ON CONFLICT DO NOTHING` / `ON CONFLICT (id) DO UPDATE`).

---

## 5. ORM & Dependency Decisions

- Install **`pg`** (`node-postgres`) and **`@types/pg`** in [`package.json`](package.json:19).
- **Why `pg` directly instead of heavy codegen wrappers:**
  - Zero native binary compilation issues in Vercel Next.js `16.4.6` Turbopack builds.
  - Full control over `BEGIN` / `SELECT ... FOR UPDATE` / `COMMIT` / `ROLLBACK`, explicit connection pooling (`Pool`), parameterized SQL queries (`$1, $2, ...`), and both pooled (`DATABASE_URL`) and unpooled (`DATABASE_URL_UNPOOLED`) endpoints.
  - Compatible with Node's native `--experimental-strip-types` test runner used by `npm test`.

---

## 6. Transaction, Concurrency, Inventory & Wompi Payment Strategy

1. **Concurrent Checkout & Last-Unit Protection:**
   - Concurrent checkouts contend on the PostgreSQL row lock in `withTransaction` (`SELECT ... FOR UPDATE`). The first transaction reserves the last unit (`available: 1 -> 0, reserved: 0 -> 1`); the second transaction sees `available = 0` and fails cleanly without overselling.
2. **Wompi & Mercado Pago Idempotency:**
   - Every processed payment event records its `idempotency_key` in `idempotency_keys` (`PRIMARY KEY`) and `webhook_events`. Duplicate webhook deliveries or concurrent `/rastrear` reconciliations are idempotently ignored within the PostgreSQL transaction.
3. **Late Payment Stock Conflict (`SEC-03B`):**
   - If a reservation expires and another buyer purchases the last unit before a late payment approval arrives, the payment is preserved (`APPROVED` / `partially_paid` for freight-only COD), inventory never goes negative, and the order is placed in `on_hold` with `LATE_PAYMENT_STOCK_CONFLICT`.

---

## 7. Security Controls (Defense-in-Depth)

1. **100% Parameterized Queries:** Every SQL statement in [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:1) uses positional bind parameters (`$1, $2, ...`). Zero string concatenation of user input in SQL.
2. **Credential & Error Hygiene:** `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are server-only (`import "server-only"` / Node runtime only), never prefixed with `NEXT_PUBLIC_`, and database errors are sanitized so connection strings or SQL internals are never leaked to clients.
3. **TLS Encryption:** Connections to Neon (`*.neon.tech`) enforce `ssl: { rejectUnauthorized: true }`.
4. **RBAC, MFA & Session Isolation:** All second-pass security fixes (`SEC-01..07`, `COND-01..02`, `NEW-01..06`) remain active and are backed by PostgreSQL tables (`staff_accounts`, `revoked_sessions`, `rate_limit_buckets`).

---

## 8. Performance, Observability, Backups & Recovery Strategy

1. **Indexes:** Targeted B-Tree indexes on `(status, business_line)`, `sku`, `(variant_id, warehouse_id)`, `order_number`, `payment_transaction_ref`, `(status, expires_at)`, and `(product_handle, status)`.
2. **Serverless Cache Coherency:** [`TransactionalCommerceDB`](lib/commerce/db.ts:95) caches the hydrated state in memory with a short coherency check against `SELECT version, updated_at FROM commerce_state_store WHERE id = $1`, avoiding redundant full-table transfers when no write has occurred while guaranteeing instant cross-instance consistency after any write.
3. **Health & Observability Endpoint:** `/api/v1/health/db` (and `inspectStorageAdapter()` / `verifyPostgresDatabaseHealth()`) reports database connectivity, schema migration version, table row counts, and latency without exposing credentials.
4. **Backups & Disaster Recovery:** Neon provides automated Point-In-Time Recovery (PITR) and branch snapshots; additionally, [`commerceDb.exportBackupSnapshot()`](lib/commerce/db.ts:165) exports a full JSON snapshot of the database state on demand.

---

## 9. Exact Files to Create or Modify & Ordered Implementation Tasks

1. **[`plans/database-audit.md`](plans/database-audit.md:1)** — Phase 1 Complete Audit (Created).
2. **[`plans/database-architecture.md`](plans/database-architecture.md:1)** — Phase 2 ERD & Relational Schema Architecture (Created).
3. **[`plans/postgresql-master-plan.md`](plans/postgresql-master-plan.md:1)** & **[`planDatabase.md`](planDatabase.md:1)** — Master Implementation Plan (Created).
4. **[`package.json`](package.json:1)** — Add `pg` and `@types/pg`, plus `db:migrate` and `db:verify` scripts.
5. **[`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:1)** — Enterprise PostgreSQL connection pool manager, versioned DDL migration runner, relational table synchronizer, distributed rate-limit store, and synchronous cold-start hydration bridge.
6. **[`lib/commerce/postgres-sync-worker.mjs`](lib/commerce/postgres-sync-worker.mjs:1)** — Lightweight synchronous bridge used when a cold-started serverless function invokes synchronous `commerceDb.read()` before any async transaction.
7. **[`lib/commerce/db.ts`](lib/commerce/db.ts:1)** — Refactor [`TransactionalCommerceDB`](lib/commerce/db.ts:95) and [`inspectStorageAdapter()`](lib/commerce/db.ts:36) to use PostgreSQL (`Filtros-Agua`) as the authoritative transactional store (with isolated test namespace support so automated tests never touch live production rows).
8. **[`lib/commerce/auth.ts`](lib/commerce/auth.ts:1)** — Wire `checkLoginRateLimit`, `recordLoginAttempt`, and `checkEndpointRateLimit` to sync with PostgreSQL `rate_limit_buckets`.
9. **[`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1)** — Add Subtest 26 testing real PostgreSQL connectivity, schema constraint enforcement (`CHECK` constraints, SQL injection immunity, relational table synchronization, and rollback on failure) against an isolated test tenant in `Filtros-Agua`.
10. **[`plans/postgresql-implementation-report.md`](plans/postgresql-implementation-report.md:1)** — Final implementation and verification report.
