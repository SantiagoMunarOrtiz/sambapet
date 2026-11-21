# Phase 2 — Enterprise PostgreSQL Database Architecture (`Filtros-Agua` · VIDECOL)

## 1. Architectural Principles

1. **Authoritative Single Source of Truth:** The Neon PostgreSQL database (`Filtros-Agua`) connected via Vercel (`DATABASE_URL` pooled / `DATABASE_URL_UNPOOLED` direct) is the sole authoritative persistence layer in production.
2. **Exact Integer Minor-Unit / COP Monetary Arithmetic:** All Colombian Peso (`COP`) amounts and centavo values (`amount_in_cents BIGINT`, `NUMERIC(14,2)`) are stored and validated using exact integer/decimal types—never IEEE-754 floating-point approximations.
3. **Database-Enforced Inventory Accounting Equation:** Every row in `inventory_levels` enforces at the PostgreSQL engine level:
   - `on_hand = available + committed + unavailable`
   - `unavailable = reserved + damaged + quality_control + safety_stock`
   - `on_hand >= 0 AND available >= 0 AND committed >= 0 AND reserved >= 0 AND damaged >= 0 AND quality_control >= 0 AND safety_stock >= 0`
4. **Immutable Audit & Movement Ledgers:** `inventory_movements`, `audit_logs`, and `webhook_events` are append-only ledgers protected by database triggers against unauthorized mutation or deletion.
5. **ACID Transactional Concurrency Control:** Multi-step operations (checkout order placement + stock reservation, payment webhook approval + stock commitment, late-payment stock conflict hold, stock transfers, purchase order WAC receipt, and RMA inspection) execute inside a single PostgreSQL transaction (`BEGIN ... COMMIT`) acquiring a row-level lock (`SELECT ... FOR UPDATE`) on the state coordinator and affected rows to prevent race conditions and overselling across concurrent Vercel Serverless instances.

---

## 2. Entity-Relationship Diagram (Mermaid ERD)

```mermaid
erDiagram
    WAREHOUSES ||--o{ INVENTORY_LEVELS : hosts
    WAREHOUSES ||--o{ INVENTORY_MOVEMENTS : records
    WAREHOUSES ||--o{ INVENTORY_RESERVATIONS : holds
    WAREHOUSES ||--o{ SHIPMENTS : dispatches
    WAREHOUSES ||--o{ PURCHASE_ORDERS : receives
    WAREHOUSES ||--o{ STOCK_TRANSFERS : transfers

    SUPPLIERS ||--o{ PRODUCTS : supplies
    SUPPLIERS ||--o{ PURCHASE_ORDERS : fulfills

    PRODUCTS ||--|{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ CUSTOMER_REVIEWS : receives
    PRODUCT_VARIANTS ||--o{ INVENTORY_LEVELS : stocked_in
    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : purchased_as

    CUSTOMERS ||--o{ CUSTOMER_ADDRESSES : has
    CUSTOMERS ||--o{ ORDERS : places
    CUSTOMERS ||--o{ ABANDONED_CARTS : initiates

    ORDERS ||--|{ ORDER_ITEMS : contains
    ORDERS ||--|{ ORDER_ALLOCATIONS : allocates
    ORDERS ||--o{ PAYMENTS : paid_via
    ORDERS ||--o{ SHIPMENTS : shipped_via
    ORDERS ||--o{ RETURN_REQUESTS : returned_via

    STAFF_ACCOUNTS ||--o{ AUDIT_LOGS : performs
```

---

## 3. Normalized Relational Schema Specification (`public` schema in `Filtros-Agua`)

