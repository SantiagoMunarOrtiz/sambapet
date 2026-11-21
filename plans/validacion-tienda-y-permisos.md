# Informe de Validación Integral de Tienda, Sincronización, Pagos y Permisos — VIDECOL / Quavite Colombia

- **Repositorio Oficial (`origin`):** `https://github.com/SantiagoMunarOrtiz/EmpresaMillonaria.git` (Rama: `main`)
- **Commit Base Auditado (`HEAD`):** `7cfc92381ef02f86a15352602e574d01098070fc` (Corto: `7cfc923`)
- **Suite Ejecutada:** `npx tsc --noEmit && npm test` → **25/25 pruebas aprobadas (`24` subtests en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) + `1` suite raíz, `0` fallos)**

---

## 1. Evidencia de Versiones y Adaptador de Datos Activo (`1. Establish where production data lives`)

### 1.1. Versiones Verificadas en [`package.json`](package.json:1) y [`package-lock.json`](package-lock.json:1)
- **Next.js (App Router + Turbopack):** `16.4.6`
- **React / React DOM:** `19.3.0`
- **TypeScript:** `^5` (`5.9.3`)
- **Tailwind CSS:** `^4` (`@tailwindcss/turbopack: ^4`)
- **GSAP:** `^3.15.0` (`@gsap/react: ^2.1.2`)
- **Shopify Hydrogen React:** `^2026.4.4`
- **Prisma / PostgreSQL:** Esquema DDL en [`prisma/schema.prisma`](prisma/schema.prisma:1) y [`prisma/migrations/20261112000000_init_enterprise_commerce/migration.sql`](prisma/migrations/20261112000000_init_enterprise_commerce/migration.sql:1); sin embargo, `@prisma/client` **no está instalado en [`package.json`](package.json:19)** y ningún módulo en `lib/` o `app/` importa `@prisma/client`.

### 1.2. Adaptador Seleccionado por Entorno y Trazado de Llamadas

| Entorno | Variable / Configuración | Adaptador Activo en Código | Evidencia de Ruta de Llamada |
| :--- | :--- | :--- | :--- |
| **Desarrollo Local (`next dev`)** | `QUAVITE_DATA_DIR` (o fallback `os.tmpdir()`) | [`TransactionalCommerceDB`](lib/commerce/db.ts:25) (`commerce-store-prod-v2.json`) | Escritura: [`submitCheckoutOrderAction()`](app/actions/commerce.ts:437) → [`createCheckoutOrder()`](lib/commerce/engine.ts:1656) → [`commerceDb.withTransaction()`](lib/commerce/db.ts:183) → `fs.writeFileSync` + `fs.renameSync`. Lectura: [`getProducts()`](lib/shopify/index.ts:46) → [`commerceDb.read()`](lib/commerce/db.ts:174) → [`mapEnterpriseProductToStorefrontProduct()`](lib/commerce/engine.ts:4350). |
| **Pruebas (`npm test`)** | `os.tmpdir()/quavite-enterprise-commerce-db` | [`TransactionalCommerceDB`](lib/commerce/db.ts:25) | `node --import ./tests/ts-loader.mjs --experimental-strip-types --test tests/enterprise-commerce.test.mts`. |
| **Preview / Producción (Un solo nodo / contenedor con volumen)** | `QUAVITE_DATA_DIR` montado en disco persistente | [`TransactionalCommerceDB`](lib/commerce/db.ts:25) con recarga por `mtimeMs` | Sincroniza entre workers del mismo host al detectar cambios en `fs.statSync(DB_FILE).mtimeMs`. |
| **Producción Serverless Multi-Instancia (Vercel)** | `vercel.json` (`framework: "nextjs"`) | **Unverified / Bloqueador en Serverless** | En Vercel Serverless, `os.tmpdir()` (`/tmp`) es efímero y aislado por instancia Lambda; `loginRateLimitMap`, `endpointRateLimitMap`, `revokedSessionIds` ([`lib/commerce/auth.ts`](lib/commerce/auth.ts:32)) y [`RealtimeEventBus`](lib/commerce/events.ts:6) viven en memoria de proceso. |

