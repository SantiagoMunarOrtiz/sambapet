# Plan de Verificación, Auditoría 100% Pestaña por Pestaña y Pruebas E2E del Panel `/admin`

## 1. Objetivo
Garantizar y verificar al 100% que las **16 pestañas del Centro de Operaciones (`/admin`)**, el módulo **🛡️ Auditoría 100%** y todas las **Server Actions** conectadas a **Neon PostgreSQL** funcionen sin errores (`Minified React error #441`, lecturas sin hidratar o conflictos de streaming RSC) para las 3 cuentas ejecutivas (**Santi** `OWNER`, **Cristian** `ADMIN_PRO` y **Jennifer** `ADMIN_PRO`).

---

## 2. Arquitectura y Flujo de Datos Auditado

```mermaid
flowchart TD
    A[Cliente Admin /admin - 16 Pestanas] --> B[Server Actions en app/actions/commerce.ts]
    B --> C[commerceDb.ensureHydrated desde Neon PostgreSQL]
    C --> D[validateActiveStaffSession + assertPermission / assertExecutiveAdminPermission]
    D --> E[commerceDb.withTransaction en lib/commerce/db.ts]
    E --> F[Persistencia Atomica JSONB commerce_state_store en < 500ms]
    E --> G[Registro Inmutable en db.auditLogs + db.inventoryMovements]
    F --> H[safeRevalidateStorefrontPaths sin colision RSC en /admin]
    H --> I[refreshSnapshot en EnterpriseAdminClient y pestana Auditoria 100%]
```

---

## 3. Auditoría Pestaña por Pestaña (16 Pestañas de `/admin`)

