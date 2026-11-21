# Plan Maestro Final (`planFinal.md`) — VIDECOL / Quavite Colombia
## Verificación Integral de la Aplicación, Sincronización Tienda ↔ Admin y Control Exclusivo del Propietario (`OWNER`)

---

## 0. Verificación de Versiones Reales y Clasificación de las 21 Pruebas Existentes

### 0.1. Versiones Confirmadas en [`package.json`](package.json:1) y [`package-lock.json`](package-lock.json:1)

| Dependencia / Herramienta | Versión en `package.json` | Estado Real en el Repositorio |
| :--- | :--- | :--- |
| **Next.js (App Router + Turbopack)** | `16.4.6` | Activo en desarrollo (`next dev`) y compilación (`next build`). |
| **React / React DOM** | `19.3.0` | Activo con Server Components, Server Actions y `useOptimistic`. |
| **TypeScript** | `^5` | Activo con verificación estricta (`npx tsc --noEmit`). |
| **Tailwind CSS** | `^4` (`@tailwindcss/turbopack: ^4`) | Activo en [`app/globals.css`](app/globals.css:1) y [`next.config.ts`](next.config.ts:8). |
| **GSAP** | `^3.15.0` (`@gsap/react: ^2.1.2`) | Activo en [`lib/animation/gsap.ts`](lib/animation/gsap.ts:1) y [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:1). |
| **Shopify Hydrogen React** | `^2026.4.4` | Utilizado para utilidades de conexión cuando `isShopifyConfigured === true`. |
| **Prisma / PostgreSQL** | Esquema en [`prisma/schema.prisma`](prisma/schema.prisma:1) y SQL en [`prisma/migrations/20261112000000_init_enterprise_commerce/migration.sql`](prisma/migrations/20261112000000_init_enterprise_commerce/migration.sql:1) | **Hallazgo crítico:** `@prisma/client` y `pg` **no** están instalados en [`package.json`](package.json:19); el motor en tiempo de ejecución usa [`TransactionalCommerceDB`](lib/commerce/db.ts:25) sobre archivo JSON local. |

### 0.2. Clasificación Real de las 21 Pruebas en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1)

Al ejecutar `npm test` (`node --import ./tests/ts-loader.mjs --experimental-strip-types --test tests/enterprise-commerce.test.mts`), se ejecutan **20 subtests dentro de 1 suite raíz (21 reportes TAP en total)**:

| # | Nombre del Subtest en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:84) | Clasificación Real | Qué Verifica Exactamente |
| :--- | :--- | :--- | :--- |
| **1** | `1. Create products & variants and prevent duplicate SKUs` | Integración Local JSON DB | Creación de productos/variantes en [`createCatalogProduct()`](lib/commerce/engine.ts:1012) y rechazo de SKUs duplicados. |
| **2** | `2. Inventory adjustments & accounting equation` | Unitaria + Integración Local | Operaciones de stock en [`adjustInventoryStock()`](lib/commerce/engine.ts:397) e invariante `onHand = available + committed + unavailable`. |
| **3** | `3. Multi-warehouse transfer & partial receiving with damaged items` | Integración Local JSON DB | Traslado `TRF` entre `wh-bog-01` y `wh-med-01` con unidades buenas y averiadas. |
| **4** | `4. Purchase Orders (PO) creation & stock receiving` | Integración Local JSON DB | Creación de `PO`, stock `incoming` y recepción con recálculo de costo promedio ponderado (WAC). |
| **5** | `5. Product Bundles (BOM) accurately calculate and consume component stock` | Unitaria + Integración Local | Cálculo de disponibilidad del Pack Familiar desde sus componentes físicos (`1x FIL-001-IND + 2x CAR-001-UNI`). |
| **6** | `6. Concurrency: Simultaneous purchases of the last available unit never oversell` | Concurrencia en Proceso Único | Dos llamadas concurrentes `Promise.all` en el mismo proceso Node serializadas por `lockPromise` en [`lib/commerce/db.ts`](lib/commerce/db.ts:30). |
| **7** | `7. Duplicate payment webhooks are idempotently ignored and never double-deduct` | Contrato de Webhook (Fixture) | Idempotencia por `processedIdempotencyKeys` ante doble confirmación de pago. |
| **8** | `8. Reservation expiration & Order cancellation release stock back to available` | Integración Local JSON DB | Expiración de reservas TTL 30m y cancelación de pedido devolviendo `reserved`/`committed` a `available`. |
| **9** | `9. Shipping, tracking deduplication, out-of-order sorting, and public tracking security` | Unitaria + Integración Local | Creación de `SHP`, deduplicación de eventos de rastreo y verificación de token HMAC en `/rastrear`. |
| **10** | `10. Returns (RMA) restock rules & RBAC permission enforcement` | Unitaria + Integración Local | Inspección RMA (`SEALED_NEW` → `available` vs `USED_CARTRIDGE`/`DAMAGED` → `damaged`) y chequeo de [`assertPermission()`](lib/commerce/auth.ts:311). |
| **11** | `11. Phase 5 & 6: Clean Demo State & Exact Inventory Deduction` | Integración Local JSON DB | Estado semilla limpio (`0` órdenes ficticias) y deducción `150 → 149` (individual) y `-3` (pack). |
| **12** | `12. Phase 2: Wompi Official Webhook Signatures, DECLINED, EXPIRED, Tampered Amounts` | Contrato de Proveedor (Fixture Firmado) | Verificación criptográfica SHA-256 de payload Wompi, rechazo de montos/monedas adulterados y conciliación. |
| **13** | `13. Phase 3: Abandoned Cart Recovery (1h, 24h, 72h sequence...)` | Integración Local (Reloj Simulado) | Secuencia de correos `1h / 24h / 72h`, restauración por token, cancelación al comprar y baja (`unsubscribe`). |
| **14** | `14. Phase 4 & 8: Complete Order Fulfillment Lifecycle` | Integración Local JSON DB | Transiciones `UNFULFILLED → PROCESSING → PACKED → SHIPPED → DELIVERED`. |
| **15** | `15. Wompi Production & Sandbox Isolation, Merchant Authorization Gate & Bank Settlement` | Unitaria + Integración Local | Aislamiento de llaves `pub_prod_` vs `pub_test_`, compuerta de autorización en vivo y desembolso bancario. |
| **16** | `16. Compra Contra Entrega (CASH_ON_DELIVERY) End-to-End Lifecycle` | Integración Local JSON DB | Compromiso inmediato de stock en COD, despacho y confirmación automática de recaudo al entregar. |
| **17** | `17. Two Business Lines: Mixed Orders, Pack-to-Unit Conversion, WAC Costing & Traceability` | Unitaria + Integración Local | Pedidos mixtos (`WATER_FILTERS` + `ECOLOGICAL_PRODUCTS`), conversión `1 caja = 10 paquetes`, atribución financiera y trazabilidad 360°. |
| **18** | `18. Prepaid Free Shipping ($0 COP), COD Shipping Prepayment, Rejected-Order Controls & Reviews` | Integración Local JSON DB | Envío gratis (`$0 COP`) en pagos 100% online, anticipo de envío en COD, controles de rechazo y aislamiento de reseñas. |
| **19** | `19. End-to-End Admin-to-Storefront Lifecycle, XSS/Upload Security, Staff RBAC` | Unitaria + Integración Local | Sanitización XSS, validación de imágenes, alta/desactivación de personal y protección de snapshots históricos. |
| **20** | `20. 100% End-to-End Admin Portal Verification across All 15 Operational Modules` | Integración Local E2E | Flujo completo por los módulos del Admin, descripciones de los 7 productos y persistencia de sesión. |

---

## 1. Fase 1: Establecer Dónde Viven los Datos de Producción (`1. Establish where production data lives`)

### 1.1. Trazado Real de Escritura y Lectura
- **Ruta de Escritura en Checkout:**
  1. [`app/checkout/page.tsx`](app/checkout/page.tsx:93) invoca la Server Action [`submitCheckoutOrderAction()`](app/actions/commerce.ts:437).
  2. [`submitCheckoutOrderAction()`](app/actions/commerce.ts:496) llama a [`createCheckoutOrder()`](lib/commerce/engine.ts:1656).
  3. [`createCheckoutOrder()`](lib/commerce/engine.ts:1656) abre una transacción en [`commerceDb.withTransaction()`](lib/commerce/db.ts:183).
  4. [`TransactionalCommerceDB.persist()`](lib/commerce/db.ts:158) serializa todo el estado en JSON y ejecuta `fs.writeFileSync(tmpFile)` + `fs.renameSync(tmpFile, DB_FILE)` donde `DB_FILE` es `${process.env.QUAVITE_DATA_DIR ?? path.join(os.tmpdir(), "quavite-enterprise-commerce-db")}/commerce-store-prod-v2.json`.
  5. Al confirmar el `commit`, publica eventos en [`eventBus.publish()`](lib/commerce/events.ts:11) (en memoria del proceso actual).