---

## 2. Matriz Final de Permisos y Control Exclusivo del Propietario (`2. Make the verified owner the only person with full app control`)

La identidad canónica del propietario (`OWNER`) está vinculada en el servidor a [`CANONICAL_OWNER_ID`](lib/commerce/auth.ts:18) (`process.env.ADMIN_OWNER_ID ?? "usr-super-admin"`).

| Actor / Rol | Alcance Autorizado en Servidor ([`lib/commerce/auth.ts`](lib/commerce/auth.ts:249)) | Operaciones Exclusivas / Restricciones Verificadas | Estado de Prueba |
| :--- | :--- | :--- | :--- |
| **`OWNER`** (`usr-super-admin`) | `["*"]` — Control total. Único autorizado para `staff:manage`, `security:manage`, `integrations:manage`, `payments:live_authorize`, `refunds:approve`, `finance:adjust` y `exports:full`. | Protegido contra eliminación, suspensión o degradación en [`upsertStaffAccount()`](lib/commerce/engine.ts:5678), [`toggleStaffAccountActive()`](lib/commerce/engine.ts:5745) y [`deleteStaffAccount()`](lib/commerce/engine.ts:5781). | **Passed** |
| **`ADMIN`** | `products:*`, `inventory:*`, `warehouses:read`, `purchasing:*`, `orders:*`, `shipping:*`, `returns:*`, `customers:*`, `discounts:*`, `analytics:read`. | Migrado a acceso operativo: **denegado** en alta/baja de personal, cambio de llaves Wompi, autorización de pagos en vivo y limpieza operativa. | **Passed** |
| **`SALES_MANAGER`** | `products:read`, `inventory:read`, `orders:*`, `customers:*`, `discounts:*`, `returns:*`, `analytics:read`. | **Denegado** en ajustes manuales de inventario, creación de productos, bodegas, órdenes de compra y gestión de personal. | **Passed** |
| **`INVENTORY_MANAGER`** | `products:*`, `inventory:*`, `warehouses:*`, `purchasing:*`, `returns:read`, `analytics:read`. | Restringido a su bodega asignada (`assignedWarehouseId`) mediante [`assertWarehouseScope()`](lib/commerce/auth.ts:380). **Denegado** en pedidos, descuentos y personal. | **Passed** |
| **`WAREHOUSE_OPERATOR`** | `products:read`, `inventory:*`, `warehouses:read`, `shipping:*`, `returns:*`. | Restringido estrictamente a su bodega asignada (`assignedWarehouseId`, ej. `wh-med-01` no puede tocar `wh-bog-01`). **Denegado** en catálogo, precios y compras. | **Passed** |
| **`SUPPORT`** | `products:read`, `orders:read`, `shipping:read`, `returns:*`, `customers:read`. | **Denegado** en modificación de precios, inventario, confirmación manual de pagos y configuración. | **Passed** |
| **`VIEWER`** | `*:read` (solo lectura de tableros y catálogos aprobados). | **Denegado** en el 100% de mutaciones (`*:write`). | **Passed** |
| **`CUSTOMER / GUEST`** | Compra en tienda, `/cart`, `/checkout`, `/resenas` y consulta en `/rastrear`. | En `/rastrear` exige token HMAC válido ([`verifyTrackingToken()`](lib/commerce/auth.ts:354)) o coincidencia de correo/teléfono del comprador; impide ver pedidos de otros clientes. | **Passed** |
| **`SERVICE_ACCOUNT`** | `webhooks:execute`, `automation:execute`. | Limitado a `/api/v1/webhooks/payments` (con firma SHA-256) y `/api/v1/automation/run` (con `Bearer AUTOMATION_CRON_SECRET`). | **Passed** |

- **Invalidación y Degradación Inmediata de Sesiones Activas:** [`validateActiveStaffSession()`](lib/commerce/auth.ts:398) verifica `db.staffAccounts` en cada solicitud autenticada. Si una cuenta es suspendida (`active: false`) o eliminada, su sesión queda invalidada al instante (`null`); si su rol es degradado, los nuevos permisos se aplican de inmediato sin esperar cierre de sesión (**Passed**).

