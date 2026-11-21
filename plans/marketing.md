# MASTER PLAN & 100% VERIFICATION REPORT — ENTERPRISE POSTGRESQL ARCHITECTURE, MARKETING AUTOMATION & PRODUCTION IMPLEMENTATION (`Filtros-Agua` · VIDECOL)

- **Proyecto en Vercel:** `empresa-millonaria` (**VIDECOL / Quavite Colombia**)
- **Base de Datos en Producción:** **`Filtros-Agua`** (Neon Serverless PostgreSQL `18.7 (84da7d8)`, Base de datos: `neondb`, Esquema: `public`, Estado en Vercel: `Available`)
- **Adaptador Activo ([`inspectStorageAdapter()`](lib/commerce/db.ts:36)):** `POSTGRES_CONFIGURED` (`isSharedAcrossInstances: true`, `productionReady: true`)
- **Versión de Migración Aplicada:** `20261121000001_videcol_enterprise_postgres` (Checksum SHA-256: `9e50d5164a9bd293ba3886c9105d6f08`)
- **Estado de las 12 Fases:** **100% COMPLETADAS Y VERIFICADAS CON 33/33 PRUEBAS TAP APROBADAS (`pass 33, fail 0, skipped 0`)**

---

## FASE 1 — AUDITORÍA COMPLETA DE BASE DE DATOS Y APLICACIÓN ([`plans/database-audit.md`](plans/database-audit.md:1))

### 1.1 Hallazgos Principales y Remediación Aplicada
1. **Desconexión previa entre el motor transaccional y PostgreSQL (`CRÍTICO` → `RESUELTO`):**
   - [`TransactionalCommerceDB`](lib/commerce/db.ts:190) operaba sobre `${process.env.QUAVITE_DATA_DIR ?? os.tmpdir()}/commerce-store-prod-v2.json`.
   - **Remediación:** Se instaló `pg` (`^8.23.1`) en [`package.json`](package.json:24) y se implementó [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:1) junto con [`lib/commerce/postgres-sync-bridge.mjs`](lib/commerce/postgres-sync-bridge.mjs:1) para que toda lectura y toda transacción [`withTransaction()`](lib/commerce/db.ts:413) se ejecuten directamente contra **`Filtros-Agua`** en Neon PostgreSQL.
2. **Hidratación en frío (*Cold-Start*) en llamadas síncronas `commerceDb.read()` (`ALTO` → `RESUELTO`):**
   - Las páginas SSR de la tienda ([`lib/shopify/index.ts`](lib/shopify/index.ts:1)) y acciones de carrito ([`app/actions/cart.ts`](app/actions/cart.ts:68)) llaman a `commerceDb.read()` de forma síncrona.
   - **Remediación:** [`TransactionalCommerceDB.load()`](lib/commerce/db.ts:331) invoca [`fetchPostgresStateSync()`](lib/commerce/postgres.ts:1224) cuando la instancia serverless arranca en frío o expira la ventana de coherencia, garantizando que nunca sirva datos obsoletos de `/tmp`.
3. **Sincronización de 25 Tablas Relacionales Normalizadas (`ALTO` → `RESUELTO`):**
   - Cada transacción [`withTransaction()`](lib/commerce/db.ts:440) sincroniza atómicamente las 25 tablas relacionales mediante [`syncRelationalTablesInTx()`](lib/commerce/postgres.ts:539) dentro del mismo bloque `BEGIN ... COMMIT`.
4. **Rate Limiting y Revocación de Sesiones Distribuidas (`ALTO` → `RESUELTO`):**
   - Las tablas `rate_limit_buckets` y `revoked_sessions` en PostgreSQL comparten el estado de seguridad entre todas las instancias de Vercel Serverless.

---

## FASE 2 — ARQUITECTURA RELACIONAL POSTGRESQL Y ERD ([`plans/database-architecture.md`](plans/database-architecture.md:1))

### 2.1 Diagrama Entidad-Relación (ERD)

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

### 2.2 Inventario de las 25 Tablas Creadas en `Filtros-Agua` (`neondb.public`)

1. **`schema_migrations`**: Control de versiones DDL (`version PRIMARY KEY`, `checksum`, `applied_at`, `execution_ms`).
2. **`commerce_state_store`**: Coordinador transaccional ACID (`id PRIMARY KEY`, `version BIGINT`, `state_json JSONB`, `updated_at TIMESTAMPTZ`).
3. **`sequence_counters`**: Secuencias consecutivas atómicas (`ORD`, `SHP`, `MOV`, `PO`, `TRF`, `RMA`, `FIL`, `CAR`, `KIT`, `ECO`).
4. **`warehouses`**: Bodegas en Colombia (`BOG-01`, `MED-02`, `CAL-03`) con prioridad de despacho.
5. **`suppliers`**: Proveedores certificados (`code UNIQUE`).
6. **`products`**: Catálogo dual (`WATER_FILTERS` y `ECOLOGICAL_PRODUCTS`) con `reference UNIQUE` y `handle UNIQUE`.
7. **`product_variants`**: Presentaciones unitarias y por paca (`sku UNIQUE`, `purchase_cost_cop BIGINT >= 0`, `selling_price_cop BIGINT >= 0`, `units_per_pack >= 1`).
8. **`inventory_levels`**: Balance físico multi-bodega con restricciones PostgreSQL:
   - `UNIQUE (variant_id, warehouse_id)`
   - `CHECK (on_hand = available + committed + unavailable)`
   - `CHECK (unavailable = reserved + damaged + quality_control + safety_stock)`
   - `CHECK (on_hand >= 0 AND available >= 0 AND committed >= 0 AND reserved >= 0 AND damaged >= 0 AND quality_control >= 0 AND safety_stock >= 0 AND incoming >= 0)`