| # | Pestaña (`AdminSection`) | Grupo en Sidebar | Acciones de Servidor Conectadas | Hallazgo Detectado y Corrección a Ejecutar |
|---|---|---|---|---|
| **01** | `dashboard` (**Inicio**) | Inicio | [`getAdminDashboardSnapshotAction()`](app/actions/commerce.ts:901), [`adminRunAutomationRulesAction()`](app/actions/commerce.ts:2159) | Encapsular `revalidatePath` en helper seguro `safeRevalidatePaths()` sin `revalidatePath("/admin")` para evitar conflictos RSC. |
| **02** | `products` (**Productos**) | Productos | [`adminCreateProductAction()`](app/actions/commerce.ts:1502), [`adminUpdateProductAction()`](app/actions/commerce.ts:1901), [`adminDeleteProductAction()`](app/actions/commerce.ts:1992) | Verificado sub-segundo (`~500 ms`), soporte multi-tamaño con precios independientes, SKUs únicos automáticos y labels 100% alineados. |
| **03** | `inventory` (**Inventario**) | Inventario | [`adminAdjustInventoryAction()`](app/actions/commerce.ts:1464), [`adminUpdateLowStockThresholdAction()`](app/actions/commerce.ts:1969) | Asegurar `await commerceDb.ensureHydrated()` y `safeRevalidatePaths(["/", "/products"])` sin bloquear el streaming de `/admin`. |
| **04** | `orders` (**Pedidos**) | Pedidos | [`adminUpdateOrderStatusAction()`](app/actions/commerce.ts:1671), [`adminUpdateOrderFulfillmentAction()`](app/actions/commerce.ts:2187), [`adminConfirmCodOrderAction()`](app/actions/commerce.ts:2645), [`adminUpdateCodDeliveryAndSettlementAction()`](app/actions/commerce.ts:2666), [`adminDeleteOrderAction()`](app/actions/commerce.ts:2123), [`adminGetOrderTraceabilityAction()`](app/actions/commerce.ts:1986) | Agregar `await commerceDb.ensureHydrated()` antes de `commerceDb.read()` en [`adminUpdateOrderStatusAction()`](app/actions/commerce.ts:1679) y [`adminGetOrderTraceabilityAction()`](app/actions/commerce.ts:1988). |
| **05** | `shipping` (**Envíos y Guías**) | Pedidos | [`adminCreateShipmentAction()`](app/actions/commerce.ts:1720), [`adminAppendTrackingEventAction()`](app/actions/commerce.ts:1756) | Agregar `await commerceDb.ensureHydrated()` antes de resolver `targetWarehouseId` en [`adminCreateShipmentAction()`](app/actions/commerce.ts:1731). |
| **06** | `returns` (**Devoluciones RMA**) | Pedidos | [`adminCreateReturnAction()`](app/actions/commerce.ts:1787), [`adminInspectReturnAction()`](app/actions/commerce.ts:1802) | Agregar `await commerceDb.ensureHydrated()` antes de resolver `targetWarehouseId` en [`adminInspectReturnAction()`](app/actions/commerce.ts:1812). |
| **07** | `customers` (**Clientes y B2B**) | Clientes | [`adminUpsertCustomerAction()`](app/actions/commerce.ts:2064), [`adminUpdateCustomerTierAction()`](app/actions/commerce.ts:2086), [`adminDeleteCustomerAction()`](app/actions/commerce.ts:2101), [`adminRestoreCustomerAction()`](app/actions/commerce.ts:2112), [`adminUpdateCustomerPrivacySicAction()`](app/actions/commerce.ts:2856) | Reemplazar `revalidatePath("/admin")` directo por `safeRevalidatePaths()` para actualización limpia vía `refreshSnapshot()`. |
| **08** | `reviews` (**Reseñas Verificadas**) | Clientes | [`adminModerateReviewAction()`](app/actions/commerce.ts:2560), [`adminDispatchReviewInvitationsAction()`](app/actions/commerce.ts:2583), [`adminImportReviewsAction()`](app/actions/commerce.ts:2598), [`adminRestoreHistoricalReviewsAction()`](app/actions/commerce.ts:2629) | Revalidar `/`, `/resenas` y `/products` con `safeRevalidatePaths()` sin colisión en `/admin`. |
| **09** | `abandoned_carts` (**Carritos Abandonados**) | Clientes | [`adminProcessAbandonedCartsAction()`](app/actions/commerce.ts:2272), [`adminUpdateAbandonedCartConfigAction()`](app/actions/commerce.ts:2282) | Garantizar hidratación previa y respuesta limpia sin `revalidatePath("/admin")`. |
| **10** | `analytics` (**Reportes**) | Reportes | [`computeEnterpriseAnalytics()`](lib/commerce/engine.ts:4537), [`computeBusinessLineAnalytics()`](lib/commerce/engine.ts:4071) | Verificar consistencia matemática de ingresos, costos, márgenes y exportación CSV por línea de negocio. |
| **11** | `settings` (**Equipo y Roles**) | Configuración | [`adminUpsertStaffAccountAction()`](app/actions/commerce.ts:2704), [`adminToggleStaffAccountActiveAction()`](app/actions/commerce.ts:2734), [`adminDeleteStaffAccountAction()`](app/actions/commerce.ts:2756), [`adminPrepareOrConfirmTotpEnrollmentAction()`](app/actions/commerce.ts:2774), [`adminUpsertCustomRoleAction()`](app/actions/commerce.ts:2810), [`adminArchiveCustomRoleAction()`](app/actions/commerce.ts:2835) | Asegurar que Santi (`OWNER`), Cristian (`ADMIN_PRO`) y Jennifer (`ADMIN_PRO`) puedan gestionar equipo y roles con auditoría completa. |
| **12** | `payments` (**Pagos Wompi y COD**) | Configuración | [`adminSetWompiLiveAuthorizationAction()`](app/actions/commerce.ts:2297), [`adminVerifyWompiMerchantAccountAction()`](app/actions/commerce.ts:2321), [`adminSyncTransactionWithWompiApiAction()`](app/actions/commerce.ts:2329), [`adminMarkPaymentSettledInBankAction()`](app/actions/commerce.ts:2351), [`adminReconcilePaymentAction()`](app/actions/commerce.ts:2208), [`adminUpdateCodSettingsAction()`](app/actions/commerce.ts:2690) | Agregar `await commerceDb.ensureHydrated()` antes de `commerceDb.read` en [`adminReconcilePaymentAction()`](app/actions/commerce.ts:2214) y usar `safeRevalidatePaths()`. |
| **13** | `warehouses` (**Bodegas y Traslados**) | Configuración | [`adminCreateWarehouseAction()`](app/actions/commerce.ts:2004), [`adminDeleteWarehouseAction()`](app/actions/commerce.ts:2022), [`adminCreateTransferAction()`](app/actions/commerce.ts:1569), [`adminReceiveTransferAction()`](app/actions/commerce.ts:1591) | Agregar `await commerceDb.ensureHydrated()` en [`adminReceiveTransferAction()`](app/actions/commerce.ts:1597) y usar `safeRevalidatePaths()`. |
| **14** | `purchasing` (**Proveedores y OC**) | Configuración | [`adminCreateSupplierAction()`](app/actions/commerce.ts:2033), [`adminDeleteSupplierAction()`](app/actions/commerce.ts:2053), [`adminCreatePurchaseOrderAction()`](app/actions/commerce.ts:1619), [`adminReceivePurchaseOrderAction()`](app/actions/commerce.ts:1643) | Agregar `await commerceDb.ensureHydrated()` en [`adminReceivePurchaseOrderAction()`](app/actions/commerce.ts:1649) y usar `safeRevalidatePaths()`. |
| **15** | `discounts` (**Descuentos**) | Configuración | [`adminCreateDiscountAction()`](app/actions/commerce.ts:1835), [`adminDeleteDiscountAction()`](app/actions/commerce.ts:2134) | Usar `safeRevalidatePaths()` y verificar creación/eliminación auditada en PostgreSQL. |
| **16** | `audit` (**🛡️ Auditoría 100%**) | Auditoría 100% | Unificación de `data.auditLogs` + `data.inventoryMovements` en [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:7732) | Completar etiquetas legibles en [`humanizeActionCode()`](components/admin/EnterpriseAdminClient.tsx:7850) (`PRODUCT_ARCHIVED_HISTORICAL_SALES`, `CUSTOM_ROLE_UPSERTED`, `CUSTOM_ROLE_ARCHIVED`, `STAFF_TOTP_ENROLLED`, `CUSTOMER_PRIVACY_SIC_UPDATED`), reemplazar fallback `"admin@quavite.co"` por `"sistema@videcol.co"` y limpiar registros demo antiguos en `auditLogs`. |