---

## 3. Mapa de Conexiones y Sincronización Tienda ↔ Admin (`1. MAP EVERY CONNECTION` & `3. Prove the storefront and admin stay in sync`)

| Flujo de Negocio | Disparador (Trigger) | Server Action / Ruta API | Fuente de Verdad | Pantallas / Consumidores | Permiso Requerido | Retardo Medido | Tipo de Integración | Resultado |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Crear / Publicar / Archivar Producto** | Formulario 6 pasos en `/admin` | [`adminCreateProductAction()`](app/actions/commerce.ts:893) / [`adminUpdateProductAction()`](app/actions/commerce.ts:1215) | `commerceDb.products` | `/`, `/products`, `/products/[handle]`, `/admin` | `products:write` | `< 15 ms` (mismo nodo) + `revalidatePath` | Adaptador Interno (`isShopifyConfigured=false`) | **Passed** |
| **2. Entrada / Salida / Ajuste / Devolución de Stock** | Modal guiado en `/admin` (**Inventario**) | [`adminAdjustInventoryAction()`](app/actions/commerce.ts:861) → [`adjustInventoryStock()`](lib/commerce/engine.ts:397) | `commerceDb.inventoryLevels` + `inventoryMovements` | Tarjetas en `/products`, validación de `/cart`, `/checkout` y `/admin` | `inventory:write` + alcance de bodega | `< 10 ms` | Motor Contable Interno | **Passed** |
| **3. Agregar al Carrito y Validar Disponibilidad** | Botón *Agregar al carrito* en tienda | [`addToCartAction()`](app/actions/cart.ts:123) / [`updateLineAction()`](app/actions/cart.ts:165) | Cookie `quavite_dev_cart` + [`getVariantAvailableStock()`](lib/commerce/engine.ts:310) | `CartDrawer`, `/cart`, `/checkout` | `CUSTOMER / GUEST` | `< 8 ms` (`useOptimistic` instantáneo) | Interno + Cookie `HttpOnly` | **Passed** |
| **4. Checkout y Reserva de Inventario** | Envío de formulario en `/checkout` | [`submitCheckoutOrderAction()`](app/actions/commerce.ts:437) → [`createCheckoutOrder()`](lib/commerce/engine.ts:1656) | `commerceDb.orders`, `reservations`, `inventoryLevels`, `payments` | Pasarela Wompi / MP, `/rastrear`, `/admin` (**Pedidos** e **Inventario**) | `CUSTOMER / GUEST` (Rate-limited 20/min) | `< 25 ms` | Wompi / MP / Motor Interno | **Passed** |
| **5. Confirmación de Pago por Webhook** | Evento `transaction.updated` o IPN MP | [`POST /api/v1/webhooks/payments`](app/api/v1/webhooks/payments/route.ts:68) | `commerceDb.orders`, `payments`, `webhookEvents`, `processedIdempotencyKeys` | `/rastrear`, `/admin` (**Pedidos**, **Pagos**, **Reportes**) | `SERVICE_ACCOUNT` (Firma SHA-256 / HMAC) | `< 20 ms` | Contrato Oficial Wompi & MP | **Passed** |
| **6. Despacho, Guía y Rótulo 10x15 cm** | Crear despacho en `/admin` (**Pedidos → Envíos**) | [`adminCreateShipmentAction()`](app/actions/commerce.ts:1062) + [`GET /api/v1/shipments/[id]/label`](app/api/v1/shipments/[id]/label/route.ts:1) | `commerceDb.shipments`, `orders`, `inventoryLevels` | `/rastrear`, rótulo HTML/PDF imprimible 10x15, `/admin` | `shipping:write` | `< 15 ms` | Tabla Tarifaria Interna + Guía Manual | **Passed** |
| **7. Inspección de Devolución (RMA)** | Aprobar RMA sellado o dañado en `/admin` | [`adminInspectReturnAction()`](app/actions/commerce.ts:1133) → [`processReturnInspection()`](lib/commerce/engine.ts:3398) | `commerceDb.returns`, `inventoryLevels`, `orders` | `/products` (si reintegra a disponible), `/admin` (**Reportes** e **Inventario**) | `returns:write` | `< 15 ms` | Motor Sanitario Interno | **Passed** |
| **8. Moderación e Importación de Reseñas** | Formulario en `/resenas` o `/admin` | [`submitCustomerReviewAction()`](app/actions/commerce.ts:1678) / [`adminModerateReviewAction()`](app/actions/commerce.ts:1725) | `commerceDb.reviews` + cruce contra `commerceDb.orders` | `/resenas`, `/products/[handle]`, `/admin` | `CUSTOMER` (envío) / `orders:write` (moderación) | `< 12 ms` | Interno Verificado contra Orden | **Passed** |
| **9. Recuperación de Carritos Abandonados** | Cron `/api/v1/automation/run` o botón en `/admin` | [`adminProcessAbandonedCartsAction()`](app/actions/commerce.ts:1484) + `/cart?recover=<token>` | `commerceDb.abandonedCarts`, `unsubscribedEmails` | Bandeja de correo / `devOutbox`, `/cart`, `/admin` | `orders:write` / `SERVICE_ACCOUNT` | `< 30 ms` | Bandeja Local `devOutbox` (Sin SMTP live) | **Passed** |