### 3.1 Transactional Coordinator & Schema Migrations
- **`schema_migrations`**:
  - `version TEXT PRIMARY KEY`
  - `name TEXT NOT NULL`
  - `checksum TEXT NOT NULL`
  - `applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `execution_ms INTEGER NOT NULL DEFAULT 0`
- **`commerce_state_store`**:
  - `id TEXT PRIMARY KEY` (`'singleton'`)
  - `version BIGINT NOT NULL DEFAULT 1` (monotonic optimistic/pessimistic concurrency version counter)
  - `state_json JSONB NOT NULL` (complete transactional domain projection for sub-millisecond hydration)
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### 3.2 Catalog & Products Domain
- **`suppliers`**:
  - `id TEXT PRIMARY KEY`, `code TEXT UNIQUE NOT NULL`, `company_name TEXT NOT NULL`, `contact_person TEXT NOT NULL`, `email TEXT NOT NULL`, `telephone TEXT NOT NULL`, `address TEXT NOT NULL`, `city TEXT NOT NULL`, `country TEXT NOT NULL`, `currency TEXT NOT NULL DEFAULT 'COP'`, `lead_time_days INTEGER NOT NULL DEFAULT 7`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
- **`products`**:
  - `id TEXT PRIMARY KEY`, `reference TEXT UNIQUE NOT NULL`, `handle TEXT UNIQUE NOT NULL`, `title TEXT NOT NULL`, `description TEXT NOT NULL`, `description_html TEXT NOT NULL`, `brand TEXT NOT NULL`, `business_line TEXT NOT NULL` (`'WATER_FILTERS' | 'ECOLOGICAL_PRODUCTS'`), `product_type TEXT NOT NULL`, `status TEXT NOT NULL` (`'ACTIVE' | 'DRAFT' | 'ARCHIVED'`), `category TEXT NOT NULL`, `subcategory TEXT`, `supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL`, `tax_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 19.00`, `track_inventory BOOLEAN NOT NULL DEFAULT TRUE`, `tags JSONB NOT NULL DEFAULT '[]'`, `images JSONB NOT NULL DEFAULT '[]'`, `card_config JSONB`, `sustainability JSONB`, `technical_specs TEXT`, `installation_guide TEXT`, `capacity_info TEXT`, `warranty_info TEXT`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
  - Indexes: `idx_products_status_business_line (status, business_line)`, `idx_products_category (category)`
- **`product_variants`**:
  - `id TEXT PRIMARY KEY`, `product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE`, `sku TEXT UNIQUE NOT NULL`, `barcode TEXT`, `title TEXT NOT NULL`, `presentation_label TEXT`, `units_per_pack INTEGER NOT NULL DEFAULT 1`, `stock_unit_label TEXT NOT NULL DEFAULT 'unidad'`, `purchase_cost_cop BIGINT NOT NULL CHECK (purchase_cost_cop >= 0)`, `selling_price_cop BIGINT NOT NULL CHECK (selling_price_cop >= 0)`, `compare_at_price_cop BIGINT`, `promotional_price_cop BIGINT`, `profit_margin_percent NUMERIC(6,2) NOT NULL DEFAULT 0`, `currency_code TEXT NOT NULL DEFAULT 'COP'`, `weight_grams INTEGER NOT NULL DEFAULT 450`, `available_for_sale BOOLEAN NOT NULL DEFAULT TRUE`, `image_url TEXT`, `selected_options JSONB NOT NULL DEFAULT '[]'`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
  - Indexes: `idx_variants_product_id (product_id)`, `idx_variants_sku (sku)`
- **`customer_reviews`**:
  - `id TEXT PRIMARY KEY`, `product_id TEXT NOT NULL`, `product_handle TEXT NOT NULL`, `product_title TEXT NOT NULL`, `variant_title TEXT NOT NULL`, `business_line TEXT NOT NULL`, `category TEXT NOT NULL`, `rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5)`, `title TEXT NOT NULL`, `comment TEXT NOT NULL`, `customer_display_name TEXT NOT NULL`, `customer_email TEXT NOT NULL`, `city TEXT NOT NULL`, `order_id TEXT`, `order_number TEXT`, `verified_purchase BOOLEAN NOT NULL DEFAULT FALSE`, `status TEXT NOT NULL`, `photo_url TEXT`, `photo_caption TEXT`, `helpful_count INTEGER NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
  - Indexes: `idx_reviews_product_status (product_handle, status)`

### 3.3 Multi-Warehouse Inventory & Ledger Domain
- **`warehouses`**:
  - `id TEXT PRIMARY KEY`, `code TEXT UNIQUE NOT NULL`, `name TEXT NOT NULL`, `address TEXT NOT NULL`, `city TEXT NOT NULL`, `department TEXT NOT NULL`, `country TEXT NOT NULL DEFAULT 'Colombia'`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `priority INTEGER NOT NULL DEFAULT 1`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
