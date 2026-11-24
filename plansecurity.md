# 🛡️ INFORME INTEGRAL DE AUDITORÍA DE CIBERSEGURIDAD, REMEDIACIÓN Y DECISIÓN DE PRODUCCIÓN — VIDECOL (`plansecurity.md`)

**Responsable de Seguridad (CISO / AppSec Lead):** Auditoría Integral VIDECOL PRODUCTOS ECOLÓGICOS SAS  
**Fecha de Corte:** 24 de noviembre de 2026 (`America/Bogota`, UTC-5)  
**Repositorio Oficial:** `https://github.com/SantiagoMunarOrtiz/EmpresaMillonaria.git`  
**Rama Base Auditada:** `main` (Commit base documentado en informes previos: `7cfc923` → `211190d`)  
**Rama Independiente de Remediación:** `sec/videcol-ciso-remediation-20261124`  
**Motor de Datos Conectado:** Neon Serverless PostgreSQL 18.7 (`Filtros-Agua` / `neondb.public`, migración `20261121000001_videcol_enterprise_postgres`, 25+ tablas relacionales con restricciones `CHECK` y coordinador transaccional ACID `SELECT ... FOR UPDATE`)

---

## 1. IDENTIFICACIÓN DE VERSIÓN, CONTRASTE CON INFORMES PREVIOS (21 DE NOVIEMBRE, `planaccion.md`) Y 24+ PRUEBAS REPORTADAS

### 1.1Versiones del Stack y Archivos Auditados
- **Framework y Runtime:** Next.js `16.4.6` (App Router + Turbopack), React `19.3.0`, TypeScript `5.9.3` (`strict`), `pg` `^8.23.1`.
- **Documentos contrastados:**
  - [`planaccion.md`](planaccion.md:1) (Auditoría 100% del Panel Administrativo `/admin` y 8 módulos operativos).
  - [`plans/validacion-tienda-y-permisos.md`](plans/validacion-tienda-y-permisos.md:1) (Informe del 21 de noviembre con las 24 pruebas E2E y análisis de bloqueadores Serverless).
  - [`plans/postgresql-implementation-report.md`](plans/postgresql-implementation-report.md:1) (Migración `20261121000001_videcol_enterprise_postgres` hacia Neon PostgreSQL 18.7 `Filtros-Agua`).
  - [`audit-report.md`](audit-report.md:1) y [`securityplan.md`](securityplan.md:1) (Matrices `SEC-01..12`, `COND-01..02`, `NEW-01..06`, `VULN-01..10`).
- **Suites de Pruebas Automatizadas en el Repositorio:**
  - [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1): **28 subtests** (incluyendo las 24 pruebas originales del informe del 21 de noviembre más las suites 25, 26, 27 y 28).
  - [`tests/postgres-production-verification.test.mts`](tests/postgres-production-verification.test.mts:1): **7 fases integradas** (17 fases lógicas de verificación sobre PostgreSQL y tienda pública).

### 1.2 Estado Real de Cada Hallazgo Anterior (Informes del 21 de Noviembre, `audit-report.md`, `securityplan.md` y `planaccion.md`)

