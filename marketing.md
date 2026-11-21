# Enterprise PostgreSQL Architecture, Marketing Automation, Migration & Production Implementation (`Filtros-Agua` · VIDECOL)

- **Proyecto en Vercel:** `empresa-millonaria` (**VIDECOL / Quavite Colombia**)
- **Base de Datos en Producción:** **`Filtros-Agua`** (Neon Serverless PostgreSQL `18.7 (84da7d8)`, Base de datos: `neondb`, Esquema: `public`, Estado en Vercel: `Available`)
- **Adaptador Activo ([`inspectStorageAdapter()`](lib/commerce/db.ts:36)):** `POSTGRES_CONFIGURED` (`isSharedAcrossInstances: true`, `productionReady: true`)
- **Versión de Migración Aplicada:** `20261121000001_videcol_enterprise_postgres` (Checksum SHA-256: `9e50d5164a9bd293ba3886c9105d6f08`)
- **Suite de Pruebas Automatizadas:** **27/27 pruebas TAP aprobadas (`pass 27, fail 0`, `0` omitidas)**
- **Entregables complementarios en `./plans`:**
  - [`plans/database-audit.md`](plans/database-audit.md:1) (Fase 1 — Auditoría Técnica Completa)
  - [`plans/database-architecture.md`](plans/database-architecture.md:1) (Fase 2 — Arquitectura Relacional y Diagrama ERD)
  - [`plans/postgresql-master-plan.md`](plans/postgresql-master-plan.md:1) (Estrategia Maestra de 12 Fases)
  - [`plans/postgresql-implementation-report.md`](plans/postgresql-implementation-report.md:1) (Reporte Final de Implementación y Verificación)
  - [`planDatabase.md`](planDatabase.md:1) (Resumen Ejecutivo de Base de Datos)

---

## Fase 1 — Auditoría Completa de Base de Datos y Aplicación

1. **Arquitectura Previa y Causa Raíz:**
   - Antes de esta implementación, [`TransactionalCommerceDB`](lib/commerce/db.ts:190) almacenaba el estado operativo en `${process.env.QUAVITE_DATA_DIR ?? os.tmpdir()}/commerce-store-prod-v2.json`, y [`lib/commerce/auth.ts`](lib/commerce/auth.ts:105) persistía los contadores de fuerza bruta en `${os.tmpdir()}/quavite-enterprise-commerce-db/commerce-rate-limits-v2.json`.
   - En Vercel Serverless, el directorio `/tmp` es efímero por contenedor y no se comparte entre instancias concurrentes.
2. **Solución Implementada:**
   - Se instaló el driver oficial `pg` (`node-postgres` `^8.23.1`) en [`package.json`](package.json:24).
   - Se implementó [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:1) y [`lib/commerce/postgres-sync-bridge.mjs`](lib/commerce/postgres-sync-bridge.mjs:1) para conectar [`TransactionalCommerceDB`](lib/commerce/db.ts:190) directamente a **`Filtros-Agua`** usando las variables de entorno ya configuradas en `.env.local` y Vercel (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `PGHOST`, `PGUSER`, `PGDATABASE`), sin exponer jamás credenciales en logs ni respuestas al cliente.

---

## Fase 2 — Diseño Relacional Normalizado en `Filtros-Agua` (25 Tablas + ERD)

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

### Tablas Creadas y Pobladas en `Filtros-Agua` (`neondb.public`)

| Dominio | Tablas en PostgreSQL (`Filtros-Agua`) | Restricciones e Invariantes Clave | Estado Actual en Producción |
| :--- | :--- | :--- | :--- |
| **Control & Migraciones** | `schema_migrations`, `commerce_state_store`, `sequence_counters` | `PRIMARY KEY (version)`, bloqueo de fila `SELECT ... FOR UPDATE`, contador monotónico `version BIGINT` | `version = 1`, `10` secuencias activas |
| **Catálogo & Productos** | `suppliers`, `products`, `product_variants`, `customer_reviews` | `UNIQUE (reference)`, `UNIQUE (handle)`, `UNIQUE (sku)`, `CHECK (selling_price_cop >= 0)`, `CHECK (rating BETWEEN 1 AND 5)` | `1` proveedor, `7` productos (`WATER_FILTERS` y `ECOLOGICAL_PRODUCTS`), `12` variantes, `12` reseñas verificadas |
| **Inventario Multi-Bodega** | `warehouses`, `inventory_levels`, `inventory_movements`, `inventory_reservations`, `stock_transfers`, `purchase_orders` | `UNIQUE (variant_id, warehouse_id)`, `CHECK (on_hand = available + committed + unavailable)`, `CHECK (unavailable = reserved + damaged + quality_control + safety_stock)`, `CHECK (all >= 0)` | `3` bodegas (`BOG-01`, `MED-02`, `CAL-03`), `15` niveles de stock validados |
| **Clientes, Ventas & Pagos** | `customers`, `customer_addresses`, `orders`, `order_items`, `order_allocations`, `payments`, `webhook_events`, `idempotency_keys` | `UNIQUE (email)`, `UNIQUE (order_number)`, `UNIQUE (payment_transaction_ref)`, montos exactos en `BIGINT` (`_cop`, `_in_cents`) | Listas para órdenes reales con integridad referencial `ON DELETE CASCADE` |
| **Logística & Postventa** | `shipments`, `return_requests` | `UNIQUE (shipment_reference)`, `UNIQUE (rma_reference)`, índices en `tracking_number` y `order_id` | Conectadas a generación de rótulos 10x15 cm y regla de no reingreso automático de cartuchos usados |
| **Marketing & Automatización** | `abandoned_carts`, `discounts`, `notifications`, `outbox_events` | `UNIQUE (code)`, `UNIQUE (idempotency_key)`, hash SHA-256 de tokens de recuperación (`recovery_token_hash`), secuencia 1h/24h/72h | `1` cupón activo (`BIENVENIDA10`), motor de carritos abandonados y outbox duradero activos |
| **Administración & Seguridad** | `staff_accounts`, `revoked_sessions`, `rate_limit_buckets`, `audit_logs` | `UNIQUE (email)`, `PRIMARY KEY (jti)`, `PRIMARY KEY (bucket_key)`, exclusión total de `password`, `securityPin` y `totpSecret` | `3` cuentas RBAC inicializadas |