- **`inventory_levels`**:
  - `id TEXT PRIMARY KEY`, `product_id TEXT NOT NULL`, `variant_id TEXT NOT NULL`, `sku TEXT NOT NULL`, `warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE`, `location_code TEXT NOT NULL`, `on_hand INTEGER NOT NULL`, `available INTEGER NOT NULL`, `committed INTEGER NOT NULL`, `unavailable INTEGER NOT NULL`, `reserved INTEGER NOT NULL`, `damaged INTEGER NOT NULL`, `quality_control INTEGER NOT NULL`, `safety_stock INTEGER NOT NULL`, `incoming INTEGER NOT NULL DEFAULT 0`, `reorder_point INTEGER NOT NULL DEFAULT 15`, `reorder_quantity INTEGER NOT NULL DEFAULT 50`, `unit_cost_cop BIGINT NOT NULL DEFAULT 0`, `updated_at TIMESTAMPTZ NOT NULL`
  - Constraints:
    - `UNIQUE (variant_id, warehouse_id)`
    - `CHECK (on_hand = available + committed + unavailable)`
    - `CHECK (unavailable = reserved + damaged + quality_control + safety_stock)`
    - `CHECK (on_hand >= 0 AND available >= 0 AND committed >= 0 AND reserved >= 0 AND damaged >= 0 AND quality_control >= 0 AND safety_stock >= 0 AND incoming >= 0)`
- **`inventory_movements`** (Immutable Ledger):
  - `id TEXT PRIMARY KEY`, `reference TEXT UNIQUE NOT NULL`, `product_id TEXT NOT NULL`, `variant_id TEXT NOT NULL`, `sku TEXT NOT NULL`, `warehouse_id TEXT NOT NULL`, `previous_on_hand INTEGER NOT NULL`, `new_on_hand INTEGER NOT NULL`, `previous_available INTEGER NOT NULL`, `new_available INTEGER NOT NULL`, `quantity_delta INTEGER NOT NULL`, `category TEXT NOT NULL`, `reason TEXT NOT NULL`, `related_document_id TEXT`, `related_document_ref TEXT`, `user_responsible TEXT NOT NULL`, `correlation_id TEXT NOT NULL`, `transaction_reference TEXT NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`
  - Indexes: `idx_movements_sku_created (sku, created_at DESC)`, `idx_movements_warehouse (warehouse_id, created_at DESC)`
- **`inventory_reservations`**:
  - `id TEXT PRIMARY KEY`, `cart_id TEXT`, `order_id TEXT`, `variant_id TEXT NOT NULL`, `sku TEXT NOT NULL`, `warehouse_id TEXT NOT NULL`, `quantity INTEGER NOT NULL CHECK (quantity > 0)`, `status TEXT NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`
  - Indexes: `idx_reservations_status_expires (status, expires_at)`, `idx_reservations_order (order_id)`
- **`stock_transfers`** & **`purchase_orders`**:
  - Full tracking of inter-warehouse transfers (`TRF-2026-XXXXXX`) and supplier purchase orders (`PO-2026-XXXXXX`) with line items and WAC cost updates.