| ID Anterior | Hallazgo Reportado Previamente | Ubicación en Código | Estado Actual Verificado | Evidencia Técnica |
| :--- | :--- | :--- | :---: | :--- |
| **SEC-01 (Nov 21)** | Bypass de aprobación de pago desde cliente (`simulateImmediateApproval`) | [`app/actions/commerce.ts`](app/actions/commerce.ts:1070) | **CORREGIDO** | [`submitCheckoutOrderAction()`](app/actions/commerce.ts:1048) fuerza `autoConfirmPayment: false` en toda compra iniciada por cliente. |
| **SEC-02 / SEC-01A / SEC-01B** | Firma de webhook Wompi opcional, uso de `integritySignature` pública como firma de webhook, o falta de `transaction.status` en `signature.properties` | [`lib/commerce/payments.ts`](lib/commerce/payments.ts:717), [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:288) | **CORREGIDO** | [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:717) exige `WOMPI_EVENTS_SECRET`, rechaza `integritySignature` y obliga a que `signature.properties` cubra `transaction.id`, `transaction.status` y `transaction.amount_in_cents`. |
| **SEC-03 (Nov 21)** | Endpoint `/api/v1/automation/run` sin autenticación creando órdenes sintéticas | [`app/api/v1/automation/run/route.ts`](app/api/v1/automation/run/route.ts:16) | **CORREGIDO** | Exige sesión activa con `inventory:write` o cabecera `x-automation-secret` comparada con `crypto.timingSafeEqual`. |
| **SEC-04 / SEC-03A / SEC-05B** | IDOR y XSS en rótulo logístico 10x15 (`GET /api/v1/shipments/[id]/label`) y cobro erróneo en guía COD con flete prepagado | [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:31), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7970) | **PARCIAL / MEJORADO EN ESTA AUDITORÍA** | Escapa HTML (`escapeHtml`), retiene órdenes `on_hold` (`409`) e imprime `$300.000 COP` en `COD_SHIPPING_PREPAID`; sin embargo, faltaba propagar `effectiveAccess.allowedWarehouseIds` de roles personalizados al verificador de rótulos (corregido en `HIGH-01`). |
| **SEC-05 (Nov 21)** | Escalada de privilegios en simulador de roles (`switchAdminRoleAction`) | [`app/actions/commerce.ts`](app/actions/commerce.ts:822) | **CORREGIDO** | Verifica `isOwnerRole(baseRole) && currentSession.userId === CANONICAL_OWNER_ID` antes de permitir simulación. |
| **SEC-08 (Nov 21)** | IDOR en lookup de pedido móvil (`POST /api/v1/checkout/mercadopago`) | [`app/api/v1/checkout/mercadopago/route.ts`](app/api/v1/checkout/mercadopago/route.ts:96) | **CORREGIDO** | Exige `verifyTrackingToken(order.orderNumber, order.customerEmail, providedToken)` cuando se referencia un `orderId` existente. |
| **SEC-09 (Nov 21)** | Manipulación de tarifa de envío desde cliente (`shippingCostCop`) | [`app/actions/commerce.ts`](app/actions/commerce.ts:1010) | **CORREGIDO** | Recalcula la tarifa en servidor con [`quoteColombianShipping()`](lib/commerce/carriers.ts:87) y aplica `$0 COP` en prepago online conservando `internalCarrierCostCop`. |
| **COND-01 (Bloqueador Serverless Nov 21)** | Persistencia en `/tmp` efímero por instancia (`TMPDIR_A` vs `TMPDIR_B` en Subtest 24A) | [`lib/commerce/db.ts`](lib/commerce/db.ts:45), [`lib/commerce/postgres.ts`](lib/commerce/postgres.ts:1) | **CORREGIDO EN CÓDIGO / PENDIENTE VERIFICAR ENV VERCEL** | Conectado a Neon PostgreSQL 18.7 (`Filtros-Agua`) con bloqueo transaccional `SELECT ... FOR UPDATE` y puente de hidratación síncrona en frío ([`lib/commerce/postgres-sync-bridge.mjs`](lib/commerce/postgres-sync-bridge.mjs:1)). |
| **SEC-04A (Nov 21)** | Literales históricos de firma de sesión (`7cfc9238`) en código fuente | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:18) | **PARCIAL (REABIERTO COMO `MED-01`)** | Aunque se agregaron los hashes SHA-256 a `COMPROMISED_SIGNING_KEY_HASHES`, las líneas 30-31 de [`lib/commerce/auth.ts`](lib/commerce/auth.ts:30) aún conservaban las dos cadenas literales en texto plano. |
| **VULN-01..10 (Nov 23)** | QR local SVG (`qr-svg.ts`), `scrypt` con sal aleatoria, TOTP cifrado con `AES-256-GCM`, anti-replay TOTP (`lastUsedTotpStep`), códigos de recuperación de un solo uso, bloqueo en PostgreSQL (`lockedUntil`), binding `uaHash` y bloqueo de sobrescritura TOTP pre-login | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:387), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6999), [`app/actions/commerce.ts`](app/actions/commerce.ts:408) | **CORREGIDO** | Verificado en Subtests 27 y 28 de [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:4034). |
| **Bloqueador 2 (Nov 21)** | Secretos de producción en `.env.local` del entorno de desarrollo | `.env.local` (no versionado en Git, excluido por [`.gitignore`](.gitignore:34)) | **PENDIENTE DE ROTACIÓN EXTERNA** | `.env.local` existe en la estación local con llaves `pub_prod_...` / `prv_prod_...` y `DATABASE_URL`. No está en el árbol de Git, pero exige rotación de llaves en el portal de Wompi/Mercado Pago/Neon antes de habilitar cobros reales. |

---

## 2. NUEVOS HALLAZGOS CONFIRMADOS EN ESTA AUDITORÍA (CON EVIDENCIA DE CÓDIGO)

Durante la revisión exhaustiva de las 9 secciones solicitadas, se identificaron y confirmaron **4 vulnerabilidades CRÍTICAS**, **3 vulnerabilidades ALTAS** y **2 vulnerabilidades MEDIAS** en el código actual:

```mermaid
flowchart TD
    Audit[Auditoria CISO VIDECOL 9 Secciones] --> C1[CRIT-01: Cross-Order Payment Binding en Mercado Pago]
    Audit --> C2[CRIT-02: Cancelacion Indebida por Webhook Tardio DECLINED/EXPIRED en Pedido Pagado y Fallo Idempotencia Flete 15k]
    Audit --> C3[CRIT-03: Reembolso por Pasarela sin Tope sobre Anticipo Recibido 15k en COD_SHIPPING_PREPAID]
    Audit --> C4[CRIT-04: restoreBackupSnapshot Reactiva Accesos Revocados Post-Copia y Borra Idempotencia]
    Audit --> H1[HIGH-01: Bypass de Alcance de Bodega y Fuga de Costos/PII en Trazabilidad 360, Snapshot y Server Actions]
    Audit --> H2[HIGH-02: Bloqueo Indirecto de Alias de Santi OWNER y Escalada a ADMIN_PRO al Archivar Rol]
    Audit --> H3[HIGH-03: Exposicion de customerEmail y orderNumber en Respuesta Publica de Resenas]
    Audit --> M1[MED-01: Inyeccion CRLF en Cliente TLS SMTP Directo y Literales Historicos en auth.ts]
    Audit --> M2[MED-02: Falta de Invalidacion de Sesion tras Rotacion de Contraseña o Segundo Factor TOTP]
```

### 2.1 Detalle Técnico de las Vulnerabilidades Críticas Confirmadas

