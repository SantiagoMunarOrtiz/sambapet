import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import type { CommerceDatabaseState } from "./seed";

const { Pool, Client } = pg;

export const CURRENT_MIGRATION_VERSION = "20261224000002_samba_pet_payments_and_admin_web_push_pwa";
export const CURRENT_MIGRATION_NAME =
  "Samba Pet Enterprise Schema + Multi-Attempt Payments, Sync Leases & Admin Web Push PWA";

export function isPlaceholderOrInvalidDatabaseUrl(rawUrl?: string | null): boolean {
  const url = (rawUrl ?? "").trim();
  if (!url) return true;
  if (!url.startsWith("postgres://") && !url.startsWith("postgresql://")) return true;
  if (
    url.includes("quavite:quavite_password@localhost:5432") ||
    url.includes("user:password@") ||
    url.includes("your-host") ||
    url.includes("example.com")
  ) {
    return true;
  }
  const isDeployedVercel =
    process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
  if (isDeployedVercel && (url.includes("@localhost") || url.includes("@127.0.0.1"))) {
    return true;
  }
  return false;
}

/**
 * Loads `.env.local` into `process.env` ONLY in local non-deployed development
 * when running CLI scripts or test runners outside Next.js's automatic env loader.
 * Never overrides deployed environment variables and never logs values.
 */
let envLoaded = false;
export function ensureEnvLocalLoaded(): void {
  if (envLoaded) return;
  envLoaded = true;
  if (
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.NODE_ENV === "production"
  ) {
    return;
  }
  if (process.env.DATABASE_URL || process.env.POSTGRES_URL) return;
  const isNodeTestRunner = Boolean(process.env.NODE_TEST_CONTEXT);
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(/*turbopackIgnore: true*/ envPath)) {
      const content = fs.readFileSync(/*turbopackIgnore: true*/ envPath, "utf8");
      for (const line of content.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
        if (m && m[1] && !process.env[m[1]]) {
          // Isolate automated node:test sandbox suites from live payment gateway keys and production Neon URLs in .env.local
          if (
            isNodeTestRunner &&
            (m[1].startsWith("WOMPI_") ||
              m[1].startsWith("NEXT_PUBLIC_WOMPI_") ||
              m[1].startsWith("MERCADOPAGO_") ||
              (process.env.SAMBA_PET_TEST_USE_POSTGRES !== "true" &&
                (m[1].startsWith("DATABASE_URL") ||
                  m[1].startsWith("POSTGRES_") ||
                  m[1].startsWith("NEON_"))))
          ) {
            continue;
          }
          process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
        }
      }
    }
  } catch {
    // Ignore if .env.local does not exist in serverless runtime
  }
}

export function getPooledDatabaseUrl(): string {
  ensureEnvLocalLoaded();
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.NEON_DATABASE_URL,
  ];
  for (const c of candidates) {
    const trimmed = (c ?? "").trim();
    if (trimmed && !isPlaceholderOrInvalidDatabaseUrl(trimmed)) {
      return trimmed;
    }
  }
  return "";
}

export function getUnpooledDatabaseUrl(): string {
  ensureEnvLocalLoaded();
  const candidates = [
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_URL_NON_POOLING,
    getPooledDatabaseUrl(),
  ];
  for (const c of candidates) {
    const trimmed = (c ?? "").trim();
    if (trimmed && !isPlaceholderOrInvalidDatabaseUrl(trimmed)) {
      return trimmed;
    }
  }
  return "";
}

export function isPostgresConfigured(): boolean {
  const url = getPooledDatabaseUrl();
  return !isPlaceholderOrInvalidDatabaseUrl(url);
}

export function normalizePostgresSslUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const u = new URL(rawUrl);
    const sslMode = u.searchParams.get("sslmode");
    if (sslMode === "require" || sslMode === "prefer" || sslMode === "verify-ca") {
      u.searchParams.set("sslmode", "verify-full");
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function sanitizeDatabaseError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Error desconocido de base de datos");
  // Redact any connection URLs or passwords that might appear in driver error messages
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "postgresql://[REDACTED]")
    .replace(/password=\S+/gi, "password=[REDACTED]");
}

const globalForPg = globalThis as unknown as {
  __sambaPgPool?: pg.Pool;
  __sambaPgMigrated?: boolean;
  __sambaPgCircuitOpenUntilMs?: number;
  __sambaPgCircuitReason?: string | null;
};

const PG_CIRCUIT_COOLDOWN_MS = 60_000;

export function isPostgresCircuitOpen(nowMs = Date.now()): boolean {
  return (globalForPg.__sambaPgCircuitOpenUntilMs ?? 0) > nowMs;
}

export function tripPostgresCircuitBreaker(
  reason = "PG_QUOTA_OR_NETWORK_FAILURE",
  cooldownMs = PG_CIRCUIT_COOLDOWN_MS,
): void {
  globalForPg.__sambaPgCircuitOpenUntilMs = Date.now() + Math.max(1_000, cooldownMs);
  globalForPg.__sambaPgCircuitReason = sanitizeDatabaseError(reason);
}

export function resetPostgresCircuitBreaker(): void {
  globalForPg.__sambaPgCircuitOpenUntilMs = 0;
  globalForPg.__sambaPgCircuitReason = null;
}

export function getPostgresCircuitBreakerStatus(): {
  isOpen: boolean;
  openUntilMs: number;
  remainingMs: number;
  reason: string | null;
} {
  const until = globalForPg.__sambaPgCircuitOpenUntilMs ?? 0;
  const rem = Math.max(0, until - Date.now());
  return {
    isOpen: rem > 0,
    openUntilMs: until,
    remainingMs: rem,
    reason: rem > 0 ? (globalForPg.__sambaPgCircuitReason ?? null) : null,
  };
}

export function getPostgresPool(): pg.Pool {
  if (isPostgresCircuitOpen()) {
    throw new Error(
      `PG_CIRCUIT_BREAKER_OPEN: Cortacircuitos PostgreSQL activo (${globalForPg.__sambaPgCircuitReason ?? "cuota/red"}).`,
    );
  }
  if (globalForPg.__sambaPgPool) {
    return globalForPg.__sambaPgPool;
  }

  const rawUrl = getPooledDatabaseUrl();
  if (!rawUrl) {
    throw new Error("Configuración de Base de Datos: DATABASE_URL no está definida.");
  }

  const connStr = normalizePostgresSslUrl(rawUrl);
  const isLocal = connStr.includes("localhost") || connStr.includes("127.0.0.1");

  const pool = new Pool({
    connectionString: connStr,
    ssl: isLocal ? false : { rejectUnauthorized: true },
    max: Number(process.env.PG_POOL_MAX ?? 5),
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 2_500,
    allowExitOnIdle: true,
  });

  pool.on("error", (err: Error) => {
    tripPostgresCircuitBreaker(err?.message ?? "PG_IDLE_CLIENT_ERROR");
  });

  globalForPg.__sambaPgPool = pool;
  return pool;
}