### 3.4 Customers, Orders, Payments & Webhooks Domain
- **`customers`**:
  - `id TEXT PRIMARY KEY`, `email TEXT UNIQUE NOT NULL`, `first_name TEXT NOT NULL`, `last_name TEXT NOT NULL`, `phone TEXT NOT NULL`, `document_type TEXT NOT NULL`, `document_number TEXT NOT NULL`, `company_name TEXT`, `is_wholesale BOOLEAN NOT NULL DEFAULT FALSE`, `marketing_consent BOOLEAN NOT NULL DEFAULT TRUE`, `whatsapp_consent BOOLEAN NOT NULL DEFAULT TRUE`, `tags JSONB NOT NULL DEFAULT '[]'`, `segments JSONB NOT NULL DEFAULT '[]'`, `addresses JSONB NOT NULL DEFAULT '[]'`, `internal_notes TEXT`, `total_orders INTEGER NOT NULL DEFAULT 0`, `total_spent_cop BIGINT NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
- **`orders`**:
  - `id TEXT PRIMARY KEY`, `order_number TEXT UNIQUE NOT NULL`, `tracking_token TEXT NOT NULL`, `source TEXT NOT NULL`, `customer_id TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `customer_email TEXT NOT NULL`, `customer_phone TEXT NOT NULL`, `customer_document TEXT NOT NULL`, `shipping_address JSONB NOT NULL`, `status TEXT NOT NULL`, `payment_status TEXT NOT NULL`, `payment_lifecycle_status TEXT NOT NULL`, `fulfillment_status TEXT NOT NULL`, `fulfillment_lifecycle_status TEXT NOT NULL`, `currency_code TEXT NOT NULL DEFAULT 'COP'`, `subtotal_cop BIGINT NOT NULL`, `discount_total_cop BIGINT NOT NULL DEFAULT 0`, `discount_code TEXT`, `tax_total_cop BIGINT NOT NULL`, `shipping_cost_cop BIGINT NOT NULL DEFAULT 0`, `internal_carrier_cost_cop BIGINT NOT NULL DEFAULT 0`, `total_cop BIGINT NOT NULL`, `amount_due_now_cop BIGINT NOT NULL`, `paid_amount_cop BIGINT NOT NULL DEFAULT 0`, `remaining_balance_on_delivery_cop BIGINT NOT NULL DEFAULT 0`, `cod_control JSONB`, `payment_provider TEXT NOT NULL`, `payment_method_label TEXT NOT NULL`, `payment_transaction_ref TEXT UNIQUE NOT NULL`, `external_provider_ref TEXT`, `invoice_reference TEXT`, `notes TEXT`, `internal_notes TEXT`, `tags JSONB NOT NULL DEFAULT '[]'`, `items JSONB NOT NULL`, `allocations JSONB NOT NULL`, `timeline JSONB NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
  - Indexes: `idx_orders_number (order_number)`, `idx_orders_status (status, payment_status, fulfillment_status)`, `idx_orders_customer_email (customer_email)`, `idx_orders_payment_ref (payment_transaction_ref)`
- **`order_items`**:
  - Normalized order lines with immutable purchase cost, selling price, business line, category, and pack unit snapshots (`order_id REFERENCES orders(id) ON DELETE CASCADE`).
- **`payments`**:
  - `id TEXT PRIMARY KEY`, `order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `order_number TEXT NOT NULL`, `reference TEXT UNIQUE NOT NULL`, `provider TEXT NOT NULL`, `environment TEXT NOT NULL`, `external_transaction_id TEXT`, `payment_method_type TEXT NOT NULL`, `amount_cop BIGINT NOT NULL`, `amount_in_cents BIGINT NOT NULL`, `currency_code TEXT NOT NULL DEFAULT 'COP'`, `integrity_signature TEXT NOT NULL`, `status TEXT NOT NULL`, `settlement_status TEXT NOT NULL`, `disbursement_reference TEXT`, `settled_at TIMESTAMPTZ`, `finalized_at TIMESTAMPTZ`, `merchant_id TEXT`, `merchant_legal_name TEXT`, `reconciliation_attempts INTEGER NOT NULL DEFAULT 0`, `last_reconciled_at TIMESTAMPTZ`, `error_message TEXT`, `history JSONB NOT NULL DEFAULT '[]'`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
- **`webhook_events`**:
  - `id TEXT PRIMARY KEY`, `event_id TEXT NOT NULL`, `provider TEXT NOT NULL`, `event_type TEXT NOT NULL`, `reference TEXT`, `external_transaction_id TEXT`, `status_received TEXT`, `amount_in_cents BIGINT`, `currency TEXT`, `signature_valid BOOLEAN NOT NULL`, `processed BOOLEAN NOT NULL`, `duplicate_ignored BOOLEAN NOT NULL`, `error_message TEXT`, `received_at TIMESTAMPTZ NOT NULL`