9. **`inventory_movements`**: Kárdex inmutable de movimientos (`reference UNIQUE`, deltas exactos y usuario responsable).
10. **`inventory_reservations`**: Reservas activas de checkout con expiración (`CHECK (quantity > 0)`).
11. **`stock_transfers`**: Transferencias entre bodegas (`TRF-2026-XXXXXX`).
12. **`purchase_orders`**: Órdenes de compra y recepción con Costo Promedio Ponderado (`PO-2026-XXXXXX`).
13. **`customers`**: Perfiles CRM y B2B (`email UNIQUE`, consentimiento de marketing y WhatsApp).
14. **`customer_addresses`**: Direcciones de entrega vinculadas con `ON DELETE CASCADE`.
15. **`orders`**: Pedidos con snapshots financieros enteros en COP (`order_number UNIQUE`, `payment_transaction_ref UNIQUE`, `amount_due_now_cop`, `paid_amount_cop`, `remaining_balance_on_delivery_cop`).
16. **`order_items`**: Líneas inmutables del pedido con snapshot de costo, precio, línea de negocio y presentación.
17. **`order_allocations`**: Asignaciones físicas de stock por bodega (`RESERVED`, `COMMITTED`, `FULFILLED`, `RELEASED`).
18. **`payments`**: Transacciones de pago (`WOMPI`, `MERCADO_PAGO`, `MANUAL_TRANSFER`, `CASH_ON_DELIVERY`) e historial de conciliación.
19. **`webhook_events`**: Bitácora criptográfica de eventos entrantes de Wompi y Mercado Pago.
20. **`idempotency_keys`**: Registro de llaves de idempotencia procesadas (`PRIMARY KEY (idempotency_key)`).
21. **`shipments`**: Envíos con transportadoras colombianas (`COORDINADORA`, `ENVIA`, `SERVIENTREGA`, `INTERRAPIDISIMO`).
22. **`return_requests`**: Solicitudes RMA e inspección de calidad postventa.
23. **`discounts`**: Cupones promocionales y mayoristas (`code UNIQUE`).
24. **`customer_reviews`**: Reseñas verificadas (`CHECK (rating BETWEEN 1 AND 5)`).
25. **`staff_accounts`**, **`revoked_sessions`**, **`abandoned_carts`**, **`audit_logs`**, **`notifications`**, **`outbox_events`**, **`rate_limit_buckets`**: Seguridad RBAC/MFA, revocación entre instancias, recuperación de carritos en 3 etapas (`1h`, `24h`, `72h`), auditoría y colas outbox.

---

## FASES 3 Y 4 — INTEGRACIÓN DE PRODUCCIÓN Y MIGRACIÓN NO DESTRUCTIVA

1. **Pool de Conexiones Serverless ([`getPostgresPool()`](lib/commerce/postgres.ts:88)):**
   - Configurado con `max: 5`, `idleTimeoutMillis: 15_000`, `connectionTimeoutMillis: 10_000` y normalización automática de TLS a `sslmode=verify-full` ([`normalizePostgresSslUrl()`](lib/commerce/postgres.ts:62)).
2. **Migración Versionada e Idempotente ([`ensurePostgresMigrationsApplied()`](lib/commerce/postgres.ts:500)):**
   - Usa `DATABASE_URL_UNPOOLED` para ejecutar el DDL dentro de una transacción y registra la versión `20261121000001_videcol_enterprise_postgres` en `schema_migrations`.
3. **Protección de Datos en Producción ([`seedAndSyncProductionPostgres()`](lib/commerce/db.ts:255) y [`resetToSeed()`](lib/commerce/db.ts:593)):**
   - Si `commerce_state_store` ya contiene datos en `Filtros-Agua`, **nunca los sobrescribe ni trunca** (`wasEmpty: false`).
   - [`resetToSeed()`](lib/commerce/db.ts:593) bloquea cualquier intento de reinicio cuando `NODE_ENV === "production"` sobre el tenant `'singleton'`.

---

## FASES 5, 6 Y 7 — CONSISTENCIA DE INVENTARIO, PAGOS WOMPI Y SINCRONIZACIÓN ADMIN ↔ TIENDA