---

## 4. Pasos de Ejecución
1. **Endurecer todas las Server Actions de `/admin` en [`app/actions/commerce.ts`](app/actions/commerce.ts:1464)**:
   - Garantizar que [`getAdminSessionAction()`](app/actions/commerce.ts:184) hidrate siempre el estado (`await commerceDb.ensureHydrated()`) y que ninguna acción lea `commerceDb.read()` sin hidratación previa.
   - Reemplazar llamadas directas a `revalidatePath("/admin")` en mutaciones invocadas desde [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:339) por un helper seguro `safeRevalidatePaths(...)` que revalide las rutas públicas (`/`, `/products`, `/rastrear`, `/resenas`, `/checkout`) dentro de `try / catch`, evitando errores `Minified React error #441` en producción.
2. **Perfeccionar la Pestaña `🛡️ Auditoría 100%` en [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:7732)**:
   - Agregar todas las etiquetas de acciones faltantes en [`humanizeActionCode()`](components/admin/EnterpriseAdminClient.tsx:7850) y clasificación de módulos en [`classifyModule()`](components/admin/EnterpriseAdminClient.tsx:7791).
   - Eliminar el fallback `"admin@quavite.co"` en movimientos Kardex y depurar cualquier log demo residual en Neon PostgreSQL.
3. **Ejecutar Suite de Tests E2E Pestaña por Pestaña (16/16 Pestañas + 3 Cuentas Admin + Auditoría 100%)**:
   - Probar programáticamente contra Neon PostgreSQL todas las operaciones de las 16 pestañas (Dashboard, Productos multi-tamaño, Inventario/Kardex, Pedidos/COD, Envíos, Devoluciones RMA, Clientes/B2B, Reseñas, Carritos Abandonados, Reportes/Analítica, Equipo/Roles, Pagos Wompi/COD, Bodegas/Traslados, Proveedores/Órdenes de Compra, Descuentos y Auditoría 100%) con las 3 cuentas (`munarsantiago1@gmail.com`, `cristian@gmail.com`, `jennifer@gmail.com`), dejando la base de datos de producción limpia tras el test.
4. **Compilar (`npm run build`) y Desplegar en Vercel Producción (`vercel --prod --yes`)**.