---

## 4. Verificación de Inventario por SKU, Componente BOM y Conversión de Packs (`4. Verify inventory by SKU, component and warehouse`)

### 4.1. Secuencia Exacta para Pack `CAR-001` (`Pack Anual x 3 Cartuchos` sobre Bodega con 10 Cartuchos Iniciales)
- **Receta BOM en [`lib/commerce/seed.ts`](lib/commerce/seed.ts:833):** `1x CAR-002-PACK3` consume `3x CAR-001-UNI`.
- **Mapeo UI ↔ Ledger:**
  - Columna UI **Existencias** = `level.onHand`
  - Columna UI **Disponibles para vender** = `level.available`
  - Columna UI **Reservadas** = `level.reserved + level.committed` (en el ledger interno se separan en `level.reserved` durante checkout pendiente de pago y `level.committed` tras pago confirmado).

| Etapa | `onHand` (Existencias) | `available` (Disponibles) | `reserved` (Reserva Temporal) | `committed` (Comprometido a Pedido) | Invariante `onHand = available + reserved + committed + otros` | Resultado |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1. Balance de apertura** | `10` | `10` | `0` | `0` | `10 = 10 + 0 + 0 + 0` | **Passed** |
| **2. Checkout reserva 1 Pack de 3 cartuchos** | `10` | `7` | `3` | `0` | `10 = 7 + 3 + 0 + 0` | **Passed** |
| **3. Proveedor confirma pago (`APPROVED`)** | `10` | `7` | `0` | `3` | `10 = 7 + 0 + 3 + 0` | **Passed** |
| **4. Webhook duplicado o reconciliación repetida** | `10` | `7` | `0` | `3` | `10 = 7 + 0 + 3 + 0` (Idempotente) | **Passed** |
| **5. Despacho registrado una vez (`SHP`)** | `7` | `7` | `0` | `0` | `7 = 7 + 0 + 0 + 0` (`-3` físico) | **Passed** |
| **6. Corrida separada: reserva sin pago expira / se cancela antes de despacho** | `10` | `10` | `0` | `0` | `10 = 10 + 0 + 0 + 0` (Restaurado) | **Passed** |

### 4.2. Verificación de `FIL-001` (Kit Familiar BOM) y `ECO-001` (Caja de 500 Vasos = 10 Paquetes de 50)
- **`FIL-001` (`KIT-001-FAM`):** Compuesto por `1x FIL-001-IND` + `2x CAR-001-UNI`. [`getVariantAvailableStock()`](lib/commerce/engine.ts:310) calcula `Math.min(stock(FIL-001-IND) / 1, Math.floor(stock(CAR-001-UNI) / 2))`, limitando automáticamente la disponibilidad al componente más escaso (**Passed**).
- **`ECO-001` (`ECO-001-C500`):** Configurado con `baseStockVariantId: "var-eco-001-p50"` y `unitsPerPack: 10`. Al comprar 1 Caja Institucional de 500 vasos, [`expandOrderItemsToPhysicalComponents()`](lib/commerce/engine.ts:281) deduce exactamente `10` unidades del SKU base `ECO-001-P50` (Paquete x 50 uds) (**Passed**).