- **`idempotency_keys`**:
  - `idempotency_key TEXT PRIMARY KEY`, `processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### 3.5 Shipping, Returns, Discounts & Abandoned Carts Domain
- **`shipments`**:
  - `id TEXT PRIMARY KEY`, `shipment_reference TEXT UNIQUE NOT NULL`, `order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE`, `order_number TEXT NOT NULL`, `warehouse_id TEXT NOT NULL`, `warehouse_name TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `customer_phone TEXT NOT NULL`, `destination_city TEXT NOT NULL`, `destination_department TEXT NOT NULL`, `destination_address TEXT NOT NULL`, `carrier_code TEXT NOT NULL`, `carrier_name TEXT NOT NULL`, `carrier_service TEXT NOT NULL`, `tracking_number TEXT`, `tracking_url TEXT`, `shipping_label_url TEXT NOT NULL`, `status TEXT NOT NULL`, `dispatched_at TIMESTAMPTZ`, `estimated_delivery_at TIMESTAMPTZ`, `actual_delivery_at TIMESTAMPTZ`, `shipping_cost_cop BIGINT NOT NULL DEFAULT 0`, `declared_value_cop BIGINT NOT NULL DEFAULT 0`, `sync_status TEXT NOT NULL`, `packages JSONB NOT NULL`, `events JSONB NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
- **`return_requests`**:
  - `id TEXT PRIMARY KEY`, `rma_reference TEXT UNIQUE NOT NULL`, `order_id TEXT NOT NULL`, `order_number TEXT NOT NULL`, `customer_id TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `status TEXT NOT NULL`, `reason TEXT NOT NULL`, `resolution_type TEXT NOT NULL`, `refund_amount_cop BIGINT NOT NULL DEFAULT 0`, `items JSONB NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
- **`discounts`**:
  - `id TEXT PRIMARY KEY`, `code TEXT UNIQUE NOT NULL`, `title TEXT NOT NULL`, `description TEXT NOT NULL`, `type TEXT NOT NULL`, `value NUMERIC(14,2) NOT NULL`, `min_purchase_amount_cop BIGINT NOT NULL DEFAULT 0`, `min_quantity INTEGER NOT NULL DEFAULT 1`, `customer_eligibility TEXT NOT NULL`, `usage_limit INTEGER`, `usage_count INTEGER NOT NULL DEFAULT 0`, `active BOOLEAN NOT NULL DEFAULT TRUE`, `starts_at TIMESTAMPTZ NOT NULL`, `expires_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL`
- **`abandoned_carts`**:
  - `id TEXT PRIMARY KEY`, `session_id TEXT NOT NULL`, `customer_id TEXT`, `customer_email TEXT NOT NULL`, `customer_name TEXT NOT NULL`, `customer_phone TEXT`, `marketing_consent BOOLEAN NOT NULL`, `unsubscribed BOOLEAN NOT NULL DEFAULT FALSE`, `status TEXT NOT NULL`, `items JSONB NOT NULL`, `subtotal_cop BIGINT NOT NULL`, `total_quantity INTEGER NOT NULL`, `recovery_token_hash TEXT NOT NULL`, `reminders_sent JSONB NOT NULL`, `scheduled_emails JSONB NOT NULL`, `last_activity_at TIMESTAMPTZ NOT NULL`, `abandoned_at TIMESTAMPTZ`, `recovered_at TIMESTAMPTZ`, `converted_order_id TEXT`, `converted_order_number TEXT`, `recovered_revenue_cop BIGINT NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`

### 3.6 Administration, RBAC, Rate Limiting & Audit Logs Domain
- **`staff_accounts`**:
  - `id TEXT PRIMARY KEY`, `email TEXT UNIQUE NOT NULL`, `name TEXT NOT NULL`, `role TEXT NOT NULL`, `assigned_warehouse_id TEXT`, `active BOOLEAN NOT NULL DEFAULT TRUE`, `mfa_method TEXT NOT NULL DEFAULT 'STATIC_PIN'`, `has_totp_configured BOOLEAN NOT NULL DEFAULT FALSE`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
- **`revoked_sessions`**:
  - `jti TEXT PRIMARY KEY`, `revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **`rate_limit_buckets`**:
  - `bucket_key TEXT PRIMARY KEY`, `bucket_type TEXT NOT NULL` (`'LOGIN' | 'ENDPOINT'`), `failures INTEGER NOT NULL DEFAULT 0`, `locked_until_ms BIGINT NOT NULL DEFAULT 0`, `timestamps_json JSONB NOT NULL DEFAULT '[]'`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **`audit_logs`** (Append-Only):
  - `id TEXT PRIMARY KEY`, `actor_email TEXT NOT NULL`, `actor_role TEXT NOT NULL`, `action TEXT NOT NULL`, `entity_type TEXT NOT NULL`, `entity_id TEXT NOT NULL`, `summary TEXT NOT NULL`, `created_at TIMESTAMPTZ NOT NULL`
- **`notifications`** & **`outbox_events`**:
  - Durable transactional notification ledger and outbox events table with `idempotency_key UNIQUE`.