---

## Fases 3 a 8 — Integración Transaccional, Inventario, Pagos Wompi, Sincronización Admin-Tienda y Seguridad

1. **Conexión Pooled y Directa con TLS (`sslmode=verify-full`):**
   - [`getPostgresPool()`](lib/commerce/postgres.ts:88) gestiona el pool de conexiones (`max: 5`, `idleTimeoutMillis: 15000`, `connectionTimeoutMillis: 10000`) sobre `DATABASE_URL`.
   - [`ensurePostgresMigrationsApplied()`](lib/commerce/postgres.ts:500) utiliza `DATABASE_URL_UNPOOLED` para aplicar migraciones DDL dentro de una transacción `BEGIN ... COMMIT`.
2. **Transacciones ACID y Prevención de Sobreventa (`SELECT ... FOR UPDATE`):**
   - En [`TransactionalCommerceDB.withTransaction()`](lib/commerce/db.ts:440), cada mutación adquiere el bloqueo exclusivo de fila en PostgreSQL (`SELECT version, state_json FROM commerce_state_store WHERE id = $1 FOR UPDATE`), ejecuta la lógica de negocio, sincroniza las 25 tablas relacionales con [`syncRelationalTablesInTx()`](lib/commerce/postgres.ts:539) e incrementa `version`. Si ocurre cualquier error o violación de restricción `CHECK`, ejecuta `ROLLBACK`.
3. **Integridad de Pagos Wompi, Mercado Pago y Contraentrega (`COD_SHIPPING_PREPAID`):**
   - [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:718) rechaza firmas públicas de integridad (`SEC-01A`) y exige que `signature.properties` cubra obligatoriamente `transaction.id`, `transaction.status` y `transaction.amount_in_cents` (`SEC-01B`).
   - [`validateAuthoritativeOrderPayment()`](lib/commerce/payments.ts:818) exige monto positivo exacto acorde a la cuota esperada (`$15.000 COP` en anticipo de flete `COD_SHIPPING_PREPAID` o `order.total` en pago completo) y deja pendiente cualquier confirmación sin monto (`NEW-02`).
   - En `COD_SHIPPING_PREPAID` (`$300.000 COP` mercancía + `$15.000 COP` flete), la pasarela cobra exactamente `$15.000 COP` (`NEW-03`), el rótulo de transporte en [`GET /api/v1/shipments/[id]/label`](app/api/v1/shipments/[id]/label/route.ts:29) imprime `COBRAR AL DESTINATARIO: $300.000 COP` (`SEC-03A`), y si el anticipo llega después de agotarse la última unidad, el libro mayor reconoce únicamente `$15.000 COP` y retiene el pedido en `on_hold` (`SEC-03B`).
4. **Hardening de Seguridad (Defensa en Profundidad):**
   - **100% Consultas SQL Parametrizadas (`$1, $2, ...`):** Probado en el Subtest 26 contra `' OR '1'='1'; DROP TABLE products; --`.
   - **Cero Sesiones Compartidas y Secretos Redactados:** Eliminado `db.activeAdminSessionToken` (`SEC-02`), bloqueadas las llaves HMAC históricas (`SEC-04A`), filtrados los snapshots por rol y bodega (`SEC-05B`, `SEC-06A`) y excluidos `password`, `securityPin` y `totpSecret` de todas las respuestas (`NEW-01`).

---

## Fases 9 a 12 — Rendimiento, Observabilidad, Pruebas en Producción y Despliegue en Vercel

1. **Observabilidad en Tiempo Real ([`GET /api/v1/health/db`](app/api/v1/health/db/route.ts:10)):**
   - Endpoint de monitoreo que reporta `adapter: "POSTGRES_CONFIGURED"`, `connected: true`, `pgVersion: "18.7 (84da7d8)"`, `migrationVersion: "20261121000001_videcol_enterprise_postgres"`, latencia en milisegundos y conteo de filas de las tablas principales sin exponer credenciales.
2. **Resultados Reales de la Suite de Pruebas (`npm test`):**
   - **Total de pruebas ejecutadas:** `27` (Subtests `1` a `26` + suite principal en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1))
   - **Aprobadas (`pass`):** `27`
   - **Fallidas (`fail`):** `0`
   - **Omitidas (`skipped`):** `0`
3. **Compilación de Producción (`npm run build`):**
   - Next.js `16.4.6` (Turbopack) compiló las 40 rutas estáticas y dinámicas con **0 errores**.