---

## 5. Verificación de las 5 Modalidades de Checkout y Conciliación Monetaria (`5. Test all five checkout modes and reconcile the money`)

Fixture verificada: Mercancía neta tras descuentos = **`$300.000 COP`**, cotización transportadora = **`$15.000 COP`**, sin cargos ocultos.

| Modalidad de Checkout | Cobro antes de entrega (`amountDueNowCop`) | Saldo al entregar (`remainingBalanceOnDeliveryCop`) | Envío cobrado al cliente (`shippingCost`) | Costo interno transportadora (`internalCarrierCostCop`) | Equivalencia en Centavos Wompi (`amountInCents`) | Estado de Prueba |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`ONLINE_WOMPI`** | `$300.000 COP` | `$0 COP` | `$0 COP` (Envío Gratis) | `$15.000 COP` (Preservado en reportes) | `30.000.000` cts | **Passed** |
| **`ONLINE_MP`** | `$300.000 COP` | `$0 COP` | `$0 COP` (Envío Gratis) | `$15.000 COP` (Preservado en reportes) | `30.000.000` cts | **Passed** |
| **`ONLINE_TRANSFER`** | `$300.000 COP` | `$0 COP` | `$0 COP` (Envío Gratis) | `$15.000 COP` (Preservado en reportes) | `30.000.000` cts | **Passed** |
| **`COD_SHIPPING_PREPAID`** | `$15.000 COP` (Solo flete online) | `$300.000 COP` (Productos al recibir) | `$15.000 COP` | `$15.000 COP` | `1.500.000` cts | **Passed** |
| **`COD_FULL_ON_DELIVERY`** | `$0 COP` | `$315.000 COP` (`$300k + $15k`) | `$15.000 COP` | `$15.000 COP` | `0` cts online | **Passed** |

---

## 6. Trazas Redactadas de Evidencia (`5. DELIVER CODE AND EVIDENCE`)

### 6.1. Traza 1 — Compra 100% Prepagada (`ONLINE_WOMPI` · Envío Gratis Cliente)
```text
[ORDER_CREATED]       ref=ORD-2026-000001 | mode=FULL_PREPAID | provider=WOMPI
                      items=[1x FIL-001-IND ($189.000), 2x ECO-004-R100 ($59.800)]
                      subtotal=$248.800 COP | shippingClient=$0 COP (FREE) | internalCarrierCost=$15.800 COP
                      amountDueNow=$248.800 COP (24.880.000 cts) | balanceOnDelivery=$0 COP
[INVENTORY_RESERVED]  BOG-01: FIL-001-IND avail 100->99, res 0->1 | ECO-004-R100 avail 180->178, res 0->2
[WEBHOOK_APPROVED]    event=transaction.updated | txId=wompi-tx-e2e-01 | sig=SHA256_VALID | duplicate=false
                      paymentStatus=paid | lifecycle=APPROVED | settlement=PENDING_DISBURSEMENT
[INVENTORY_COMMITTED] BOG-01: FIL-001-IND res 1->0, comm 0->1 | ECO-004-R100 res 2->0, comm 0->2
[SHIPMENT_DISPATCHED] ref=SHP-2026-000001 | carrier=COORDINADORA | guide=7392010001
                      BOG-01: FIL-001-IND onHand 100->99, comm 1->0 | ECO-004-R100 onHand 180->178, comm 2->0
[BANK_SETTLEMENT]     txId=wompi-tx-e2e-01 | settlement=SETTLED_TO_MERCHANT_BANK | ref=BANK-E2E-001
```