- **Ruta de Lectura en Storefront:**
  1. [`app/products/page.tsx`](app/products/page.tsx:28) llama a [`getProducts()`](lib/shopify/index.ts:46).
  2. Como `SHOPIFY_STORE_DOMAIN` en [`.env.local`](.env.local:11) es el placeholder `your-store.myshopify.com`, [`isShopifyConfigured`](lib/shopify/client.ts:14) es `false`.
  3. [`getProducts()`](lib/shopify/index.ts:49) ejecuta [`commerceDb.read()`](lib/commerce/db.ts:174), que verifica `fs.statSync(DB_FILE).mtimeMs` en [`TransactionalCommerceDB.load()`](lib/commerce/db.ts:31) y transforma los productos activos mediante [`mapEnterpriseProductToStorefrontProduct()`](lib/commerce/engine.ts:4350).

### 1.2. Propiedad Actual de cada Subsistema y Bloqueador de Despliegue Serverless

| Subsistema | Propietario Actual en Código | Ubicación de Almacenamiento | Comportamiento Multi-Instancia (Vercel Serverless) |
| :--- | :--- | :--- | :--- |
| **Pedidos, Stock, Productos, Clientes, Reseñas, Pagos, Auditoría** | [`TransactionalCommerceDB`](lib/commerce/db.ts:25) | Archivo local en `os.tmpdir()` (`/tmp/.../commerce-store-prod-v2.json`) | **BLOQUEADOR DE PRODUCCIÓN SERVERLESS:** En Vercel, `/tmp` es efímero y aislado por instancia Lambda; dos instancias no comparten `/tmp` y los datos se pierden en un *cold start*. |
| **Revocación de Sesiones (`revokedSessionIds`)** | `Set<string>` en [`lib/commerce/auth.ts`](lib/commerce/auth.ts:32) | Memoria RAM del proceso Node (`Set`) | No se comparte entre procesos/instancias distintas. |
| **Rate Limiting (`loginRateLimitMap`, `endpointRateLimitMap`)** | `Map` en [`lib/commerce/auth.ts`](lib/commerce/auth.ts:84) | Memoria RAM del proceso Node (`Map`) | Se reinicia al reciclar el worker o cambiar de instancia. |
| **Bus de Eventos (`RealtimeEventBus`)** | `recentEvents` en [`lib/commerce/events.ts`](lib/commerce/events.ts:8) | Memoria RAM del proceso Node | Eventos emitidos en un worker no aparecen en otro worker a menos que se persistan. |

### 1.3. Plan de Acción para Durabilidad Multi-Proceso
1. **Persistir Outbox, Sesiones Revocadas y Estado Compartido en el Almacén Transaccional:**
   - Mover `revokedSessionIds` y los eventos recientes del `Outbox` dentro del estado persistido de [`CommerceDatabaseState`](lib/commerce/seed.ts:363) y forzar recarga de disco antes de cada transacción de escritura (`withTransaction`) además de un bloqueo de archivo inter-proceso (`lockfile` atómico con `fs.openSync(LOCK_FILE, "wx")`) para que **dos procesos independientes de Node.js** con memoria separada que apunten al mismo directorio/base de datos serialicen sus transacciones sin pisarse ni sobrevender la última unidad.
2. **Conector PostgreSQL (`DATABASE_URL`):**
   - Documentar y preparar la migración desde `CommerceDatabaseState` hacia las tablas de [`prisma/schema.prisma`](prisma/schema.prisma:1) para despliegues Serverless en Vercel donde no existe volumen de disco compartido.

---

## 2. Fase 2: Hacer de `OWNER` el Único Rol con Control Total (`2. Make the verified owner the only person with full app control`)

### 2.1. Matriz Canónica de 9 Actores
1. **`OWNER` (Propietario Único Verificado):**Vinculado exclusivamente a `CANONICAL_OWNER_ID` (`process.env.ADMIN_OWNER_ID ?? "usr-super-admin"`). Único autorizado para:
   - Crear, editar, suspender o eliminar cuentas de personal (`staff:manage`).
   - Cambiar configuración de seguridad y limpiar datos en entornos de prueba (`security:manage`).
   - Guardar llaves secretas de Wompi / Mercado Pago (`integrations:manage`) y autorizar cobros reales en vivo (`payments:live_authorize`).
   - Aprobar reembolsos financieros finales (`refunds:approve`) y confirmar desembolsos bancarios (`finance:adjust`).
   - Exportar bases completas sensibles (`exports:full`).