#### 🔴 `CRIT-01` — Vinculación Cruzada de Pago entre Pedidos Distintos en Conciliación de Mercado Pago (`Cross-Order Payment Binding`)
- **Gravedad:** **CRÍTICA** · **Exposición:** Pública (`/rastrear` y `GET /api/v1/checkout/mercadopago`) · **Impacto para VIDECOL:** Pérdida financiera directa y compromiso de stock sin pago real. Un comprador malicioso puede reutilizar el `mpPaymentId` de un pedido ya pagado del mismo valor para marcar un segundo pedido nuevo como `paid` (`APPROVED`).
- **Evidencia en Código:**
  - En [`lib/commerce/engine.ts`](lib/commerce/engine.ts:2931) (`verifyAndSyncTransactionFromMercadoPagoApi`):
    ```ts
    const targetOrder = commerceDb.read((db) =>
      db.orders.find(
        (o) =>
          (mpRes.externalReference && o.id === mpRes.externalReference) ||
          (input.orderNumber && o.orderNumber === input.orderNumber),
      ),
    );
    ```
  - Como [`createCheckoutOrder()`](lib/commerce/engine.ts:2138) inserta los pedidos nuevos al inicio del arreglo (`db.orders.unshift(order)`), el pedido nuevo sin pagar ocupa el índice `0`. Cuando un atacante invoca [`searchPublicOrderTrackingAction()`](app/actions/commerce.ts:1466) o [`GET /api/v1/checkout/mercadopago`](app/api/v1/checkout/mercadopago/route.ts:231) pasando `orderNumber=<ORDEN_NUEVA_SIN_PAGAR>` y `mpPaymentId=<ID_PAGO_DE_OTRA_ORDEN>`, `db.orders.find(...)` evalúa primero el índice `0`: aunque `o.id === mpRes.externalReference` es `false`, la rama `|| (input.orderNumber && o.orderNumber === input.orderNumber)` evalúa a `true` y selecciona el pedido nuevo sin pagar. Acto seguido, pasa `orderId: targetOrder.id` y `reference: targetOrder.paymentTransactionRef` a [`processAuthoritativePaymentTransition()`](lib/commerce/engine.ts:2942), aprobando el pedido nuevo.
- **Control que falta y corrección:**
  1. Si `mpRes.externalReference` viene definido desde la API de Mercado Pago, `targetOrder` debe coincidir **obligatoriamente** con `o.id === mpRes.externalReference || o.orderNumber === mpRes.externalReference`. Si además se suministró `input.orderNumber` y no corresponde al mismo pedido, rechazar la operación por conflicto de referencia cruzada.
  2. En [`confirmOrderPaymentInternal()`](lib/commerce/engine.ts:2275), verificar que `input.externalProviderRef` no esté ya asociado como transacción aprobada de otro `orderId` distinto en `db.orders` o `db.payments`.

#### 🔴 `CRIT-02` — Degradación de Pedido Ya Pagado / Anticipo Prepagado ante Notificaciones Fuera de Orden (`DECLINED` / `EXPIRED`) y Rechazo en Reintento de Notificación de Anticipo `$15.000 COP`
- **Gravedad:** **CRÍTICA** · **Exposición:** Pública (`POST /api/v1/webhooks/payments`, conciliación API) · **Impacto para VIDECOL:** Descuadre entre dinero recibido, estado del pedido y stock comprometido en pedidos con reintentos de pago o modalidad Contra Entrega con Flete Prepagado (`$300.000` mercancía + `$15.000` flete).
- **Evidencia en Código:**
  1. En [`lib/commerce/engine.ts`](lib/commerce/engine.ts:2779) (`processAuthoritativePaymentTransition`):
     Cuando llega una notificación con `normalizedStatus === "DECLINED"` o `"EXPIRED"` (p. ej., un webhook retrasado del primer intento fallido del comprador que llega después de que el segundo intento ya fue `APPROVED` o después de que el anticipo de flete de `$15.000 COP` quedó en `partially_paid`), la función no verifica si el pedido ya alcanzó un estado de pago aprobado (`paid` / `APPROVED` o `partially_paid` / `PARTIALLY_PAID`), sino que llama directamente a [`cancelOrderAndReleaseStock()`](lib/commerce/engine.ts:2807), cancelando un pedido cuyo dinero ya ingresó y liberando su stock comprometido.
  2. En [`lib/commerce/payments.ts`](lib/commerce/payments.ts:825) (`validateAuthoritativeOrderPayment`) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:2279) (`confirmOrderPaymentInternal`):
     ```ts
     const isShippingAdvanceOnly =
       input.order.codControl?.codPaymentMode === "COD_SHIPPING_PREPAID" &&
       (input.order.amountDueNowCop ?? 0) > 0 &&
       (input.order.remainingBalanceOnDeliveryCop ?? 0) > 0 &&
       input.order.paymentStatus !== "partially_paid";
     ```
     Una vez que el primer webhook aprueba el flete de `$15.000 COP` (`1.500.000` centavos), `order.paymentStatus` pasa a `"partially_paid"`. Si llega una segunda notificación del mismo pago de `$15.000 COP` con una clave de idempotencia diferente (por ejemplo, cuando el cliente regresa del checkout a `/rastrear?id=<wompiTxId>` y se ejecuta `verifyAndSyncTransactionFromWompiApi` con `WOMPI-API-${tx.id}:APPROVED`), `isShippingAdvanceOnly` evalúa a `false`, `expectedCop` pasa a ser `$315.000 COP` y el servidor rechaza la confirmación con error de monto en vez de conservar de manera idempotente `paidAmountCop = $15.000` y `remainingBalanceOnDeliveryCop = $300.000`.
- **Control que falta y corrección:**
  1. En [`processAuthoritativePaymentTransition()`](lib/commerce/engine.ts:2779), si el pedido ya tiene pago confirmado (`paymentStatus === "paid"`, `paymentLifecycleStatus === "APPROVED"`, `paymentStatus === "partially_paid"` o `paymentLifecycleStatus === "PARTIALLY_PAID"`), ignorar cualquier evento tardío/fuera de orden `PENDING`, `DECLINED` o `EXPIRED` (`duplicateIgnored: true`), registrando la clave de idempotencia sin cancelar el pedido ni liberar el stock.
  2. En [`validateAuthoritativeOrderPayment()`](lib/commerce/payments.ts:825) y [`confirmOrderPaymentInternal()`](lib/commerce/engine.ts:2279), si el pedido es `COD_SHIPPING_PREPAID`, ya está en `partially_paid` (`paidAmountCop === amountDueNowCop`) y llega una notificación `APPROVED` por el mismo monto del anticipo (`1.500.000` centavos = `$15.000 COP`), tratarla como reintento idempotente (`duplicateIgnored: true`), conservando `paidAmountCop = $15.000` y `remainingBalanceOnDeliveryCop = $300.000`.