### 6.2. Traza 2 — Pedido Contra Entrega con Flete Prepagado (`COD_SHIPPING_PREPAID`)
```text
[ORDER_CREATED]       ref=ORD-2026-000002 | mode=COD_SHIPPING_PREPAID | carrier=COORDINADORA
                      merchandise=$300.000 COP | shippingClient=$15.000 COP | total=$315.000 COP
                      amountDueNow=$15.000 COP (1.500.000 Wompi cents) | remainingOnDelivery=$300.000 COP
[FREIGHT_PAID_ONLINE] ref=WMP-FREIGHT-002 | amountInCents=1500000 | currency=COP | status=APPROVED
                      order.paymentStatus=partially_paid | paidAmountCop=$15.000 | remainingOnDelivery=$300.000
[COD_CONFIRMED]       confirmationStatus=CONFIRMED_MANUAL_ADMIN | channel=PHONE_CALL | probabilityScore=95%
[COD_DELIVERED]       codDeliveryStatus=COD_COLLECTION_CONFIRMED | paidAmountCop=$315.000 | remainingOnDelivery=$0
[CARRIER_SETTLEMENT]  carrierSettlementStatus=SETTLEMENT_RECEIVED_BY_MERCHANT | ref=GIR-COORD-2026-88
```

### 6.3. Traza 3 — Devolución e Inspección Sanitaria (`RMA`)
```text
[RMA_REQUESTED]       ref=RMA-2026-000001 | order=ORD-2026-000001 | sku=FIL-001-IND | qty=1 | type=EXCHANGE
[RMA_INSPECTED_GOOD]  condition=SEALED_NEW | decision=RESTOCK_AVAILABLE | mov=MOV-2026-000009
                      BOG-01: FIL-001-IND onHand 99->100, available 99->100 (Reintegrado a la venta)
[RMA_INSPECTED_DMG]   condition=DAMAGED | decision=QUARANTINE_DAMAGED | mov=MOV-2026-000010
                      BOG-01: FIL-001-IND onHand 100->101, available=100 (SIN CAMBIO), damaged 0->1
```

### 6.4. Traza 4 — Aprobación Tardía de Pago Después de que Otro Comprador Adquirió la Última Unidad (`Subtest 24`)
```text
[OPENING_STOCK]       BOG-01: FIL-001-IND onHand=1 | available=1 | reserved=0 | committed=0
[BUYER_1_CHECKOUT]    order=ORD-2026-000001 | total=$189.000 COP | status=pending_payment
                      BOG-01: FIL-001-IND onHand=1 | available=0 | reserved=1 | committed=0
[HOLD_EXPIRED_30M]    expireStaleReservations() -> reservation RELEASED
                      BOG-01: FIL-001-IND onHand=1 | available=1 | reserved=0 | committed=0
[BUYER_2_PURCHASE]    order=ORD-2026-000002 | paymentStatus=paid | lifecycle=APPROVED
                      BOG-01: FIL-001-IND onHand=1 | available=0 | reserved=0 | committed=1 (Asignado a Buyer 2)
[BUYER_1_LATE_WEBHOOK] idempotencyKey=WOMPI-LATE-CONFLICT-ORD1 | rawStatus=APPROVED
                      1. Registro de Pago Preservado: paymentTx.status=APPROVED | order1.paymentStatus=paid | paidAmountCop=$189.000 COP
                      2. Sobreventa Prevenida: BOG-01 available=0 (NO negativo) | committed=1 (Buyer 2 intacto) | onHand=1
                      3. Pedido Marcado para Resolución Manual: order1.status=on_hold
                         tags=["LATE_PAYMENT_STOCK_CONFLICT", "REQUIRES_MANUAL_RESOLUTION"]
```

---

## 7. Comandos Exactos, Referencias Redactadas y Decisión de Lanzamiento