export const ENTERPRISE_POSTGRES_SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  execution_ms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS commerce_state_store (
  id TEXT PRIMARY KEY,
  version BIGINT NOT NULL DEFAULT 1,
  state_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sequence_counters (
  key TEXT PRIMARY KEY,
  current_val INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  department TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Colombia',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  priority INTEGER NOT NULL DEFAULT 1,
  fulfillment_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  locations JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  company_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  email TEXT NOT NULL,
  telephone TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Colombia',
  currency TEXT NOT NULL DEFAULT 'COP',
  lead_time_days INTEGER NOT NULL DEFAULT 7,
  purchase_conditions TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  description_html TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT 'Samba Pet',
  business_line TEXT NOT NULL DEFAULT 'WATER_FILTERS',
  product_type TEXT NOT NULL DEFAULT 'SIMPLE',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  category TEXT NOT NULL,
  subcategory TEXT,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  tax_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 19.00,
  track_inventory BOOLEAN NOT NULL DEFAULT TRUE,
  allow_backorder BOOLEAN NOT NULL DEFAULT FALSE,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  collections JSONB NOT NULL DEFAULT '[]'::jsonb,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  bundle_components JSONB NOT NULL DEFAULT '[]'::jsonb,
  card_config JSONB,
  sustainability JSONB,
  technical_specs TEXT,
  installation_guide TEXT,
  capacity_info TEXT,
  warranty_info TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_status_line ON products(status, business_line);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);

CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT UNIQUE NOT NULL,
  barcode TEXT,
  supplier_sku TEXT,
  title TEXT NOT NULL,
  presentation_label TEXT,
  units_per_pack INTEGER NOT NULL DEFAULT 1 CHECK (units_per_pack >= 1),
  stock_unit_label TEXT NOT NULL DEFAULT 'unidad',
  purchase_cost_cop BIGINT NOT NULL DEFAULT 0 CHECK (purchase_cost_cop >= 0),
  selling_price_cop BIGINT NOT NULL DEFAULT 0 CHECK (selling_price_cop >= 0),
  compare_at_price_cop BIGINT,
  promotional_price_cop BIGINT,
  profit_margin_percent NUMERIC(6,2) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'COP',
  weight_grams INTEGER NOT NULL DEFAULT 450,
  dimensions_cm JSONB NOT NULL DEFAULT '{"length":12,"width":10,"height":14}'::jsonb,
  requires_shipping BOOLEAN NOT NULL DEFAULT TRUE,
  available_for_sale BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT,
  selected_options JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variants_product_id ON product_variants(product_id);

CREATE TABLE IF NOT EXISTS inventory_levels (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  location_code TEXT NOT NULL DEFAULT 'A-01-01',
  on_hand INTEGER NOT NULL DEFAULT 0,
  available INTEGER NOT NULL DEFAULT 0,
  committed INTEGER NOT NULL DEFAULT 0,
  unavailable INTEGER NOT NULL DEFAULT 0,
  reserved INTEGER NOT NULL DEFAULT 0,
  damaged INTEGER NOT NULL DEFAULT 0,
  quality_control INTEGER NOT NULL DEFAULT 0,
  safety_stock INTEGER NOT NULL DEFAULT 0,
  incoming INTEGER NOT NULL DEFAULT 0,
  reorder_point INTEGER NOT NULL DEFAULT 15,
  reorder_quantity INTEGER NOT NULL DEFAULT 50,
  unit_cost_cop BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_inventory_variant_warehouse UNIQUE (variant_id, warehouse_id),
  CONSTRAINT chk_inventory_on_hand_equation CHECK (on_hand = available + committed + unavailable),
  CONSTRAINT chk_inventory_unavailable_equation CHECK (unavailable = reserved + damaged + quality_control + safety_stock),
  CONSTRAINT chk_inventory_non_negative_buckets CHECK (
    on_hand >= 0 AND available >= 0 AND committed >= 0 AND unavailable >= 0 AND
    reserved >= 0 AND damaged >= 0 AND quality_control >= 0 AND safety_stock >= 0 AND incoming >= 0
  )
);

CREATE INDEX IF NOT EXISTS idx_inventory_sku_warehouse ON inventory_levels(sku, warehouse_id);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  previous_on_hand INTEGER NOT NULL,
  new_on_hand INTEGER NOT NULL,
  previous_available INTEGER NOT NULL,
  new_available INTEGER NOT NULL,
  quantity_delta INTEGER NOT NULL,
  category TEXT NOT NULL,
  reason TEXT NOT NULL,
  related_document_id TEXT,
  related_document_ref TEXT,
  user_responsible TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  transaction_reference TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_movements_sku_created ON inventory_movements(sku, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_movements_warehouse_created ON inventory_movements(warehouse_id, created_at DESC);

CREATE TABLE IF NOT EXISTS inventory_reservations (
  id TEXT PRIMARY KEY,
  cart_id TEXT,
  order_id TEXT,
  variant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reservations_status_expires ON inventory_reservations(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_reservations_order_id ON inventory_reservations(order_id);

CREATE TABLE IF NOT EXISTS stock_transfers (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  source_warehouse_id TEXT NOT NULL,
  destination_warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL,
  notes TEXT,
  created_by TEXT NOT NULL,
  approved_by TEXT,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  supplier_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'COP',
  subtotal_cop BIGINT NOT NULL DEFAULT 0,
  tax_total_cop BIGINT NOT NULL DEFAULT 0,
  additional_costs_cop BIGINT NOT NULL DEFAULT 0,
  total_cop BIGINT NOT NULL DEFAULT 0,
  expected_delivery_at TIMESTAMPTZ,
  notes TEXT,
  approved_by TEXT,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  document_type TEXT NOT NULL DEFAULT 'CC',
  document_number TEXT NOT NULL,
  company_name TEXT,
  is_wholesale BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_consent BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_consent BOOLEAN NOT NULL DEFAULT TRUE,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  segments JSONB NOT NULL DEFAULT '[]'::jsonb,
  addresses JSONB NOT NULL DEFAULT '[]'::jsonb,
  internal_notes TEXT,
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_spent_cop BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Principal',
  recipient TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  neighborhood TEXT,
  city TEXT NOT NULL,
  department TEXT NOT NULL,
  postal_code TEXT,
  country TEXT NOT NULL DEFAULT 'Colombia',
  is_default BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  tracking_token TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'ONLINE',
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_document TEXT NOT NULL,
  shipping_address JSONB NOT NULL,
  status TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  payment_lifecycle_status TEXT NOT NULL,
  fulfillment_status TEXT NOT NULL,
  fulfillment_lifecycle_status TEXT NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'COP',
  subtotal_cop BIGINT NOT NULL CHECK (subtotal_cop >= 0),
  discount_total_cop BIGINT NOT NULL DEFAULT 0 CHECK (discount_total_cop >= 0),
  discount_code TEXT,
  tax_total_cop BIGINT NOT NULL DEFAULT 0,
  shipping_cost_cop BIGINT NOT NULL DEFAULT 0 CHECK (shipping_cost_cop >= 0),
  internal_carrier_cost_cop BIGINT NOT NULL DEFAULT 0,
  total_cop BIGINT NOT NULL CHECK (total_cop >= 0),
  amount_due_now_cop BIGINT NOT NULL DEFAULT 0,
  paid_amount_cop BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_cop >= 0),
  remaining_balance_on_delivery_cop BIGINT NOT NULL DEFAULT 0 CHECK (remaining_balance_on_delivery_cop >= 0),
  cod_control JSONB,
  payment_provider TEXT NOT NULL,
  payment_method_label TEXT NOT NULL,
  payment_transaction_ref TEXT UNIQUE NOT NULL,
  external_provider_ref TEXT,
  invoice_reference TEXT,
  notes TEXT,
  internal_notes TEXT,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  allocations JSONB NOT NULL DEFAULT '[]'::jsonb,
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, payment_status, fulfillment_status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  product_title TEXT NOT NULL,
  variant_title TEXT NOT NULL,
  business_line_snapshot TEXT,
  category_snapshot TEXT,
  presentation_snapshot TEXT,
  units_per_pack_snapshot INTEGER NOT NULL DEFAULT 1,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  fulfilled_quantity INTEGER NOT NULL DEFAULT 0,
  returned_quantity INTEGER NOT NULL DEFAULT 0,
  unit_cost_snapshot_cop BIGINT NOT NULL DEFAULT 0,
  unit_price_snapshot_cop BIGINT NOT NULL DEFAULT 0,
  discount_snapshot_cop BIGINT NOT NULL DEFAULT 0,
  tax_rate_snapshot NUMERIC(5,2) NOT NULL DEFAULT 19.00,
  line_total_cop BIGINT NOT NULL DEFAULT 0,
  is_bundle BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_allocations (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL DEFAULT 'samba_pet',
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  reference TEXT NOT NULL,
  provider TEXT NOT NULL,
  environment TEXT NOT NULL,
  external_transaction_id TEXT,
  payment_method_type TEXT NOT NULL,
  amount_cop BIGINT NOT NULL CHECK (amount_cop >= 0),
  amount_in_cents BIGINT NOT NULL CHECK (amount_in_cents >= 0),
  surplus_hold_cop BIGINT NOT NULL DEFAULT 0,
  incident_id TEXT,
  currency_code TEXT NOT NULL DEFAULT 'COP',
  integrity_signature TEXT NOT NULL,
  status TEXT NOT NULL,
  settlement_status TEXT NOT NULL,
  disbursement_reference TEXT,
  settled_at TIMESTAMPTZ,
  finalized_at TIMESTAMPTZ,
  merchant_id TEXT,
  merchant_legal_name TEXT,
  reconciliation_attempts INTEGER NOT NULL DEFAULT 0,
  last_reconciled_at TIMESTAMPTZ,
  error_message TEXT,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  reference TEXT,
  external_transaction_id TEXT,
  status_received TEXT,
  amount_in_cents BIGINT,
  currency TEXT,
  signature_valid BOOLEAN NOT NULL,
  processed BOOLEAN NOT NULL,
  duplicate_ignored BOOLEAN NOT NULL,
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idempotency_key TEXT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  shipment_reference TEXT UNIQUE NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  warehouse_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  destination_department TEXT NOT NULL,
  destination_address TEXT NOT NULL,
  carrier_code TEXT NOT NULL,
  carrier_name TEXT NOT NULL,
  carrier_service TEXT NOT NULL,
  tracking_number TEXT,
  tracking_url TEXT,
  shipping_label_url TEXT NOT NULL,
  status TEXT NOT NULL,
  dispatched_at TIMESTAMPTZ,
  estimated_delivery_at TIMESTAMPTZ,
  actual_delivery_at TIMESTAMPTZ,
  shipping_cost_cop BIGINT NOT NULL DEFAULT 0,
  declared_value_cop BIGINT NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL,
  packages JSONB NOT NULL DEFAULT '[]'::jsonb,
  events JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipments_order_id ON shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments(tracking_number);

CREATE TABLE IF NOT EXISTS return_requests (
  id TEXT PRIMARY KEY,
  rma_reference TEXT UNIQUE NOT NULL,
  order_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  resolution_type TEXT NOT NULL,
  refund_amount_cop BIGINT NOT NULL DEFAULT 0,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS discounts (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL,
  value NUMERIC(14,2) NOT NULL,
  min_purchase_amount_cop BIGINT NOT NULL DEFAULT 0,
  min_quantity INTEGER NOT NULL DEFAULT 1,
  customer_eligibility TEXT NOT NULL DEFAULT 'ALL',
  usage_limit INTEGER,
  usage_count INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  product_handle TEXT NOT NULL,
  product_title TEXT NOT NULL,
  variant_title TEXT NOT NULL,
  business_line TEXT NOT NULL DEFAULT 'WATER_FILTERS',
  category TEXT NOT NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL,
  comment TEXT NOT NULL,
  customer_display_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  city TEXT NOT NULL,
  order_id TEXT,
  order_number TEXT,
  verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PUBLISHED',
  photo_url TEXT,
  photo_caption TEXT,
  helpful_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_handle_status ON customer_reviews(product_handle, status);

CREATE TABLE IF NOT EXISTS staff_accounts (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  assigned_warehouse_id TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_method TEXT NOT NULL DEFAULT 'STATIC_PIN',
  has_totp_configured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revoked_sessions (
  jti TEXT PRIMARY KEY,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS abandoned_carts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  customer_id TEXT,
  customer_email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  marketing_consent BOOLEAN NOT NULL DEFAULT TRUE,
  unsubscribed BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal_cop BIGINT NOT NULL DEFAULT 0,
  total_quantity INTEGER NOT NULL DEFAULT 0,
  recovery_token_hash TEXT NOT NULL,
  reminders_sent JSONB NOT NULL DEFAULT '[]'::jsonb,
  scheduled_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_activity_at TIMESTAMPTZ NOT NULL,
  abandoned_at TIMESTAMPTZ,
  recovered_at TIMESTAMPTZ,
  converted_order_id TEXT,
  converted_order_number TEXT,
  recovered_revenue_cop BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL,
  event_trigger TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  bucket_type TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until_ms BIGINT NOT NULL DEFAULT 0,
  timestamps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export const ADDITIVE_PAYMENTS_MIGRATION_DDL = `
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_reference_key;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS store_id TEXT NOT NULL DEFAULT 'samba_pet';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS surplus_hold_cop BIGINT NOT NULL DEFAULT 0;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS incident_id TEXT;

CREATE INDEX IF NOT EXISTS idx_payments_reference ON payments(store_id, reference);
CREATE UNIQUE INDEX IF NOT EXISTS uidx_payments_provider_env_merchant_extid
  ON payments(store_id, provider, environment, COALESCE(merchant_id, 'default'), external_transaction_id)
  WHERE external_transaction_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS payment_commercial_effects (
  effect_key TEXT PRIMARY KEY,
  store_id TEXT NOT NULL DEFAULT 'samba_pet',
  order_id TEXT NOT NULL,
  effect_type TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_incidents (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL DEFAULT 'samba_pet',
  incident_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  environment TEXT NOT NULL,
  external_transaction_id TEXT,
  reference TEXT,
  order_id TEXT,
  order_number TEXT,
  amount_cop BIGINT NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'COP',
  surplus_hold_cop BIGINT NOT NULL DEFAULT 0,
  block_dispatch BOOLEAN NOT NULL DEFAULT TRUE,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  masked_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS distributed_sync_leases (
  lease_key TEXT PRIMARY KEY,
  holder_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  cursor_iso TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export const ADDITIVE_WEB_PUSH_MIGRATION_DDL = `
CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL DEFAULT 'samba_pet',
  environment TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  staff_email TEXT NOT NULL,
  staff_role TEXT NOT NULL,
  device_label TEXT NOT NULL,
  device_fingerprint TEXT NOT NULL,
  endpoint_hash TEXT NOT NULL,
  encrypted_subscription TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_tested_at TIMESTAMPTZ,
  UNIQUE (store_id, environment, staff_id, device_fingerprint)
);

CREATE TABLE IF NOT EXISTS admin_push_deliveries (
  id TEXT PRIMARY KEY,
  dedupe_key TEXT UNIQUE NOT NULL,
  store_id TEXT NOT NULL DEFAULT 'samba_pet',
  environment TEXT NOT NULL,
  subscription_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  device_label TEXT NOT NULL,
  order_id TEXT,
  order_number TEXT,
  event_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  http_status INTEGER,
  masked_endpoint_host TEXT NOT NULL,
  title_preview TEXT NOT NULL,
  hide_amounts_applied BOOLEAN NOT NULL DEFAULT FALSE,
  last_error_masked TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  opened_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS admin_vapid_keystore (
  store_id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  encrypted_private_key TEXT NOT NULL,
  subject TEXT NOT NULL,
  key_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE admin_push_subscriptions ADD COLUMN IF NOT EXISTS installation_id TEXT;
ALTER TABLE admin_push_subscriptions ADD COLUMN IF NOT EXISTS assigned_warehouse_id TEXT;
ALTER TABLE admin_push_deliveries ADD COLUMN IF NOT EXISTS batch_id TEXT;
ALTER TABLE admin_push_deliveries ADD COLUMN IF NOT EXISTS claimed_by TEXT;
ALTER TABLE admin_push_deliveries ADD COLUMN IF NOT EXISTS claimed_until TIMESTAMPTZ;
ALTER TABLE admin_push_deliveries ADD COLUMN IF NOT EXISTS transport_uncertain BOOLEAN NOT NULL DEFAULT FALSE;
`;

export function computeSchemaDdlChecksum(): string {
  return crypto
    .createHash("sha256")
    .update(
      `${ENTERPRISE_POSTGRES_SCHEMA_DDL}\n${ADDITIVE_PAYMENTS_MIGRATION_DDL}\n${ADDITIVE_WEB_PUSH_MIGRATION_DDL}`,
      "utf8",
    )
    .digest("hex")
    .slice(0, 32);
}

/**
 * Applies version-controlled, idempotent PostgreSQL schema migrations using the unpooled
 * direct connection (or pooled fallback) and records the migration in `schema_migrations`.
 */
export async function ensurePostgresMigrationsApplied(): Promise<{
  applied: boolean;
  version: string;
  checksum: string;
}> {
  if (isPostgresCircuitOpen()) {
    throw new Error("PG_CIRCUIT_BREAKER_OPEN: Migración omitida por cortacircuitos activo.");
  }
  const checksum = computeSchemaDdlChecksum();
  if (globalForPg.__sambaPgMigrated) {
    return { applied: false, version: CURRENT_MIGRATION_VERSION, checksum };
  }

  try {
    const pool = getPostgresPool();
    const existing = await pool.query(
      `SELECT version FROM schema_migrations WHERE version = $1 LIMIT 1`,
      [CURRENT_MIGRATION_VERSION],
    );
    if (existing.rows.length > 0) {
      globalForPg.__sambaPgMigrated = true;
      return { applied: false, version: CURRENT_MIGRATION_VERSION, checksum };
    }
  } catch (err) {
    const msg = sanitizeDatabaseError(err);
    if (/exceeded the quota|compute time quota|disabled|ECONN|ETIMEDOUT|ENOTFOUND|Connection terminated/i.test(msg)) {
      tripPostgresCircuitBreaker(msg);
      throw new Error(`PG_CIRCUIT_BREAKER_OPEN: ${msg}`);
    }
    // Table may not exist yet; proceed with full DDL migration below
  }

  const unpooledUrl = getUnpooledDatabaseUrl();
  if (!unpooledUrl) {
    throw new Error("No se encontró DATABASE_URL / DATABASE_URL_UNPOOLED para ejecutar migraciones.");
  }

  const connStr = normalizePostgresSslUrl(unpooledUrl);
  const isLocal = connStr.includes("localhost") || connStr.includes("127.0.0.1");
  const client = new Client({
    connectionString: connStr,
    ssl: isLocal ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 3_000,
  });

  const t0 = Date.now();
  try {
    await client.connect();
  } catch (err) {
    const msg = sanitizeDatabaseError(err);
    tripPostgresCircuitBreaker(msg);
    throw new Error(`PG_CIRCUIT_BREAKER_OPEN: ${msg}`);
  }
  try {
    await client.query("BEGIN");
    await client.query(ENTERPRISE_POSTGRES_SCHEMA_DDL);
    await client.query(ADDITIVE_PAYMENTS_MIGRATION_DDL);
    await client.query(ADDITIVE_WEB_PUSH_MIGRATION_DDL);
    const execMs = Date.now() - t0;
    const subMigrations: Array<[string, string]> = [
      [
        "20261224000001_samba_pet_payments_multi_attempt_and_sync_leases",
        "Additive Multi-Attempt Payments Index & Distributed Sync Leases for SAMBA PET",
      ],
      [
        CURRENT_MIGRATION_VERSION,
        CURRENT_MIGRATION_NAME,
      ],
    ];
    for (const [ver, name] of subMigrations) {
      await client.query(
        `INSERT INTO schema_migrations (version, name, checksum, applied_at, execution_ms)
         VALUES ($1, $2, $3, NOW(), $4)
         ON CONFLICT (version) DO UPDATE
         SET checksum = EXCLUDED.checksum,
             execution_ms = EXCLUDED.execution_ms`,
        [ver, name, checksum, execMs],
      );
    }
    await client.query("COMMIT");
    globalForPg.__sambaPgMigrated = true;
    return { applied: true, version: CURRENT_MIGRATION_VERSION, checksum };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw new Error(`Fallo en migración PostgreSQL: ${sanitizeDatabaseError(err)}`);
  } finally {
    await client.end().catch(() => undefined);
  }
}

/**
 * Synchronizes all normalized relational PostgreSQL tables from the authoritative
 * `CommerceDatabaseState` inside an active `BEGIN ... COMMIT` transaction.
 * Enforces all PostgreSQL CHECK, UNIQUE, and FOREIGN KEY constraints using 100% parameterized SQL.
 */
export async function syncRelationalTablesInTx(
  client: pg.PoolClient | pg.Client,
  state: CommerceDatabaseState,
): Promise<void> {
  // 1. Sequence Counters
  for (const [key, val] of Object.entries(state.sequences ?? {})) {
    await client.query(
      `INSERT INTO sequence_counters (key, current_val, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET current_val = EXCLUDED.current_val, updated_at = NOW()`,
      [key, Math.round(Number(val) || 0)],
    );
  }

  // 2. Warehouses
  const warehouseIds = new Set<string>();
  for (const wh of state.warehouses ?? []) {
    warehouseIds.add(wh.id);
    await client.query(
      `INSERT INTO warehouses (
         id, code, name, address, city, department, country, status, priority,
         fulfillment_capabilities, locations, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13)
       ON CONFLICT (id) DO UPDATE SET
         code = EXCLUDED.code,
         name = EXCLUDED.name,
         address = EXCLUDED.address,
         city = EXCLUDED.city,
         department = EXCLUDED.department,
         status = EXCLUDED.status,
         priority = EXCLUDED.priority,
         fulfillment_capabilities = EXCLUDED.fulfillment_capabilities,
         locations = EXCLUDED.locations,
         updated_at = EXCLUDED.updated_at`,
      [
        wh.id,
        wh.code,
        wh.name,
        wh.address,
        wh.city,
        wh.department,
        wh.country || "Colombia",
        wh.status,
        wh.priority,
        JSON.stringify(wh.fulfillmentCapabilities ?? []),
        JSON.stringify([]),
        wh.createdAt || new Date().toISOString(),
        wh.updatedAt || new Date().toISOString(),
      ],
    );
  }
  if (warehouseIds.size > 0) {
    await client.query(
      `DELETE FROM warehouses WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(warehouseIds)],
    );
  }

  // 3. Suppliers
  const supplierIds = new Set<string>();
  for (const sup of state.suppliers ?? []) {
    supplierIds.add(sup.id);
    await client.query(
      `INSERT INTO suppliers (
         id, code, company_name, contact_person, email, telephone, address,
         city, country, currency, lead_time_days, purchase_conditions, status,
         created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (id) DO UPDATE SET
         code = EXCLUDED.code,
         company_name = EXCLUDED.company_name,
         contact_person = EXCLUDED.contact_person,
         email = EXCLUDED.email,
         telephone = EXCLUDED.telephone,
         address = EXCLUDED.address,
         city = EXCLUDED.city,
         country = EXCLUDED.country,
         lead_time_days = EXCLUDED.lead_time_days,
         status = EXCLUDED.status,
         updated_at = EXCLUDED.updated_at`,
      [
        sup.id,
        sup.code,
        sup.companyName,
        sup.contactPerson,
        sup.email,
        sup.telephone,
        sup.address,
        sup.city,
        sup.country || "Colombia",
        sup.currency || "COP",
        sup.leadTimeDays,
        sup.purchaseConditions ?? null,
        sup.status,
        sup.createdAt || new Date().toISOString(),
        sup.createdAt || new Date().toISOString(),
      ],
    );
  }
  if (supplierIds.size > 0) {
    await client.query(
      `DELETE FROM suppliers WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(supplierIds)],
    );
  }

  // 4. Products & Product Variants
  const productIds = new Set<string>();
  const variantIds = new Set<string>();
  for (const prod of state.products ?? []) {
    productIds.add(prod.id);
    for (const v of prod.variants ?? []) {
      variantIds.add(v.id);
    }
  }
  if (variantIds.size > 0) {
    await client.query(
      `DELETE FROM product_variants WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(variantIds)],
    );
  }
  if (productIds.size > 0) {
    await client.query(
      `DELETE FROM products WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(productIds)],
    );
  }

  for (const prod of state.products ?? []) {
    const safeSupplierId =
      prod.supplierId && supplierIds.has(prod.supplierId) ? prod.supplierId : null;
    await client.query(
      `INSERT INTO products (
         id, reference, handle, title, description, description_html, brand,
         business_line, product_type, status, category, subcategory, supplier_id,
         tax_rate_percent, track_inventory, allow_backorder, tags, collections,
         images, options, bundle_components, card_config, sustainability,
         technical_specs, installation_guide, capacity_info, warranty_info,
         created_at, updated_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
         $17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,$22::jsonb,$23::jsonb,
         $24,$25,$26,$27,$28,$29
       )
       ON CONFLICT (id) DO UPDATE SET
         reference = EXCLUDED.reference,
         handle = EXCLUDED.handle,
         title = EXCLUDED.title,
         description = EXCLUDED.description,
         description_html = EXCLUDED.description_html,
         business_line = EXCLUDED.business_line,
         product_type = EXCLUDED.product_type,
         status = EXCLUDED.status,
         category = EXCLUDED.category,
         subcategory = EXCLUDED.subcategory,
         supplier_id = EXCLUDED.supplier_id,
         tags = EXCLUDED.tags,
         collections = EXCLUDED.collections,
         images = EXCLUDED.images,
         options = EXCLUDED.options,
         bundle_components = EXCLUDED.bundle_components,
         card_config = EXCLUDED.card_config,
         sustainability = EXCLUDED.sustainability,
         technical_specs = EXCLUDED.technical_specs,
         installation_guide = EXCLUDED.installation_guide,
         capacity_info = EXCLUDED.capacity_info,
         warranty_info = EXCLUDED.warranty_info,
         updated_at = EXCLUDED.updated_at`,
      [
        prod.id,
        prod.reference,
        prod.handle,
        prod.title,
        prod.description,
        prod.descriptionHtml,
        prod.brand || "Samba Pet",
        prod.businessLine || "WATER_FILTERS",
        prod.productType || "SIMPLE",
        prod.status || "ACTIVE",
        prod.category || "General",
        prod.subcategory ?? null,
        safeSupplierId,
        prod.taxRatePercent ?? 19,
        prod.trackInventory ?? true,
        prod.allowBackorder ?? false,
        JSON.stringify(prod.tags ?? []),
        JSON.stringify(prod.collections ?? []),
        JSON.stringify(prod.images ?? []),
        JSON.stringify(prod.options ?? []),
        JSON.stringify(prod.bundleComponents ?? []),
        prod.cardConfig ? JSON.stringify(prod.cardConfig) : null,
        prod.sustainability ? JSON.stringify(prod.sustainability) : null,
        prod.technicalSpecs ?? null,
        prod.installationGuide ?? null,
        prod.capacityInfo ?? null,
        prod.warrantyInfo ?? null,
        prod.createdAt || new Date().toISOString(),
        prod.updatedAt || new Date().toISOString(),
      ],
    );

    for (const v of prod.variants ?? []) {
      const safeMargin = Math.max(
        -999.99,
        Math.min(999.99, Number(v.profitMarginPercent) || 0),
      );
      await client.query(
        `DELETE FROM product_variants WHERE sku = $1 AND id <> $2`,
        [v.sku, v.id],
      );
      await client.query(
        `INSERT INTO product_variants (
           id, product_id, sku, barcode, supplier_sku, title, presentation_label,
           units_per_pack, stock_unit_label, purchase_cost_cop, selling_price_cop,
           compare_at_price_cop, promotional_price_cop, profit_margin_percent,
           currency_code, weight_grams, dimensions_cm, requires_shipping,
           available_for_sale, image_url, selected_options, created_at, updated_at
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21::jsonb,$22,$23
         )
         ON CONFLICT (id) DO UPDATE SET
           sku = EXCLUDED.sku,
           barcode = EXCLUDED.barcode,
           title = EXCLUDED.title,
           presentation_label = EXCLUDED.presentation_label,
           units_per_pack = EXCLUDED.units_per_pack,
           stock_unit_label = EXCLUDED.stock_unit_label,
           purchase_cost_cop = EXCLUDED.purchase_cost_cop,
           selling_price_cop = EXCLUDED.selling_price_cop,
           compare_at_price_cop = EXCLUDED.compare_at_price_cop,
           promotional_price_cop = EXCLUDED.promotional_price_cop,
           profit_margin_percent = EXCLUDED.profit_margin_percent,
           weight_grams = EXCLUDED.weight_grams,
           available_for_sale = EXCLUDED.available_for_sale,
           image_url = EXCLUDED.image_url,
           selected_options = EXCLUDED.selected_options,
           updated_at = EXCLUDED.updated_at`,
        [
          v.id,
          prod.id,
          v.sku,
          v.barcode ?? null,
          v.supplierSku ?? null,
          v.title,
          v.title,
          Math.max(1, Math.round(v.unitsPerPack ?? 1)),
          v.stockUnitLabel ?? "unidad",
          Math.max(0, Math.round(v.purchaseCost ?? 0)),
          Math.max(0, Math.round(v.sellingPrice ?? 0)),
          v.compareAtPrice !== null && v.compareAtPrice !== undefined
            ? Math.round(v.compareAtPrice)
            : null,
          v.promotionalPrice !== null && v.promotionalPrice !== undefined
            ? Math.round(v.promotionalPrice)
            : null,
          safeMargin,
          v.currencyCode || "COP",
          Math.round(v.weightGrams || 450),
          JSON.stringify(v.dimensionsCm ?? { length: 12, width: 10, height: 14 }),
          v.requiresShipping ?? true,
          v.availableForSale ?? true,
          v.imageUrl ?? null,
          JSON.stringify(v.selectedOptions ?? []),
          prod.createdAt || new Date().toISOString(),
          prod.updatedAt || new Date().toISOString(),
        ],
      );
    }
  }

  // 5. Inventory Levels (enforces PostgreSQL CHECK constraints on accounting equation!)
  const levelIds = new Set<string>();
  for (const lvl of state.inventoryLevels ?? []) {
    if (!warehouseIds.has(lvl.warehouseId)) continue;
    levelIds.add(lvl.id);
    await client.query(
      `DELETE FROM inventory_levels WHERE id = $1 AND (variant_id <> $2 OR warehouse_id <> $3)`,
      [lvl.id, lvl.variantId, lvl.warehouseId],
    );
    await client.query(
      `INSERT INTO inventory_levels (
         id, product_id, variant_id, sku, warehouse_id, location_code,
         on_hand, available, committed, unavailable, reserved, damaged,
         quality_control, safety_stock, incoming, reorder_point, reorder_quantity,
         unit_cost_cop, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (variant_id, warehouse_id) DO UPDATE SET
         id = EXCLUDED.id,
         sku = EXCLUDED.sku,
         location_code = EXCLUDED.location_code,
         on_hand = EXCLUDED.on_hand,
         available = EXCLUDED.available,
         committed = EXCLUDED.committed,
         unavailable = EXCLUDED.unavailable,
         reserved = EXCLUDED.reserved,
         damaged = EXCLUDED.damaged,
         quality_control = EXCLUDED.quality_control,
         safety_stock = EXCLUDED.safety_stock,
         incoming = EXCLUDED.incoming,
         reorder_point = EXCLUDED.reorder_point,
         reorder_quantity = EXCLUDED.reorder_quantity,
         unit_cost_cop = EXCLUDED.unit_cost_cop,
         updated_at = EXCLUDED.updated_at`,
      [
        lvl.id,
        lvl.productId,
        lvl.variantId,
        lvl.sku,
        lvl.warehouseId,
        lvl.locationCode || "A-01-01",
        Math.round(lvl.onHand),
        Math.round(lvl.available),
        Math.round(lvl.committed),
        Math.round(lvl.unavailable),
        Math.round(lvl.reserved),
        Math.round(lvl.damaged),
        Math.round(lvl.qualityControl),
        Math.round(lvl.safetyStock),
        Math.round(lvl.incoming),
        Math.round(lvl.reorderPoint),
        Math.round(lvl.reorderQuantity),
        Math.round(lvl.unitCost || 0),
        lvl.updatedAt || new Date().toISOString(),
      ],
    );
  }
  if (levelIds.size > 0) {
    await client.query(
      `DELETE FROM inventory_levels WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(levelIds)],
    );
  }

  // 6. Inventory Movements (Append-Only Ledger — sync latest 15 entries per tx for sub-second latency)
  for (const mov of (state.inventoryMovements ?? []).slice(0, 15)) {
    await client.query(
      `INSERT INTO inventory_movements (
         id, reference, product_id, variant_id, sku, warehouse_id,
         previous_on_hand, new_on_hand, previous_available, new_available,
         quantity_delta, category, reason, related_document_id, related_document_ref,
         user_responsible, correlation_id, transaction_reference, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (id) DO NOTHING`,
      [
        mov.id,
        mov.reference,
        mov.productId,
        mov.variantId,
        mov.sku,
        mov.warehouseId,
        Math.round(mov.previousOnHand),
        Math.round(mov.newOnHand),
        Math.round(mov.previousAvailable),
        Math.round(mov.newAvailable),
        Math.round(mov.quantityDelta),
        mov.category,
        mov.reason,
        mov.relatedDocumentId ?? null,
        mov.relatedDocumentRef ?? null,
        mov.userResponsible,
        mov.correlationId,
        mov.transactionReference,
        mov.timestamp || new Date().toISOString(),
      ],
    );
  }

  // 7. Inventory Reservations
  for (const res of (state.reservations ?? []).slice(0, 150)) {
    await client.query(
      `INSERT INTO inventory_reservations (
         id, cart_id, order_id, variant_id, sku, warehouse_id,
         quantity, status, expires_at, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         expires_at = EXCLUDED.expires_at`,
      [
        res.id,
        res.cartId ?? null,
        res.orderId ?? null,
        res.variantId,
        res.sku,
        res.warehouseId,
        Math.max(1, Math.round(res.quantity)),
        res.status,
        res.expiresAt,
        res.createdAt || new Date().toISOString(),
      ],
    );
  }

  // 8. Stock Transfers & Purchase Orders
  for (const trf of state.stockTransfers ?? []) {
    await client.query(
      `INSERT INTO stock_transfers (
         id, reference, source_warehouse_id, destination_warehouse_id,
         status, notes, created_by, approved_by, lines, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         lines = EXCLUDED.lines,
         updated_at = EXCLUDED.updated_at`,
      [
        trf.id,
        trf.reference,
        trf.sourceWarehouseId,
        trf.destinationWarehouseId,
        trf.status,
        trf.notes ?? null,
        trf.createdBy,
        trf.approvedBy ?? null,
        JSON.stringify(trf.lines ?? []),
        trf.createdAt,
        trf.updatedAt,
      ],
    );
  }

  for (const po of state.purchaseOrders ?? []) {
    await client.query(
      `INSERT INTO purchase_orders (
         id, reference, supplier_id, warehouse_id, status, currency,
         subtotal_cop, tax_total_cop, additional_costs_cop, total_cop,
         expected_delivery_at, notes, approved_by, lines, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         lines = EXCLUDED.lines,
         updated_at = EXCLUDED.updated_at`,
      [
        po.id,
        po.reference,
        po.supplierId,
        po.warehouseId,
        po.status,
        po.currency || "COP",
        Math.round(po.subtotal || 0),
        Math.round(po.taxTotal || 0),
        Math.round(po.additionalCosts || 0),
        Math.round(po.total || 0),
        po.expectedDeliveryDate ?? null,
        po.notes ?? null,
        po.approvedBy ?? null,
        JSON.stringify(po.lines ?? []),
        po.createdAt,
        po.updatedAt,
      ],
    );
  }

  // 9. Customers & Customer Addresses
  await client.query(`DELETE FROM customers`) .catch(() => undefined);
  for (const cust of state.customers ?? []) {
    await client.query(
      `INSERT INTO customers (
         id, email, first_name, last_name, phone, document_type, document_number,
         company_name, is_wholesale, marketing_consent, whatsapp_consent,
         tags, segments, addresses, internal_notes, total_orders, total_spent_cop,
         created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14::jsonb,$15,$16,$17,$18,$19)
       ON CONFLICT (id) DO UPDATE SET
         email = EXCLUDED.email,
         first_name = EXCLUDED.first_name,
         last_name = EXCLUDED.last_name,
         phone = EXCLUDED.phone,
         document_type = EXCLUDED.document_type,
         document_number = EXCLUDED.document_number,
         company_name = EXCLUDED.company_name,
         is_wholesale = EXCLUDED.is_wholesale,
         marketing_consent = EXCLUDED.marketing_consent,
         tags = EXCLUDED.tags,
         addresses = EXCLUDED.addresses,
         internal_notes = EXCLUDED.internal_notes,
         total_orders = EXCLUDED.total_orders,
         total_spent_cop = EXCLUDED.total_spent_cop,
         updated_at = EXCLUDED.updated_at`,
      [
        cust.id,
        cust.email,
        cust.firstName,
        cust.lastName,
        cust.phone,
        cust.documentType || "CC",
        cust.documentNumber || "PENDIENTE",
        cust.companyName ?? null,
        Boolean(cust.isWholesale),
        Boolean(cust.marketingConsent),
        Boolean(cust.whatsappConsent),
        JSON.stringify(cust.tags ?? []),
        JSON.stringify(cust.segments ?? []),
        JSON.stringify(cust.addresses ?? []),
        cust.internalNotes ?? null,
        Math.round(cust.totalOrders || 0),
        Math.round(cust.totalSpentCop || 0),
        cust.createdAt || new Date().toISOString(),
        cust.updatedAt || new Date().toISOString(),
      ],
    );
  }

  // 10. Orders, Order Items, Order Allocations
  const orderIds = new Set<string>();
  for (const ord of state.orders ?? []) {
    orderIds.add(ord.id);
    await client.query(
      `INSERT INTO orders (
         id, order_number, tracking_token, source, customer_id, customer_name,
         customer_email, customer_phone, customer_document, shipping_address,
         status, payment_status, payment_lifecycle_status, fulfillment_status,
         fulfillment_lifecycle_status, currency_code, subtotal_cop, discount_total_cop,
         discount_code, tax_total_cop, shipping_cost_cop, internal_carrier_cost_cop,
         total_cop, amount_due_now_cop, paid_amount_cop, remaining_balance_on_delivery_cop,
         cod_control, payment_provider, payment_method_label, payment_transaction_ref,
         external_provider_ref, invoice_reference, notes, internal_notes,
         tags, items, allocations, timeline, created_at, updated_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,
         $17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27::jsonb,$28,$29,$30,
         $31,$32,$33,$34,$35::jsonb,$36::jsonb,$37::jsonb,$38::jsonb,$39,$40
       )
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         payment_status = EXCLUDED.payment_status,
         payment_lifecycle_status = EXCLUDED.payment_lifecycle_status,
         fulfillment_status = EXCLUDED.fulfillment_status,
         fulfillment_lifecycle_status = EXCLUDED.fulfillment_lifecycle_status,
         paid_amount_cop = EXCLUDED.paid_amount_cop,
         remaining_balance_on_delivery_cop = EXCLUDED.remaining_balance_on_delivery_cop,
         cod_control = EXCLUDED.cod_control,
         external_provider_ref = EXCLUDED.external_provider_ref,
         invoice_reference = EXCLUDED.invoice_reference,
         internal_notes = EXCLUDED.internal_notes,
         tags = EXCLUDED.tags,
         items = EXCLUDED.items,
         allocations = EXCLUDED.allocations,
         timeline = EXCLUDED.timeline,
         updated_at = EXCLUDED.updated_at`,
      [
        ord.id,
        ord.orderNumber,
        ord.trackingToken,
        ord.source || "ONLINE",
        ord.customerId,
        ord.customerName,
        ord.customerEmail,
        ord.customerPhone,
        ord.customerDocument,
        JSON.stringify(ord.shippingAddress),
        ord.status,
        ord.paymentStatus,
        ord.paymentLifecycleStatus ?? ord.paymentStatus.toUpperCase(),
        ord.fulfillmentStatus,
        ord.fulfillmentLifecycleStatus ?? ord.fulfillmentStatus.toUpperCase(),
        ord.currencyCode || "COP",
        Math.max(0, Math.round(ord.subtotal)),
        Math.max(0, Math.round(ord.discountTotal || 0)),
        ord.discountCode ?? null,
        Math.round(ord.taxTotal || 0),
        Math.max(0, Math.round(ord.shippingCost || 0)),
        Math.max(0, Math.round(ord.internalCarrierCostCop ?? ord.shippingCost ?? 0)),
        Math.max(0, Math.round(ord.total)),
        Math.max(0, Math.round(ord.amountDueNowCop ?? ord.total)),
        Math.max(0, Math.round(ord.paidAmountCop ?? 0)),
        Math.max(0, Math.round(ord.remainingBalanceOnDeliveryCop ?? 0)),
        ord.codControl ? JSON.stringify(ord.codControl) : null,
        ord.paymentProvider,
        ord.paymentMethodLabel,
        ord.paymentTransactionRef,
        ord.externalProviderRef ?? null,
        ord.invoiceReference ?? null,
        ord.notes ?? null,
        ord.internalNotes ?? null,
        JSON.stringify(ord.tags ?? []),
        JSON.stringify(ord.items ?? []),
        JSON.stringify(ord.allocations ?? []),
        JSON.stringify(ord.timeline ?? []),
        ord.createdAt || new Date().toISOString(),
        ord.updatedAt || new Date().toISOString(),
      ],
    );

    for (const item of ord.items ?? []) {
      await client.query(
        `INSERT INTO order_items (
           id, order_id, product_id, variant_id, sku, product_title, variant_title,
           business_line_snapshot, category_snapshot, presentation_snapshot,
           units_per_pack_snapshot, quantity, fulfilled_quantity, returned_quantity,
           unit_cost_snapshot_cop, unit_price_snapshot_cop, discount_snapshot_cop,
           tax_rate_snapshot, line_total_cop, is_bundle
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         ON CONFLICT (id) DO UPDATE SET
           fulfilled_quantity = EXCLUDED.fulfilled_quantity,
           returned_quantity = EXCLUDED.returned_quantity`,
        [
          item.id,
          ord.id,
          item.productId,
          item.variantId,
          item.sku,
          item.productTitle,
          item.variantTitle,
          item.businessLineSnapshot ?? "WATER_FILTERS",
          item.categorySnapshot ?? "General",
          item.presentationSnapshot ?? item.variantTitle,
          Math.max(1, Math.round(item.unitsPerPackSnapshot ?? 1)),
          Math.max(1, Math.round(item.quantity)),
          Math.round(item.fulfilledQuantity || 0),
          Math.round(item.returnedQuantity || 0),
          Math.round(item.unitCostSnapshot || 0),
          Math.round(item.unitPriceSnapshot || 0),
          Math.round(item.discountSnapshot || 0),
          item.taxRateSnapshot ?? 19,
          Math.round(item.lineTotal || 0),
          Boolean(item.isBundle),
        ],
      );
    }

    for (const alloc of ord.allocations ?? []) {
      await client.query(
        `INSERT INTO order_allocations (
           id, order_id, order_item_id, variant_id, sku, warehouse_id, quantity, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status`,
        [
          alloc.id,
          ord.id,
          alloc.orderItemId,
          alloc.variantId,
          alloc.sku,
          alloc.warehouseId,
          Math.max(1, Math.round(alloc.quantity)),
          alloc.status,
        ],
      );
    }
  }
  if (orderIds.size === 0) {
    await client.query(`DELETE FROM orders`).catch(() => undefined);
  } else {
    await client.query(
      `DELETE FROM orders WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(orderIds)],
    );
  }

  // 11. Payments, Webhook Events & Idempotency Keys
  for (const pay of state.payments ?? []) {
    if (!orderIds.has(pay.orderId)) continue;
    await client.query(
      `INSERT INTO payments (
         id, order_id, order_number, reference, provider, environment,
         external_transaction_id, payment_method_type, amount_cop, amount_in_cents,
         currency_code, integrity_signature, status, settlement_status,
         disbursement_reference, settled_at, finalized_at, merchant_id,
         merchant_legal_name, reconciliation_attempts, last_reconciled_at,
         error_message, history, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23::jsonb,$24,$25)
       ON CONFLICT (id) DO UPDATE SET
         external_transaction_id = EXCLUDED.external_transaction_id,
         status = EXCLUDED.status,
         settlement_status = EXCLUDED.settlement_status,
         disbursement_reference = EXCLUDED.disbursement_reference,
         settled_at = EXCLUDED.settled_at,
         finalized_at = EXCLUDED.finalized_at,
         reconciliation_attempts = EXCLUDED.reconciliation_attempts,
         last_reconciled_at = EXCLUDED.last_reconciled_at,
         error_message = EXCLUDED.error_message,
         history = EXCLUDED.history,
         updated_at = EXCLUDED.updated_at`,
      [
        pay.id,
        pay.orderId,
        pay.orderNumber,
        pay.reference,
        pay.provider,
        pay.environment,
        pay.externalTransactionId ?? null,
        pay.paymentMethodType,
        Math.max(0, Math.round(pay.amountCop)),
        Math.max(0, Math.round(pay.amountInCents)),
        pay.currencyCode || "COP",
        pay.integritySignature,
        pay.status,
        pay.settlementStatus,
        pay.disbursementReference ?? null,
        pay.settledAt ?? null,
        pay.finalizedAt ?? null,
        pay.merchantId ?? null,
        pay.merchantLegalName ?? null,
        Math.round(pay.reconciliationAttempts || 0),
        pay.lastReconciledAt ?? null,
        pay.errorMessage ?? null,
        JSON.stringify(pay.history ?? []),
        pay.createdAt,
        pay.updatedAt,
      ],
    );
  }

  for (const whEvt of (state.webhookEvents ?? []).slice(0, 5)) {
    await client.query(
      `INSERT INTO webhook_events (
         id, event_id, provider, event_type, reference, external_transaction_id,
         status_received, amount_in_cents, currency, signature_valid,
         processed, duplicate_ignored, error_message, received_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (id) DO NOTHING`,
      [
        whEvt.id,
        whEvt.eventId,
        whEvt.provider,
        whEvt.eventType,
        whEvt.reference ?? null,
        whEvt.externalTransactionId ?? null,
        whEvt.statusReceived ?? null,
        whEvt.amountInCents !== null && whEvt.amountInCents !== undefined
          ? Math.round(whEvt.amountInCents)
          : null,
        whEvt.currency ?? null,
        Boolean(whEvt.signatureValid),
        Boolean(whEvt.processed),
        Boolean(whEvt.duplicateIgnored),
        whEvt.errorMessage ?? null,
        whEvt.receivedAt || new Date().toISOString(),
      ],
    );
  }

  for (const idemKey of (state.processedIdempotencyKeys ?? []).slice(-5)) {
    await client.query(
      `INSERT INTO idempotency_keys (idempotency_key, processed_at)
       VALUES ($1, NOW())
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [idemKey],
    );
  }

  // 12. Shipments & Return Requests
  for (const shp of state.shipments ?? []) {
    if (!orderIds.has(shp.orderId)) continue;
    await client.query(
      `INSERT INTO shipments (
         id, shipment_reference, order_id, order_number, warehouse_id, warehouse_name,
         customer_name, customer_phone, destination_city, destination_department,
         destination_address, carrier_code, carrier_name, carrier_service,
         tracking_number, tracking_url, shipping_label_url, status,
         dispatched_at, estimated_delivery_at, actual_delivery_at,
         shipping_cost_cop, declared_value_cop, sync_status, packages, events,
         created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25::jsonb,$26::jsonb,$27,$28)
       ON CONFLICT (id) DO UPDATE SET
         tracking_number = EXCLUDED.tracking_number,
         tracking_url = EXCLUDED.tracking_url,
         status = EXCLUDED.status,
         dispatched_at = EXCLUDED.dispatched_at,
         actual_delivery_at = EXCLUDED.actual_delivery_at,
         events = EXCLUDED.events,
         updated_at = EXCLUDED.updated_at`,
      [
        shp.id,
        shp.shipmentReference,
        shp.orderId,
        shp.orderNumber,
        shp.warehouseId,
        shp.warehouseName,
        shp.customerName,
        shp.customerPhone,
        shp.destinationCity,
        shp.destinationDepartment,
        shp.destinationAddress,
        shp.carrierCode,
        shp.carrierName,
        shp.carrierService,
        shp.trackingNumber ?? null,
        shp.trackingUrl ?? null,
        shp.shippingLabelUrl,
        shp.status,
        shp.dispatchedAt ?? null,
        shp.estimatedDeliveryAt ?? null,
        shp.actualDeliveryAt ?? null,
        Math.round(shp.shippingCost || 0),
        Math.round(shp.declaredValue || 0),
        shp.syncStatus,
        JSON.stringify(shp.packages ?? []),
        JSON.stringify(shp.events ?? []),
        shp.createdAt,
        shp.updatedAt,
      ],
    );
  }

  for (const rma of state.returns ?? []) {
    await client.query(
      `INSERT INTO return_requests (
         id, rma_reference, order_id, order_number, customer_id, customer_name,
         status, reason, resolution_type, refund_amount_cop, items, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         refund_amount_cop = EXCLUDED.refund_amount_cop,
         items = EXCLUDED.items,
         updated_at = EXCLUDED.updated_at`,
      [
        rma.id,
        rma.rmaReference,
        rma.orderId,
        rma.orderNumber,
        rma.customerId,
        rma.customerName,
        rma.status,
        rma.reason,
        rma.resolutionType,
        Math.round(rma.refundAmountCop || 0),
        JSON.stringify(rma.items ?? []),
        rma.createdAt,
        rma.updatedAt,
      ],
    );
  }

  // 13. Discounts, Customer Reviews, Staff Accounts, Revoked Sessions, Abandoned Carts
  const discountIds = new Set<string>();
  for (const disc of state.discounts ?? []) {
    discountIds.add(disc.id);
    await client.query(
      `INSERT INTO discounts (
         id, code, title, description, type, value, min_purchase_amount_cop,
         min_quantity, customer_eligibility, usage_limit, usage_count, active,
         starts_at, expires_at, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (id) DO UPDATE SET
         usage_count = EXCLUDED.usage_count,
         active = EXCLUDED.active`,
      [
        disc.id,
        disc.code,
        disc.title,
        disc.description,
        disc.type,
        disc.value,
        Math.round(disc.minPurchaseAmountCop || 0),
        Math.round(disc.minQuantity || 1),
        disc.customerEligibility || "ALL",
        disc.usageLimit ?? null,
        Math.round(disc.usageCount || 0),
        Boolean(disc.active),
        disc.startsAt,
        disc.expiresAt ?? null,
        disc.createdAt,
      ],
    );
  }
  if (discountIds.size > 0) {
    await client.query(
      `DELETE FROM discounts WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(discountIds)],
    );
  }

  // Only sync real/recent customer reviews per transaction (avoiding 357 sequential round-trips on every product edit)
  const recentReviewsToSync = (state.reviews ?? [])
    .filter((r) => !r.id.startsWith("sim-rev-"))
    .slice(0, 20);
  for (const rev of recentReviewsToSync) {
    await client.query(
      `INSERT INTO customer_reviews (
         id, product_id, product_handle, product_title, variant_title,
         business_line, category, rating, title, comment,
         customer_display_name, customer_email, city, order_id, order_number,
         verified_purchase, status, photo_url, photo_caption, helpful_count,
         created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         helpful_count = EXCLUDED.helpful_count,
         updated_at = EXCLUDED.updated_at`,
      [
        rev.id,
        rev.productId,
        rev.productHandle,
        rev.productTitle,
        rev.variantTitle,
        rev.businessLine || "WATER_FILTERS",
        rev.category || "General",
        Math.min(5, Math.max(1, Math.round(rev.rating))),
        rev.title,
        rev.comment,
        rev.customerDisplayName,
        rev.customerEmail,
        rev.city,
        rev.orderId ?? null,
        rev.orderNumber ?? null,
        Boolean(rev.verifiedPurchase),
        rev.status,
        rev.photoUrl ?? null,
        rev.photoCaption ?? null,
        Math.round(rev.helpfulCount || 0),
        rev.createdAt,
        rev.updatedAt,
      ],
    );
  }

  const staffIds = new Set<string>();
  for (const stf of state.staffAccounts ?? []) {
    staffIds.add(stf.id);
    await client.query(
      `INSERT INTO staff_accounts (
         id, email, name, role, assigned_warehouse_id, active,
         mfa_method, has_totp_configured, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (id) DO UPDATE SET
         email = EXCLUDED.email,
         name = EXCLUDED.name,
         role = EXCLUDED.role,
         assigned_warehouse_id = EXCLUDED.assigned_warehouse_id,
         active = EXCLUDED.active,
         mfa_method = EXCLUDED.mfa_method,
         has_totp_configured = EXCLUDED.has_totp_configured,
         updated_at = EXCLUDED.updated_at`,
      [
        stf.id,
        stf.email,
        stf.name,
        stf.role,
        stf.assignedWarehouseId ?? null,
        Boolean(stf.active),
        stf.totpSecret ? "TOTP" : "STATIC_PIN",
        Boolean(stf.totpSecret),
        stf.createdAt,
        stf.updatedAt,
      ],
    );
  }
  if (staffIds.size > 0) {
    await client.query(
      `DELETE FROM staff_accounts WHERE NOT (id = ANY($1::text[]))`,
      [Array.from(staffIds)],
    );
  }

  for (const jti of (state.revokedSessionIds ?? []).slice(-5)) {
    await client.query(
      `INSERT INTO revoked_sessions (jti, revoked_at)
       VALUES ($1, NOW())
       ON CONFLICT (jti) DO NOTHING`,
      [jti],
    );
  }

  for (const ac of state.abandonedCarts ?? []) {
    const tokenHash = crypto
      .createHash("sha256")
      .update(ac.recoveryToken || ac.id, "utf8")
      .digest("hex");
    await client.query(
      `INSERT INTO abandoned_carts (
         id, session_id, customer_id, customer_email, customer_name, customer_phone,
         marketing_consent, unsubscribed, status, items, subtotal_cop, total_quantity,
         recovery_token_hash, reminders_sent, scheduled_emails, last_activity_at,
         abandoned_at, recovered_at, converted_order_id, converted_order_number,
         recovered_revenue_cop, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14::jsonb,$15::jsonb,$16,$17,$18,$19,$20,$21,$22,$23)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         unsubscribed = EXCLUDED.unsubscribed,
         items = EXCLUDED.items,
         subtotal_cop = EXCLUDED.subtotal_cop,
         total_quantity = EXCLUDED.total_quantity,
         reminders_sent = EXCLUDED.reminders_sent,
         scheduled_emails = EXCLUDED.scheduled_emails,
         last_activity_at = EXCLUDED.last_activity_at,
         abandoned_at = EXCLUDED.abandoned_at,
         recovered_at = EXCLUDED.recovered_at,
         converted_order_id = EXCLUDED.converted_order_id,
         converted_order_number = EXCLUDED.converted_order_number,
         recovered_revenue_cop = EXCLUDED.recovered_revenue_cop,
         updated_at = EXCLUDED.updated_at`,
      [
        ac.id,
        ac.sessionId,
        ac.customerId ?? null,
        ac.customerEmail,
        ac.customerName,
        ac.customerPhone ?? null,
        Boolean(ac.marketingConsent),
        Boolean(ac.unsubscribed),
        ac.status,
        JSON.stringify(ac.items ?? []),
        Math.round(ac.subtotalCop || 0),
        Math.round(ac.totalQuantity || 0),
        tokenHash,
        JSON.stringify(ac.remindersSent ?? []),
        JSON.stringify(ac.scheduledEmails ?? []),
        ac.lastActivityAt,
        ac.abandonedAt ?? null,
        ac.recoveredAt ?? null,
        ac.convertedOrderId ?? null,
        ac.convertedOrderNumber ?? null,
        Math.round(ac.recoveredRevenueCop || 0),
        ac.createdAt,
        ac.updatedAt,
      ],
    );
  }

  // 14. Audit Logs, Notifications, Outbox Events (sync latest 10 append-only entries per tx)
  for (const aud of (state.auditLogs ?? []).slice(0, 10)) {
    await client.query(
      `INSERT INTO audit_logs (
         id, actor_email, actor_role, action, entity_type, entity_id, summary, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [
        aud.id,
        aud.actorEmail,
        aud.actorRole,
        aud.action,
        aud.entityType,
        aud.entityId,
        aud.summary,
        aud.createdAt,
      ],
    );
  }

  for (const notif of (state.notifications ?? []).slice(0, 5)) {
    await client.query(
      `INSERT INTO notifications (
         id, idempotency_key, channel, recipient, event_trigger, title, body, read, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [
        notif.id,
        notif.idempotencyKey,
        notif.channel,
        notif.recipient,
        notif.eventTrigger,
        notif.title,
        notif.body,
        Boolean(notif.read),
        notif.createdAt,
      ],
    );
  }

  for (const evt of (state.outboxEvents ?? []).slice(0, 5)) {
    await client.query(
      `INSERT INTO outbox_events (id, event_name, payload, created_at)
       VALUES ($1,$2,$3::jsonb,$4)
       ON CONFLICT (id) DO NOTHING`,
      [evt.id, evt.event, JSON.stringify(evt.data ?? {}), evt.createdAt],
    );
  }
}

/**
 * Synchronous cold-start bridge for `commerceDb.read()`: fetches the authoritative
 * `commerce_state_store` row from PostgreSQL when a cold-started function calls `read()`
 * before an async transaction has hydrated `this.state`.
 */
export function fetchPostgresStateSync(tenantId = "samba_pet_prod"): {
  ok: boolean;
  found: boolean;
  version?: number;
  updatedMs?: number;
  state?: CommerceDatabaseState;
  error?: string;
} {
  // Fast < 0.1 ms short-circuit when PostgreSQL circuit breaker is open (quota exceeded / network down)
  if (isPostgresCircuitOpen()) {
    return {
      ok: false,
      found: false,
      error: "PG_CIRCUIT_BREAKER_OPEN",
    };
  }
  try {
    ensureEnvLocalLoaded();
    const bridgeScript = path.join(
      process.cwd(),
      "lib",
      "commerce",
      "postgres-sync-bridge.mjs",
    );
    if (!fs.existsSync(/*turbopackIgnore: true*/ bridgeScript)) {
      tripPostgresCircuitBreaker("BRIDGE_NOT_FOUND");
      return { ok: false, found: false, error: "BRIDGE_NOT_FOUND" };
    }
    const rawOut = execFileSync(process.execPath, [bridgeScript, "read", tenantId], {
      cwd: process.cwd(),
      env: process.env,
      timeout: 3500,
    }).toString("utf8");
    const parsed = JSON.parse(rawOut.trim()) as {
      ok: boolean;
      found?: boolean;
      version?: number;
      updatedMs?: number;
      state?: CommerceDatabaseState;
      error?: string;
    };
    if (!parsed.ok) {
      tripPostgresCircuitBreaker(parsed.error ?? "PG_SYNC_BRIDGE_ERROR");
    }
    return {
      ok: Boolean(parsed.ok),
      found: Boolean(parsed.found),
      version: parsed.version,
      updatedMs: parsed.updatedMs,
      state: parsed.state,
      error: parsed.error,
    };
  } catch (err) {
    const cleanErr = sanitizeDatabaseError(err);
    tripPostgresCircuitBreaker(cleanErr);
    return {
      ok: false,
      found: false,
      error: cleanErr,
    };
  }
}

/**
 * Verifies live PostgreSQL connectivity, applied schema migrations, and normalized
 * relational table counts without exposing credentials.
 */
export async function verifyPostgresDatabaseHealth(): Promise<{
  ok: boolean;
  database: string | null;
  schema: string | null;
  pgVersion: string | null;
  migrationVersion: string | null;
  migrationChecksum: string | null;
  stateVersion: number | null;
  latencyMs: number;
  tableCounts: Record<string, number>;
  error: string | null;
}> {
  const t0 = Date.now();
  if (isPostgresCircuitOpen()) {
    return {
      ok: false,
      database: null,
      schema: null,
      pgVersion: null,
      migrationVersion: null,
      migrationChecksum: null,
      stateVersion: null,
      latencyMs: Date.now() - t0,
      tableCounts: {},
      error: "PG_CIRCUIT_BREAKER_OPEN",
    };
  }
  try {
    await ensurePostgresMigrationsApplied();
    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      const metaRes = await client.query(
        `SELECT current_database() AS db,
                current_schema() AS schema,
                current_setting('server_version') AS pg_version`,
      );
      const migRes = await client.query(
        `SELECT version, checksum FROM schema_migrations ORDER BY applied_at DESC LIMIT 1`,
      );
      const stateRes = await client.query(
        `SELECT version FROM commerce_state_store WHERE id IN ('samba_pet_prod', 'samba_pet_preview', 'singleton') ORDER BY updated_at DESC LIMIT 1`,
      );
      const countsRes = await client.query(`
        SELECT
          (SELECT COUNT(*)::int FROM warehouses) AS warehouses,
          (SELECT COUNT(*)::int FROM suppliers) AS suppliers,
          (SELECT COUNT(*)::int FROM products) AS products,
          (SELECT COUNT(*)::int FROM product_variants) AS product_variants,
          (SELECT COUNT(*)::int FROM inventory_levels) AS inventory_levels,
          (SELECT COUNT(*)::int FROM inventory_movements) AS inventory_movements,
          (SELECT COUNT(*)::int FROM customers) AS customers,
          (SELECT COUNT(*)::int FROM orders) AS orders,
          (SELECT COUNT(*)::int FROM order_items) AS order_items,
          (SELECT COUNT(*)::int FROM payments) AS payments,
          (SELECT COUNT(*)::int FROM shipments) AS shipments,
          (SELECT COUNT(*)::int FROM discounts) AS discounts,
          (SELECT COUNT(*)::int FROM customer_reviews) AS customer_reviews,
          (SELECT COUNT(*)::int FROM staff_accounts) AS staff_accounts,
          (SELECT COUNT(*)::int FROM audit_logs) AS audit_logs
      `);

      return {
        ok: true,
        database: metaRes.rows[0]?.db ?? null,
        schema: metaRes.rows[0]?.schema ?? null,
        pgVersion: metaRes.rows[0]?.pg_version ?? null,
        migrationVersion: migRes.rows[0]?.version ?? null,
        migrationChecksum: migRes.rows[0]?.checksum ?? null,
        stateVersion: stateRes.rows[0] ? Number(stateRes.rows[0].version) : null,
        latencyMs: Date.now() - t0,
        tableCounts: countsRes.rows[0] ?? {},
        error: null,
      };
    } finally {
      client.release();
    }
    } catch (err) {
      return {
        ok: false,
        database: null,
        schema: null,
        pgVersion: null,
        migrationVersion: null,
        migrationChecksum: null,
        stateVersion: null,
        latencyMs: Date.now() - t0,
        tableCounts: {},
        error: sanitizeDatabaseError(err),
      };
    }
}

/**
 * Acquires or renews a distributed PostgreSQL sync lease with expiration TTL
 * so concurrent cron/reconciliation requests across serverless instances coalesce cleanly.
 */
export async function tryAcquirePostgresDistributedLease(input: {
  leaseKey: string;
  holderId: string;
  ttlMs?: number;
}): Promise<{
  acquired: boolean;
  holderId: string;
  cursorIso: string | null;
}> {
  const ttlMs = Math.max(1_000, input.ttlMs ?? 25_000);
  if (!isPostgresConfigured() || isPostgresCircuitOpen() || Boolean(process.env.NODE_TEST_CONTEXT)) {
    return { acquired: true, holderId: input.holderId, cursorIso: null };
  }
  try {
    await ensurePostgresMigrationsApplied();
    const pool = getPostgresPool();
    const expiresIso = new Date(Date.now() + ttlMs).toISOString();
    const res = await pool.query(
      `INSERT INTO distributed_sync_leases (lease_key, holder_id, expires_at, updated_at)
       VALUES ($1, $2, $3::timestamptz, NOW())
       ON CONFLICT (lease_key) DO UPDATE SET
         holder_id = EXCLUDED.holder_id,
         expires_at = EXCLUDED.expires_at,
         updated_at = NOW()
       WHERE distributed_sync_leases.expires_at <= NOW()
          OR distributed_sync_leases.holder_id = EXCLUDED.holder_id
       RETURNING holder_id, cursor_iso`,
      [input.leaseKey, input.holderId, expiresIso],
    );
    if (res.rows.length > 0) {
      return {
        acquired: true,
        holderId: res.rows[0].holder_id,
        cursorIso: res.rows[0].cursor_iso ?? null,
      };
    }
    return { acquired: false, holderId: input.holderId, cursorIso: null };
  } catch {
    return { acquired: false, holderId: input.holderId, cursorIso: null };
  }
}

export async function updatePostgresDistributedLeaseCursor(input: {
  leaseKey: string;
  holderId: string;
  cursorIso: string;
}): Promise<void> {
  if (!isPostgresConfigured() || isPostgresCircuitOpen() || Boolean(process.env.NODE_TEST_CONTEXT)) {
    return;
  }
  try {
    const pool = getPostgresPool();
    await pool.query(
      `UPDATE distributed_sync_leases
       SET cursor_iso = $3, updated_at = NOW()
       WHERE lease_key = $1 AND holder_id = $2`,
      [input.leaseKey, input.holderId, input.cursorIso],
    );
  } catch {
    // Non-fatal cursor update
  }
}