2. **`ADMIN` (Administrador Operativo):** Catálogo diario, promociones, pedidos, envíos y archivo de productos (`ACTIVE` / `DRAFT` / `ARCHIVED`) sin permisos de propietario.
3. **`SALES_MANAGER`:** Pedidos de venta, confirmación Contra Entrega, descuentos autorizados, reportes comerciales y solicitud de devoluciones.
4. **`INVENTORY_MANAGER`:** SKUs, ajustes de stock, proveedores, órdenes de compra y transferencias **dentro de sus bodegas asignadas** (`assignedWarehouseId`).
5. **`WAREHOUSE_OPERATOR`:** Alistamiento, empaque, despacho, recepción e inspección física de devoluciones **dentro de su bodega asignada** (`assignedWarehouseId`).
6. **`SUPPORT`:** Consulta de pedidos y clientes para atención de casos, seguimiento de envíos y apertura de solicitudes de devolución (`RMA`).
7. **`VIEWER`:** Lectura de tableros agregados aprobados sin permisos de escritura.
8. **`CUSTOMER / GUEST`:** Compra en tienda, checkout y acceso a rastreo únicamente mediante token HMAC firmado ([`verifyTrackingToken()`](lib/commerce/auth.ts:354)) o verificación de correo/teléfono del titular.
9. **`SERVICE_ACCOUNT`:** Ejecución exclusiva de webhooks firmados (`/api/v1/webhooks/payments`) o tareas programadas (`/api/v1/automation/run` con `AUTOMATION_CRON_SECRET`).

---

## 3. Fase 3 a 6: Plan de Pruebas de Sincronización, Inventario por SKU/BOM, 5 Modos de Checkout y Recuperación

```mermaid
sequenceDiagram
  participant Buyer as Comprador (Tienda)
  participant Admin as Administrador (/admin)
  participant Engine as Motor Transaccional
  participant Wompi as Pasarela Wompi / MP

  Note over Buyer,Engine: 1. Balance Inicial CAR-001: onHand=10, available=10, reserved=0, committed=0
  Buyer->>Engine: Checkout Pack x 3 Cartuchos (ONLINE_WOMPI)
  Note over Engine: Reserva: onHand=10, available=7, reserved=3, committed=0
  Wompi->>Engine: Webhook transaction.updated (APPROVED)
  Note over Engine: Compromiso: onHand=10, available=7, reserved=0, committed=3
  Wompi->>Engine: Webhook Duplicado (Idempotente)
  Note over Engine: Sin cambio: onHand=10, available=7, reserved=0, committed=3
  Admin->>Engine: Generar Despacho y Guia (SHP)
  Note over Engine: Deduccion Fisica: onHand=7, available=7, reserved=0, committed=0
```

1. **Verificación de Inventario por SKU y Pack (`CAR-001`, `FIL-001`, `ECO-001`):**
   - Probar la secuencia exacta `10/10/0/0 → 10/7/3/0 → 10/7/0/3 → 10/7/0/3 (duplicado) → 7/7/0/0 (despacho)` y `10/10/0/0` (expiración de reserva sin pago).
   - Probar `ECO-001` donde 1 caja de 500 vasos (`unitsPerPack: 10`) descuenta exactamente 10 paquetes base de 50 vasos.
2. **Verificación Financiera de los 5 Modos de Checkout (Fixture Base $300.000 COP + Flete $15.000 COP):**
   - `ONLINE_WOMPI`: Cobro hoy `$300.000 COP` (`30.000.000` centavos), saldo al entregar `$0 COP`, flete interno `$15.000 COP` preservado en reportes.
   - `ONLINE_MP`: Cobro hoy `$300.000 COP`, saldo al entregar `$0 COP`.
   - `ONLINE_TRANSFER`: Reserva hoy por `$300.000 COP`, saldo al entregar `$0 COP`.
   - `COD_SHIPPING_PREPAID`: Cobro online hoy `$15.000 COP` (`1.500.000` centavos Wompi), saldo por recaudar en entrega `$300.000 COP`.
   - `COD_FULL_ON_DELIVERY`: Cobro online hoy `$0 COP`, saldo por recaudar en entrega `$315.000 COP`.
3. **Entrega del Reporte Completo en Español:**
   - Generar [`plans/validacion-tienda-y-permisos.md`](plans/validacion-tienda-y-permisos.md) con toda la evidencia, matriz de permisos, mapa de flujos, tiempos de sincronización medidos, trazas redactadas y decisión de lanzamiento (**Ready / Ready with conditions / Blocked**).