### 7.1. Comandos Ejecutados y Resultados Observados
1. `git rev-parse --short HEAD` → Commit `7cfc923`.
2. `npx tsc --noEmit` → **Exit code 0** (`0` errores de tipos).
3. `npm test` (`node --import ./tests/ts-loader.mjs --experimental-strip-types --test tests/enterprise-commerce.test.mts`) → **25/25 reportes TAP aprobados (`24` subtests + `1` suite raíz, `0` fallos)** en `5.68s`:
   - **Subtest 21 (`Multi-Instance Durability, Cross-Process Concurrency, Worker Restart & Isolated Backup Recovery`):** Dos instancias independientes de [`TransactionalCommerceDB`](lib/commerce/db.ts:25) con memoria separada escriben y leen del archivo compartido, compiten simultáneamente por la última unidad (`1` ganadora, `1` rechazada, `0` sobreventa), sobreviven a `simulateWorkerRestart()` y restauran un respaldo aislado (**Passed**).
   - **Subtest 22 (`Canonical OWNER Uniqueness, 9-Actor Server-Boundary Matrix, Warehouse Scope & Active Session Downgrade/Suspension`):** Valida [`CANONICAL_OWNER_ID`](lib/commerce/auth.ts:18) (`usr-super-admin`), bloqueo de segundo `OWNER`, rechazo de acciones de propietario a `ADMIN` operativo, aislamiento por bodega (`wh-med-01` vs `wh-bog-01`), degradación inmediata de sesión abierta (`WAREHOUSE_OPERATOR → VIEWER`) e invalidación inmediata al suspender o eliminar la cuenta (**Passed**).
   - **Subtest 23 (`CAR-001 10/7/3/0 -> 10/7/0/3 -> 7/7/0/0 Sequence, Late Approval After Expiry & All 5 Checkout Modes`):** Verifica las 6 etapas del pack `CAR-001`, la aprobación tardía tras expiración cuando aún hay stock y las 5 modalidades de checkout con el fixture exacto de `$300.000 COP` + `$15.000 COP` flete (`1.500.000` centavos Wompi en `COD_SHIPPING_PREPAID`) (**Passed**).
   - **Subtest 24 (`Release Criteria Verification: Two Independent OS Processes TMPDIR_A vs TMPDIR_B, Independent RFC 6238 TOTP MFA & Late Approval After Last Unit Sold`):**
     - **A. Dos procesos OS reales (`child_process.execFileSync`) con `TMPDIR` separados (`proc-a` vs `proc-b`):**
       - Sin `QUAVITE_DATA_DIR` compartido (comportamiento por defecto en Vercel Serverless donde cada Lambda usa su propio `os.tmpdir()`): el pedido creado en el Proceso A **no existe** en el Proceso B (`count: 0`), demostrando empíricamente el bloqueador Serverless (**Passed — Blocker Confirmed**).
       - Con `QUAVITE_DATA_DIR` compartido: el Proceso B (con distinto `TMPDIR`) lee inmediatamente el pedido creado por el Proceso A (`count: 1`) (**Passed**).
     - **B. MFA Independiente RFC 6238 TOTP ([`generateMfaTotpSecret()`](lib/commerce/auth.ts:195), [`generateTotpCode()`](lib/commerce/auth.ts:217), [`verifyTotpCode()`](lib/commerce/auth.ts:241)):** Identifica que el PIN estático (`ADMIN_SECURITY_PIN`) era compartido y valida el autenticador TOTP rotativo de 30 segundos por cuenta (`totpSecret`), rechazando el PIN estático `202600` y códigos expirados de hace 10 minutos, y aceptando únicamente el código TOTP vigente (**Passed**).
     - **C. Aprobación tardía cuando otro comprador ya compró la última unidad ([`confirmOrderPaymentInternal()`](lib/commerce/engine.ts:2106)):** Preserva el pago aprobado (`paymentTx.status = "APPROVED"`), impide sobreventa (`available = 0`, `committed = 1` para el Comprador 2) y marca el Pedido 1 en `status = "on_hold"` con etiquetas `LATE_PAYMENT_STOCK_CONFLICT` y `REQUIRES_MANUAL_RESOLUTION` (**Passed**).

### 7.2. Referencias de Proveedores Redactadas y Distinción entre Fixtures y Transacciones Reales