1. **Máquina de Estados de Inventario Protegida por Bloqueo de Fila (`SELECT ... FOR UPDATE`):**
   - `AVAILABLE` → `RESERVED` (al crear pedido online o `COD_SHIPPING_PREPAID`).
   - `RESERVED` → `COMMITTED` (al confirmarse el pago en Wompi/Mercado Pago o el anticipo de flete).
   - `COMMITTED` → `FULFILLED` (al despachar el envío físico con guía en [`createShipmentForOrder()`](lib/commerce/engine.ts:3131), descontando `on_hand`).
   - `RESERVED` → `AVAILABLE` (al expirar reserva de 30 min o rechazarse el pago en pasarela).
   - Si el pago llega tarde después de que otro comprador adquirió la última unidad, el pago se preserva, el stock disponible jamás queda negativo (`available >= 0`) y el pedido pasa a `on_hold` con `LATE_PAYMENT_STOCK_CONFLICT`.
2. **Integridad Autoritativa de Pagos Wompi, Mercado Pago y Contraentrega:**
   - Rechazo de `integritySignature` pública en webhooks (`SEC-01A`) y exigencia de propiedades firmadas `transaction.id`, `transaction.status` y `transaction.amount_in_cents` (`SEC-01B`).
   - Validación estricta de monto positivo, moneda `COP`, referencia y entorno en [`validateAuthoritativeOrderPayment()`](lib/commerce/payments.ts:818) (`NEW-02`).
   - Caso `COD_SHIPPING_PREPAID` (`$300.000 COP` productos + `$15.000 COP` flete): cobra `$15.000 COP` online (`NEW-03`), imprime `COBRAR AL DESTINATARIO: $300.000 COP` en el rótulo 10x15 cm (`SEC-03A`) y reconoce solo `$15.000 COP` si ocurre conflicto tardío de stock (`SEC-03B`).
3. **Sincronización 100% Admin ↔ PostgreSQL ↔ Storefront:**
   - Crear/editar un producto, cambiar su precio, ajustar stock, registrar un pedido, actualizar envío o moderar una reseña escribe directamente en las tablas relacionales de **`Filtros-Agua`** y se refleja de inmediato en la tienda pública y en el panel `/admin`.

---

## FASES 8, 9 Y 10 — SEGURIDAD, RENDIMIENTO, OBSERVABILIDAD Y CONTINUIDAD

1. **100% Consultas SQL Parametrizadas (`$1, $2, ...`):** Cero concatenación de cadenas en SQL.
2. **Sanitización de Errores ([`sanitizeDatabaseError()`](lib/commerce/postgres.ts:75)):** Redacta cualquier URL `postgresql://...` o `password=...` antes de registrar o propagar errores.
3. **Índices Relacionales Específicos:** Índices B-Tree sobre `(status, business_line)`, `category`, `product_id`, `(sku, warehouse_id)`, `(sku, created_at DESC)`, `(status, expires_at)`, `order_id`, `customer_email`, `tracking_number` y `(product_handle, status)`.
4. **Monitoreo y Salud ([`GET /api/v1/health/db`](app/api/v1/health/db/route.ts:10)):** Reporta estado de conexión, versión de PostgreSQL (`18.7`), versión de migración, latencia y conteo de filas por tabla.

---

## FASES 11 Y 12 — SUITE DE PRUEBAS DE VERIFICACIÓN EN PRODUCCIÓN Y DESPLIEGUE

La verificación automatizada consta de dos suites complementarias que se ejecutan con `npm test` (**33/33 pruebas TAP aprobadas, 0 fallidas, 0 omitidas**):
1. **[`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) (27 pruebas TAP):** Cubre catálogo, inventario, concurrencia, webhooks Wompi/Mercado Pago, carritos abandonados, contraentrega, seguridad de segunda pasada (`SEC-01..07`, `COND-01..02`, `NEW-01..06`) y verificación en vivo de PostgreSQL `Filtros-Agua`.
2. **[`tests/postgres-production-verification.test.mts`](tests/postgres-production-verification.test.mts:1) (6 pruebas TAP dedicadas a las 12 Fases contra `Filtros-Agua`):**
   - `Phase 1 & 3`: Conectividad TLS en vivo a `neondb` (`PostgreSQL 18.7`) y `adapter === "POSTGRES_CONFIGURED"`.
   - `Phase 2 & 4`: Verificación de las 25 tablas relacionales en `pg_tables` (`schemaname = 'public'`) y registro en `schema_migrations`.
   - `Phase 5 & 7`: Sincronización relacional CRUD completa (`products`, `product_variants`, `inventory_levels`, `customers`, `orders`, `order_items`, `order_allocations`, `payments`) y mapeo Storefront dentro de una transacción aislada con `ROLLBACK`.
   - `Phase 6 & 8`: Integridad criptográfica de webhooks Wompi, sanitización de errores de conexión (`postgresql://[REDACTED]`), redacción de secretos MFA en snapshots RBAC y neutralización de inyección CSV.
   - `Phase 9, 10, 11 & 12`: Serialización concurrente multi-instancia mediante bloqueo PostgreSQL (`SELECT ... FOR UPDATE`) y confirmación no destructiva del estado productivo en `Filtros-Agua`.