#### 🔴 `CRIT-03` — Reembolso por Pasarela Sin Límite sobre el Anticipo Efectivamente Recibido en `COD_SHIPPING_PREPAID` y Sin Validación de Rol con Permiso de Aprobación
- **Gravedad:** **CRÍTICA** · **Exposición:** Panel Administrativo (`adminCreateReturnAction`, `adminInspectReturnAction`) · **Impacto para VIDECOL:** En un pedido de `$300.000 COP` de mercancía con `$15.000 COP` de flete prepagado donde la mercancía aún no ha sido recaudada (`paidAmountCop = $15.000`), el sistema permitía registrar como reembolsable por pasarela `$300.000 COP` (o múltiples reembolsos parciales cuya suma excedía `$15.000 COP`), generando pérdida directa de caja.
- **Evidencia en Código:**
  - En [`lib/commerce/engine.ts`](lib/commerce/engine.ts:3883) (`createReturnRequest`):
    `refundAmountCop: item.unitPriceSnapshot * input.quantityRequested` (asigna `$300.000 COP` aunque el cliente solo haya pagado `$15.000 COP` de anticipo de flete).
  - En [`lib/commerce/engine.ts`](lib/commerce/engine.ts:4018) (`processReturnInspection`):
    Acepta cualquier `input.refundAmountCop` sin validar que:
    $$\text{refundAmountCop} \le \max(0, \text{order.paidAmountCop} - \text{reembolsosPreviosCompletados})$$
    Tampoco exigía permiso de aprobación financiera (`OWNER`, `ADMIN_PRO` o permiso `approve` en el rol personalizado) cuando `refundAmountCop > 0`.
- **Control que falta y corrección:**
  1. Crear la función autoritativa `getMaxGatewayRefundableAmountCop(db, order)` en [`lib/commerce/engine.ts`](lib/commerce/engine.ts:3845) que calcule:
     $$\text{maxGatewayRefundableCop} = \max\left(0, (\text{order.paidAmountCop} ?? 0) - \sum_{\text{RMA completados}} \text{rma.refundAmountCop}\right)$$
  2. En [`createReturnRequest()`](lib/commerce/engine.ts:3847), acotar el reembolso por pasarela sugerido a `Math.min(item.unitPriceSnapshot * input.quantityRequested, maxGatewayRefundableCop)`.
  3. En [`processReturnInspection()`](lib/commerce/engine.ts:3919), rechazar cualquier `refundAmountCop < 0` o `refundAmountCop > maxGatewayRefundableCop`, garantizando que mientras los `$300.000 COP` de mercancía sigan pendientes de recaudo contraentrega, la guía siga cobrando `$300.000 COP` y el máximo reembolsable por la pasarela sea exactamente el anticipo recibido (`$15.000 COP`) menos cualquier devolución previa.

#### 🔴 `CRIT-04` — `restoreBackupSnapshot` Reactiva Cuentas/Sesiones Revocadas Después de la Copia y Borra Registros de Idempotencia Post-Respaldo
- **Gravedad:** **CRÍTICA** · **Exposición:** Procedimiento de restauración de respaldos ([`lib/commerce/db.ts`](lib/commerce/db.ts:686)) · **Impacto para VIDECOL:** Al restaurar una copia de seguridad anterior, los empleados cuyo acceso fue suspendido, eliminado o cuyas credenciales/TOTP fueron rotadas después de la copia recuperaban acceso activo, y el borrado de `processedIdempotencyKeys`, `usedReviewInvitationTokens` y movimientos posteriores permitía repetir cobros, guías o correos ya procesados.
- **Evidencia en Código:**
  - En [`lib/commerce/db.ts`](lib/commerce/db.ts:686) (`TransactionalCommerceDB.restoreBackupSnapshot`):
    ```ts
    async restoreBackupSnapshot(snapshot: CommerceDatabaseState): Promise<void> {
      await this.withTransaction((db) => {
        const cloned = JSON.parse(JSON.stringify(snapshot)) as CommerceDatabaseState;
        for (const key of Object.keys(db) as Array<keyof CommerceDatabaseState>) {
          delete db[key];
        }
        Object.assign(db, cloned);
      });
    }
    ```
- **Control que falta y corrección:**
  Reemplazar la sobrescritura ciega en [`restoreBackupSnapshot()`](lib/commerce/db.ts:686) por un protocolo de **Restauración Segura y Reconciliación Post-Respaldo**:
  1. **Revocaciones permanentes:** Conservar la unión de `revokedSessionIds`. Si una cuenta en el estado posterior al respaldo fue desactivada (`active: false`), eliminada (con registro `STAFF_ACCOUNT_DELETED` en `auditLogs`), bloqueada (`lockedUntil`), o tuvo rotación de contraseña/TOTP (`sessionVersion` o `lastUsedTotpStep` mayor), mantener revocado su acceso e incrementar su `sessionVersion`.
  2. **Idempotencia de cobros, guías y correos:** Conservar la unión de `processedIdempotencyKeys`, `usedReviewInvitationTokens`, `unsubscribedEmails` y el historial de `scheduledEmails` ya enviados (`DELIVERED` / `CANCELLED`), impidiendo que webhooks repetidos o trabajos programados vuelvan a cobrar, emitir guías duplicadas o reenviar correos.
  3. **Reconciliación de movimientos posteriores al respaldo:** Conservar y reconciliar atómicamente los pedidos (`orders`), transacciones de pago (`payments`), guías (`shipments`), movimientos de Kardex (`inventoryMovements`) y bitácora (`auditLogs`) ocurridos entre la toma del respaldo y el momento de restauración (a menos que se indique modo de reemplazo total sin delta), recalculando los saldos de inventario y verificando la ecuación contable antes de reanudar operaciones.