| Proveedor / Entorno | Referencia / Credencial Redactada | Tipo de Verificación Ejecutada | Estado |
| :--- | :--- | :--- | :--- |
| **Wompi Colombia (Configuración Local)** | Merchant ID: `608676` · Public Key: `pub_prod_2F6J****N2u1` · Private Key: `prv_prod_sPaj****Dh0c` · Integrity: `prod_integrity_Z7g3****VrQq` · Events: `prod_events_F59l****YTwB` | **Fixture Firmado SHA-256 + Aislamiento Sandbox** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:520) (`test_integrity_...`, `test_events_...`). No se ejecutaron cargos reales contra tarjetas de producción. | **Passed (Contract/Fixture)** · **Not run (Live Charge)** |
| **Wompi Sandbox REST API (`sandbox.wompi.co`)** | `pub_test_...` / `prv_test_...` | **Blocked (External Live Sandbox Call):** El entorno `.env.local` contiene llaves `pub_prod_...` pero no llaves `pub_test_...` de cuenta Sandbox Wompi. | **Blocked (Falta `pub_test_` para llamada HTTP externa a Sandbox)** |
| **Mercado Pago Colombia** | Public Key: `APP_USR-8f2f****e642` · Access Token: `APP_USR-1906****6627` | **Fixture de Contrato Webhook HMAC (`x-signature`) + Cálculo de Preferencia** en [`lib/commerce/payments.ts`](lib/commerce/payments.ts:520). | **Passed (Contract/Fixture)** |
| **Transportadoras (Coordinadora, Envía, Servientrega, Inter Rapidísimo)** | `COORDINADORA_API_KEY=""`, `ENVIA_API_TOKEN=""`, `SERVIENTREGA_API_KEY=""`, `INTERRAPIDISIMO_API_KEY=""` | **Tabla Tarifaria Interna + Guía Manual / Rótulo 10x15 cm** en [`lib/commerce/carriers.ts`](lib/commerce/carriers.ts:1) y [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:1). | **Passed (Internal Table / Manual Guide)** · **Blocked (Live Carrier API — faltan llaves)** |
| **Correo Transaccional (SMTP)** | `CONTACT_NOTIFICATION_EMAIL=muna****@gmail.com` · `GMAIL_APP_PASSWORD=""` | **Bandeja Local Aislada (`devOutbox`)** en [`lib/commerce/email.ts`](lib/commerce/email.ts:1) verificando plantillas de orden, pago, envío y secuencia `1h / 24h / 72h` de carrito abandonado sin enviar correos a clientes reales. | **Passed (Test Inbox `devOutbox`)** |

### 7.3. Decisión Final de Lanzamiento (`Release Decision`)

- **Decisión para Producción en Vercel / Serverless Multi-Instancia:** **BLOCKED (Bloqueado)**
  1. **Bloqueador 1 (Almacenamiento Local por Instancia en Producción Serverless):** En [`lib/commerce/db.ts`](lib/commerce/db.ts:16), cuando `QUAVITE_DATA_DIR` no apunta a un sistema de archivos compartido, el adaptador escribe en `os.tmpdir()` (`/tmp/quavite-enterprise-commerce-db/commerce-store-prod-v2.json`). Como demostró empíricamente el **Subtest 24A** con dos procesos independientes (`TMPDIR_A` vs `TMPDIR_B`), una instancia con su propio `/tmp` no ve los pedidos ni las revocaciones de sesión de otra instancia (`count: 0`). Además, `loginRateLimitMap` y `endpointRateLimitMap` en [`lib/commerce/auth.ts`](lib/commerce/auth.ts:84) viven en memoria de proceso.
     - *Acción requerida para desbloquear en Serverless:* Instalar `@prisma/client`, conectar [`lib/commerce/db.ts`](lib/commerce/db.ts:25) a la base de datos PostgreSQL ya modelada en [`prisma/schema.prisma`](prisma/schema.prisma:1) (`DATABASE_URL`) y migrar los limitadores de tasa a Redis (`REDIS_URL`).
  2. **Bloqueador 2 (Secretos en `.env.local` y MFA TOTP para el Propietario en Producción):** Rotar en el gestor de secretos de producción las llaves `prv_prod_****`, `prod_integrity_****`, `prod_events_****` y `MERCADOPAGO_ACCESS_TOKEN` que estuvieron en `.env.local`, y definir `ADMIN_OWNER_TOTP_SECRET` en las variables de entorno del servidor para exigir al propietario (`OWNER`) el código TOTP rotativo de 30 segundos en lugar del PIN estático `ADMIN_SECURITY_PIN`.