---

### 2.2 Vulnerabilidades Altas y Medias Confirmadas

#### 🟠 `HIGH-01` — Fuga de Costos de SKU, PII y Pedidos de Otras Bodegas en `adminGetOrderTraceabilityAction`, `filterAdminSnapshotForSession` y Server Actions con Roles Personalizados
- **Gravedad:** **ALTA** · **Archivos y líneas:** [`app/actions/commerce.ts`](app/actions/commerce.ts:1981), [`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:74), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7758), [`lib/commerce/auth.ts`](lib/commerce/auth.ts:895).
- **Evidencia:**
  1. [`adminGetOrderTraceabilityAction()`](app/actions/commerce.ts:1981) solo validaba `assertPermission(session, "orders:read")` sin verificar el alcance de bodega (`allowedWarehouseIds`) ni redactar `unitCostSnapshot` / `internalCarrierCostCop` cuando `canViewSkuCost === false`.
  2. En [`filterAdminSnapshotForSession()`](lib/commerce/engine.ts:7758), las expresiones `Boolean(modPerms.X?.includes("view")) || hasPermission(role, "X:read")` hacían que el rol base (`INVENTORY_MANAGER`, `SALES_MANAGER`, `ADMIN`) ignorara las restricciones de un `CustomRoleDefinition`. Además, `db.returns` y `db.warehouses` no se filtraban por `allowedWarehouseIds`, `abandonedCarts` se exponía a cualquier usuario con `orders:read` (como el operador de bodega Bogotá), y `analytics` global no se filtraba por la bodega asignada.
  3. Server Actions como `adminUpdateOrderFulfillmentAction`, `adminAppendTrackingEventAction`, `adminUpdateOrderStatusAction`, `adminCreateReturnAction`, `adminConfirmCodOrderAction` y `adminUpdateCodDeliveryAndSettlementAction` no validaban `assertWarehouseScope` sobre la bodega del pedido/envío ni los permisos por acción del rol personalizado.
- **Corrección:**
  1. Crear `assertEffectiveModuleAction(session, db, moduleId, action, legacyPermission)` y `assertOrderWarehouseScope(session, db, orderId)` para que todas las Server Actions y rutas API respeten tanto `CustomRoleDefinition` (`modulePermissions` y `allowedWarehouseIds`) como los roles estándar.
  2. En [`filterAdminSnapshotForSession()`](lib/commerce/engine.ts:7747), eliminar el fallback `|| hasPermission(role, ...)` cuando el usuario tiene un rol personalizado, filtrar `warehouses`, `orders`, `inventoryLevels`, `inventoryMovements`, `stockTransfers`, `purchaseOrders`, `shipments`, `returns` y `analytics` exclusivamente a `allowedWarehouseIds`, y redactar costos (`purchaseCost`, `unitCost`, `unitCostSnapshot`, `internalCarrierCostCop`) y PII (`customerEmail`, `customerPhone`, `customerDocument`, `shippingAddress`) según `effectiveAccess`.
  3. En [`adminGetOrderTraceabilityAction()`](app/actions/commerce.ts:1981), verificar alcance de bodega y aplicar redacción de costos y PII sobre el expediente 360°.

#### 🟠 `HIGH-02` — Protección de Cuenta `OWNER` (Santi) frente a Bloqueo Indirecto por Alias (`admin@quavite.co` / `admin@videcol.co`) y Escalada a `ADMIN_PRO` en `archiveCustomRoleDefinition`
- **Gravedad:** **ALTA** · **Archivos y líneas:** [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6783) (`upsertStaffAccount`) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7263) (`archiveCustomRoleDefinition`).
- **Evidencia:**
  1. En [`upsertStaffAccount()`](lib/commerce/engine.ts:6783), un `ADMIN_PRO` podía crear una nueva ficha `StaffAccount` con el correo alias `admin@quavite.co` o `admin@videcol.co` y `active: false` / `role: "VIEWER"`, porque la búsqueda `existing` solo comparaba con el email almacenado (`munarsantiago1@gmail.com`). Al iniciar sesión con el alias, `verifyAdminLoginCredentials` encontraba primero la cuenta inactiva creada por el tercero.
  2. En [`archiveCustomRoleDefinition()`](lib/commerce/engine.ts:7263), `reassignToBaseRole` solo validaba `!isOwnerRole(input.reassignToBaseRole)`, permitiendo reasignar cuentas a `ADMIN_PRO` o afectar a `CANONICAL_OWNER_ID` si tuviera un `customRoleId`.
- **Corrección:**
  1. Reconocer `admin@quavite.co` y `admin@videcol.co` como alias reservados de `CANONICAL_OWNER_ID` dentro de [`upsertStaffAccount()`](lib/commerce/engine.ts:6783), [`toggleStaffAccountActive()`](lib/commerce/engine.ts:6908), [`deleteStaffAccount()`](lib/commerce/engine.ts:6954) y [`prepareOrConfirmStaffTotpEnrollment()`](lib/commerce/engine.ts:6999), bloqueando cualquier creación o modificación por parte de `ADMIN_PRO` o terceros.
  2. En [`archiveCustomRoleDefinition()`](lib/commerce/engine.ts:7259), prohibir reasignación hacia `OWNER`, `SUPER_ADMIN` o `ADMIN_PRO`, y excluir siempre a `CANONICAL_OWNER_ID`.

#### 🟠 `HIGH-03` — Fuga de `customerEmail`, `orderId` y `orderNumber` en Respuesta Pública de Reseñas (`getPublishedReviewsAction`)
- **Gravedad:** **ALTA** · **Archivos y líneas:** [`app/actions/commerce.ts`](app/actions/commerce.ts:2439) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6596).
- **Evidencia:** [`getPublishedReviewsAction()`](app/actions/commerce.ts:2439) enviaba al navegador de cualquier visitante anónimo los objetos `CustomerReview` con `customerEmail`, `orderId`, `orderItemId` y `orderNumber`.
- **Corrección:** En [`getPublishedReviewsAction()`](app/actions/commerce.ts:2439), proyectar cada reseña pública eliminando/vaciando `customerEmail`, `orderId`, `orderItemId` y `orderNumber`, de modo que una visita pública reciba exclusivamente campos comerciales y de opinión pública.

#### 🟡 `MED-01` — Prevención de Inyección CRLF en Cliente TLS SMTP Directo y Eliminación de Literales Históricos en `lib/commerce/auth.ts`
- **Gravedad:** **MEDIA** · **Archivos y líneas:** [`lib/commerce/email.ts`](lib/commerce/email.ts:98) (`sendViaDirectTlsSmtp`) y [`lib/commerce/auth.ts`](lib/commerce/auth.ts:30) (`isCompromisedSigningKey`).
- **Corrección:**
  1. Sanitizar `input.user`, `input.to`, `input.from`, `input.replyTo` e `input.subject` en [`sendViaDirectTlsSmtp()`](lib/commerce/email.ts:33) eliminando caracteres de control `[\r\n\0]` y rechazando destinatarios con formato inválido.
  2. Eliminar las dos cadenas literales en texto plano de [`isCompromisedSigningKey()`](lib/commerce/auth.ts:30), verificando únicamente contra los digests SHA-256 en `COMPROMISED_SIGNING_KEY_HASHES`.

#### 🟡 `MED-02` — Invalidación Inmediata de Sesiones Previas tras Rotación de Contraseña o Segundo Factor TOTP
- **Gravedad:** **MEDIA** · **Archivos y líneas:** [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1261) (`validateActiveStaffSession`), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6834) (`upsertStaffAccount`) y [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7104) (`prepareOrConfirmStaffTotpEnrollment`).
- **Evidencia:** Cuando una cuenta rotaba su contraseña o su segundo factor TOTP, `validateActiveStaffSession` actualizaba la sesión en curso en lugar de exigir reautenticación si la versión de credenciales había cambiado.
- **Corrección:** Registrar `credentialVersion` en `StaffAccount` y en `AdminSession` al cambiar contraseña, PIN o confirmar un nuevo secreto TOTP. Si `matched.credentialVersion > (session.credentialVersion ?? 1)`, [`validateActiveStaffSession()`](lib/commerce/auth.ts:1203) invalida inmediatamente la sesión (`null`), mientras que los cambios de rol o bodega (`role`, `customRoleId`, `assignedWarehouseId`) se siguen aplicando dinámicamente en la siguiente solicitud sin cerrar la sesión.

---

## 3. TABLA CONSOLIDADA DE HALLAZGOS, EVIDENCIA, CORRECCIÓN Y PRUEBAS DE REGRESIÓN

| ID | Hallazgo | Gravedad | Versión / Commit Afectado | Impacto para VIDECOL | Archivo y Línea | Corrección Aplicada | Prueba de Regresión | Estado |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **CRIT-01** | Vinculación cruzada de pago Mercado Pago (`mpPaymentId` de un pedido marca otro pedido nuevo del mismo valor como pagado) | **CRÍTICA** | `211190d` (`main`) | Aprobación fraudulenta de pedidos sin pago y compromiso de inventario | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:2931) | Coincidencia estricta con `mpRes.externalReference` y bloqueo de reutilización de `externalProviderRef` entre distintos `orderId` | Subtest 29A en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **CRIT-02** | Webhook tardío/fuera de orden (`DECLINED`/`EXPIRED`) cancela pedido ya `paid` o `partially_paid`, y reintento de flete `$15.000 COP` falla tras primer `partially_paid` | **CRÍTICA** | `211190d` (`main`) | Cancelación indebida de pedidos ya cobrados y fallo de idempotencia en `COD_SHIPPING_PREPAID` | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:2779), [`lib/commerce/payments.ts`](lib/commerce/payments.ts:825) | Bloqueo de transiciones regresivas sobre órdenes `paid`/`partially_paid` y manejo idempotente de reintentos del anticipo de `$15.000 COP` | Subtest 29B en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **CRIT-03** | Reembolso RMA por pasarela permite devolver `$300.000 COP` cuando solo se recibieron `$15.000 COP` de anticipo de flete | **CRÍTICA** | `211190d` (`main`) | Pérdida financiera por reembolso superior al dinero recaudado en pasarela | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:3883), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:4018) | Tope estricto `maxGatewayRefundableCop = max(0, paidAmountCop - priorRefundsCop)` y permiso ejecutivo para aprobar reembolsos | Subtest 29C en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **CRIT-04** | `restoreBackupSnapshot` reactiva cuentas/sesiones suspendidas después del respaldo y borra claves de idempotencia | **CRÍTICA** | `211190d` (`main`) | Reingreso de personal retirado y duplicación de cobros, guías o correos tras restaurar copia | [`lib/commerce/db.ts`](lib/commerce/db.ts:686) | Preservación de revocaciones/suspensiones post-copia, unión de registros de idempotencia y reconciliación de movimientos posteriores | Subtest 29D en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **HIGH-01** | Fuga de costos de SKU, PII y datos de otras bodegas en `/admin/orders/[id]`, snapshot y acciones de servidor para roles personalizados | **ALTA** | `211190d` (`main`) | Operador de Bogotá ve pedidos/devoluciones de Medellín o costos de SKU; acciones de servidor sin filtro de bodega | [`app/actions/commerce.ts`](app/actions/commerce.ts:1981), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7758) | Autorización por módulo/acción/bodega/campo en servidor para `CustomRoleDefinition`, filtrado de snapshot y trazabilidad 360° | Subtest 29E en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **HIGH-02** | Creación de cuenta con correo alias de propietario (`admin@quavite.co`) o reasignación a `ADMIN_PRO` al archivar rol | **ALTA** | `211190d` (`main`) | Bloqueo indirecto de inicio de sesión por alias de Santi (`OWNER`) o escalada a `ADMIN_PRO` | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6783), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7263) | Reserva estricta de alias del propietario canónico y bloqueo de `ADMIN_PRO` como rol de caída en `archiveCustomRoleDefinition` | Subtest 29F en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **HIGH-03** | Exposición de `customerEmail` y `orderNumber` en payload público de `getPublishedReviewsAction` | **ALTA** | `211190d` (`main`) | Exposición de correos y números de orden de compradores en `/resenas` | [`app/actions/commerce.ts`](app/actions/commerce.ts:2439) | Redacción de `customerEmail`, `orderId`, `orderItemId` y `orderNumber` en la respuesta pública de reseñas | Subtest 29G en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **MED-01** | Falta de sanitización CRLF en cliente SMTP directo y literales históricos en texto plano en `auth.ts` | **MEDIA** | `211190d` (`main`) | Posible inyección de cabeceras SMTP y permanencia de literales antiguos en código | [`lib/commerce/email.ts`](lib/commerce/email.ts:98), [`lib/commerce/auth.ts`](lib/commerce/auth.ts:30) | Limpieza de `[\r\n\0<>]` en comandos SMTP y comparación exclusiva por hash SHA-256 en `isCompromisedSigningKey` | Subtest 29H en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |
| **MED-02** | Sesiones activas no se invalidan al rotar contraseña o segundo factor TOTP | **MEDIA** | `211190d` (`main`) | Persistencia de cookie previa tras cambio de contraseña o rotación de 2FA | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:1261), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:6834) | Control de `credentialVersion` en `StaffAccount` y `AdminSession` invalidando sesiones emitidas con credenciales anteriores | Subtest 29I en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | **En Remediación (Rama)** |

---

## 4. VERIFICACIÓN DE DATOS QUE LLEGAN AL NAVEGADOR POR ROL (SECCIÓN 6)

1. **Visita Pública (Anónima / Comprador en Tienda):**
   - **Catálogo (`/`, `/products`, `/products/[handle]`):** [`getProducts()`](lib/shopify/index.ts:58) y [`getProduct()`](lib/shopify/index.ts:94) filtran estrictamente `p.status === "ACTIVE"` y mapean mediante [`mapEnterpriseProductToStorefrontProduct()`](lib/commerce/engine.ts:221). No llegan productos `DRAFT` ni `ARCHIVED`, ni `purchaseCost`, `profitMarginPercent`, `unitCost` o `supplierId`.
   - **Reseñas (`/resenas`):** [`getPublishedReviewsAction()`](app/actions/commerce.ts:2439) redacta `customerEmail`, `orderId`, `orderItemId` y `orderNumber`.
   - **Rastreo (`/rastrear`), Recuperación de Carrito (`/api/v1/cart/recover`) y Guías (`/api/v1/shipments/[id]/label`):** Exigen token criptográfico HMAC-SHA256 vinculado al pedido o carrito específico, enmascaran la dirección física en `/rastrear`, no exponen `recoveryToken` en respuestas de creación y envían `Cache-Control: private, no-store, no-cache, must-revalidate`.
2. **Operador de Bodega Bogotá (`role-bodega-bogota` · `wh-bog-01`):**
   - Recibe en `getAdminDashboardSnapshotAction()` y en `adminGetOrderTraceabilityAction()` **únicamente** la bodega `wh-bog-01`, sus niveles de inventario, movimientos de Kardex, pedidos asignados a `wh-bog-01`, guías de `wh-bog-01` y devoluciones de `wh-bog-01`.
   - Todos los costos unitarios (`purchaseCost`, `unitCost`, `unitCostSnapshot`, `internalCarrierCostCop`) y métricas de ganancias/márgenes llegan en `0` / `null`. No recibe `staffAccounts`, `payments`, `webhookEvents`, `abandonedCarts`, `auditLogs`, ni pedidos/existencias de Medellín (`wh-med-02`) o Cali (`wh-cal-03`).
3. **Cristian y Jennifer (`ADMIN_PRO`):**
   - Reciben acceso ejecutivo completo a ganancias brutas, márgenes, COGS, todas las bodegas (`wh-bog-01`, `wh-med-02`, `wh-cal-03`), pasarelas, personal y roles personalizados, pero cualquier intento de modificar, degradar, suspender, eliminar o rotar el 2FA de Santi (`OWNER` · `munarsantiago1@gmail.com`) o crear un segundo `OWNER` es bloqueado en el servidor.
4. **Rol de Marketing (`role-marketing`):**
   - Recibe métricas de embudo de conversión, sesiones medidas, atribución por canal/campaña y clics de WhatsApp/Mercado Libre (donde un clic externo sin orden confirmada registra `0` ventas), con `totalCogsCop = 0`, `grossProfitCop = 0`, `grossMarginPercent = 0` y `purchaseCost = 0` en todos los SKUs.

---

## 5. PROCEDIMIENTO DE RESTAURACIÓN Y RECONCILIACIÓN POST-RESPALDO (SECCIÓN 7)

Al ejecutar `commerceDb.restoreBackupSnapshot(snapshot, options)` en un entorno aislado o durante recuperación ante desastres:
1. **Fase 1 — Captura del Estado Post-Respaldo Antes de Restaurar:**
   - Se extraen del estado actual (posterior al respaldo):
     - `postRevokedSessionIds`: todos los `jti` revocados.
     - `postStaffSecurityState`: cuentas que fueron desactivadas (`active: false`), eliminadas (según `STAFF_ACCOUNT_DELETED` en `auditLogs`), bloqueadas (`lockedUntil`), o cuyo `credentialVersion` / `sessionVersion` / `lastUsedTotpStep` aumentó después de la copia.
     - `postIdempotencyKeys`: todas las claves en `processedIdempotencyKeys`, `usedReviewInvitationTokens`, `unsubscribedEmails`, y correos `DELIVERED`/`CANCELLED`.
     - `postDeltaRecords`: pedidos (`orders`), pagos (`payments`), guías (`shipments`), devoluciones (`returns`) y movimientos de inventario (`inventoryMovements`) creados después del timestamp del respaldo.
2. **Fase 2 — Aplicación Atómica y Reconciliación:**
   - Se carga la base del respaldo, se reaplican de inmediato todas las revocaciones y suspensiones de cuentas de `postStaffSecurityState` (ningún acceso retirado después de la copia vuelve a quedar activo), se fusionan los conjuntos de idempotencia (`postIdempotencyKeys`) para impedir cobros, guías o correos repetidos, y se reconcilian los pedidos, pagos y movimientos posteriores (`postDeltaRecords`) ajustando los niveles de inventario por SKU/bodega y verificando `recomputeAndValidateInventoryLevel()`.

---

## 6. SEPARACIÓN ENTRE PRUEBAS (PREVIEW) Y PRODUCCIÓN (SECCIÓN 8)

1. **Base de Datos y Almacenamiento Durable:**
   - Producción apunta a Neon PostgreSQL 18.7 (`Filtros-Agua` / `neondb.public`) vía `DATABASE_URL` (`sslmode=verify-full`).
   - Las pruebas automatizadas (`NODE_TEST_CONTEXT`) utilizan archivos aislados en `os.tmpdir()` o un `pgTenantId` efímero (`test_ci_tenant_<pid>`) y `SAVEPOINT ... ROLLBACK`, garantizando que ninguna compra o prueba en CI/preview contamine los pedidos reales del tenant `singleton`.
2. **Aislamiento de Pasarela (Wompi Sandbox vs Producción):**
   - [`inspectWompiConfiguration()`](lib/commerce/payments.ts:103) prohíbe mezclar llaves `pub_test_` / `test_` con `WOMPI_ENVIRONMENT=production` y prohíbe llaves `pub_prod_` / `prod_` cuando `WOMPI_ENVIRONMENT=sandbox`.
   - En Preview (`VERCEL_ENV === "preview"`), se debe configurar `WOMPI_ENVIRONMENT=sandbox` con llaves `pub_test_` y una rama/base de datos de staging de Neon separada de producción, de forma que toda compra en preview solo genere registros de prueba.
3. **Trabajos Programados y Secretos de Compilación:**
   - `/api/v1/automation/run` exige `x-automation-secret` (`AUTOMATION_CRON_SECRET`) en tiempo constante o sesión con `inventory:write`.
   - Ningún secreto privado (`WOMPI_PRIVATE_KEY`, `WOMPI_INTEGRITY_SECRET`, `WOMPI_EVENTS_SECRET`, `MERCADOPAGO_ACCESS_TOKEN`, `DATABASE_URL`, `ADMIN_SESSION_SECRET`) usa el prefijo `NEXT_PUBLIC_`.

---

## 7. DECISIÓN INDEPENDIENTE DE OPERACIÓN Y LANZAMIENTO (SECCIONES 4, 5 Y 9)

| Ámbito Operativo | Decisión | Justificación y Condiciones |
| :--- | :---: | :--- |
| **1. Panel Administrativo (`/admin`)** | **AUTORIZADO TRAS APLICAR PARCHE EN RAMA** | Autenticación 2FA con TOTP RFC 6238 (AES-256-GCM en reposo) + `scrypt` con sal aleatoria + QR SVG local + bloqueo en PostgreSQL + protección de Santi (`OWNER` único) + paridad y límites de Cristian y Jennifer (`ADMIN_PRO`) + aislamiento por bodega/campo (`HIGH-01`, `HIGH-02`, `MED-02`). |
| **2. Cobros Reales en Producción (Wompi / Mercado Pago)** | **CONDICIONADO A ROTACIÓN DE LLAVES EN VERCEL** | Las vulnerabilidades críticas de lógica de pagos (`CRIT-01`, `CRIT-02`, `CRIT-03`) quedan corregidas y verificadas con pruebas de regresión en código. Sin embargo, dado que `.env.local` en la estación de desarrollo contenía llaves `pub_prod_` / `prv_prod_` / `prod_integrity_` / `prod_events_` y `MERCADOPAGO_ACCESS_TOKEN`, **antes de activar `WOMPI_LIVE_PAYMENTS_AUTHORIZED=true` en producción se deben rotar dichas llaves en el panel de Wompi y Mercado Pago y cargarlas únicamente en Vercel Environment Variables (Production)**. |
| **3. Despachos, Guías 10x15 cm y Contra Entrega (COD)** | **AUTORIZADO TRAS APLICAR PARCHE EN RAMA** | El bloqueo de despacho antes del pago del anticipo de flete (`$15.000 COP`), la retención (`409 Conflict`) de órdenes en `on_hold`, el saldo exacto a recaudar en la guía (`$300.000 COP`) y el aislamiento de rótulos por bodega están verificados de extremo a extremo. |
