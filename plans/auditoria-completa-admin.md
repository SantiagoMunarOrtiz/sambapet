# Auditoría Completa 100% del Panel de Administración VIDECOL (`/admin`)

## 1. Resumen Ejecutivo de la Arquitectura Administrativa

El **Panel de Administración VIDECOL** ([`app/admin/page.tsx`](app/admin/page.tsx:15), [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:271), [`components/admin/AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx:56), [`components/admin/AdminInventorySection.tsx`](components/admin/AdminInventorySection.tsx:80)) está conectado en tiempo real con la base de datos transaccional ([`lib/commerce/db.ts`](lib/commerce/db.ts:25)), el motor comercial ([`lib/commerce/engine.ts`](lib/commerce/engine.ts:391)) y la tienda pública ([`lib/shopify/index.ts`](lib/shopify/index.ts:46), [`app/products/page.tsx`](app/products/page.tsx:23), [`app/checkout/page.tsx`](app/checkout/page.tsx:1), [`app/rastrear/page.tsx`](app/rastrear/page.tsx:1), [`app/resenas/page.tsx`](app/resenas/page.tsx:1)).

```mermaid
flowchart TB
  Auth[Puerta de Seguridad Zero-Trust - AdminLoginGate] --> Nav[Menu Principal de 7 Secciones Filtrado por Rol]
  Nav --> T1[1. Inicio]
  Nav --> T2[2. Productos]
  Nav --> T3[3. Inventario]
  Nav --> T4[4. Pedidos]
  Nav --> T5[5. Clientes]
  Nav --> T6[6. Reportes]
  Nav --> T7[7. Configuracion]

  T4 --> T4A[4.1 Pedidos y Contra Entrega]
  T4 --> T4B[4.2 Envios y Guias 10x15]
  T4 --> T4C[4.3 Devoluciones e Inspeccion]

  T5 --> T5A[5.1 Directorio CRM]
  T5 --> T5B[5.2 Resenas Verificadas]
  T5 --> T5C[5.3 Carritos por Recuperar]

  T7 --> T7A[7.1 Equipo Permisos y Quitar Accesos]
  T7 --> T7B[7.2 Pagos Wompi y Mercado Pago]
  T7 --> T7C[7.3 Bodegas y Traslados]
  T7 --> T7D[7.4 Proveedores y Ordenes de Compra]
  T7 --> T7E[7.5 Codigos de Descuento]
```

---

## 2. Auditoría Pestaña por Pestaña (7 Secciones Principales y 15 Sub-módulos)

### Pestaña 1: **Inicio** (`dashboard` · [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1357))
- **Qué tiene:**
  - **3 botones de acción rápida:** **+ Crear producto**, **+ Registrar entrada** y **Ver pedidos**.
  - **Filtro de período de ventas:** *Todo el historial*, *Hoy*, *Últimos 7 días* y *Últimos 30 días*.
  - **4 tarjetas accionables con enlaces filtrados:**
    1. **Ventas confirmadas** (monto neto en COP, pedidos pagados y unidades vendidas en el período → enlaza a **Reportes**).
    2. **Pedidos por atender** (pedidos pendientes de pago, validación Contra Entrega o despacho → enlaza a **Pedidos** filtrando *Requieren atención*).
    3. **Productos con stock bajo** (SKUs con unidades disponibles `<= Stock mínimo` → enlaza a **Inventario** filtrando *Stock bajo*).
    4. **Productos no disponibles** (agotados o en borrador/archivados → enlaza a **Inventario** filtrando *Agotado*).
  - **Panel “¿Qué requiere tu atención ahora mismo?”:** Lista en español claro cada pedido o producto que necesita acción inmediata.
  - **Tabla “¿Qué productos tengo y cuántas unidades puedo vender?”:** Muestra foto, referencia, categoría, **Existencias**, **Reservadas**, **Disponibles para vender**, **Estado** y botón rápido **+ Entrada**.
  - **Lista “Movimientos recientes de inventario”:** Muestra los últimos cambios con fecha, producto, cantidad (`+` / `-`), cambio `Antes → Ahora`, motivo y responsable.

### Pestaña 2: **Productos** (`products` · [`components/admin/AdminProductsSection.tsx`](components/admin/AdminProductsSection.tsx:56))
- **Qué tiene:**
  - **Buscador y filtros:** Por nombre/SKU/referencia, línea de negocio (*Filtros de agua* y *Desechables ecológicos*), categoría y estado de publicación (**Publicado**, **Borrador**, **Archivado**).
  - **Catálogo visual:** Tarjetas con imagen cuadrada sin recortes (`object-fit: contain`), referencia (`FIL-001`, `ECO-004`, etc.), estado de publicación, unidades disponibles para vender, título, **descripción completa**, variantes/packs con precios y márgenes, y botones:
    - **✎ Editar producto**
    - **+ Registrar entrada**
    - **Pasar a Borrador / ✓ Publicar en tienda / Archivar**
    - **Ver en tienda ↗**
    - **Eliminar**
  - **Formulario de creación y edición en 6 pasos con vista previa en vivo y protección contra cambios sin guardar:**
    1. **1. Información básica:** Nombre, descripción comercial, especificaciones técnicas/materiales, guía de instalación/uso y capacidad/rendimiento.
    2. **2. Organización y categoría:** Línea de negocio, prefijo (`FIL`, `CAR`, `KIT`, `ECO`), categoría libre con sugerencias y sello opcional de certificación compostable (`ASTM D6400 / EN 13432`).
    3. **3. Imágenes del producto:** Subida de archivo desde computador o URL, reordenamiento (`↑` `↓`), eliminación, selector de color de fondo y zoom con **Vista previa cuadrada 1:1 en tiempo real**.
    4. **4. Precio en COP:** Precio de venta, precio anterior tachado, costo unitario y cálculo automático de **Ganancia bruta por unidad** y **Margen (%)**.
    5. **5. Inventario y presentaciones:** Al crear, define **Inventario inicial de apertura**, **Bodega inicial**, **Stock mínimo**, presentación base y opción de **Pack / Caja mayorista** con conversión automática de unidades. Al editar, conserva variantes y enlaza directo a **+ Registrar entrada de stock**.
    6. **6. Estado de publicación:** **Publicado** (`ACTIVE`), **Borrador** (`DRAFT`) o **Archivado** (`ARCHIVED`).
- **Conexión con la tienda:** Conectado a [`adminCreateProductAction()`](app/actions/commerce.ts:893), [`adminUpdateProductAction()`](app/actions/commerce.ts:1215) y [`adminDeleteProductAction()`](app/actions/commerce.ts:1264), ejecutando `revalidatePath("/")` y `revalidatePath("/products")`.

### Pestaña 3: **Inventario** (`inventory` · [`components/admin/AdminInventorySection.tsx`](components/admin/AdminInventorySection.tsx:80))
- **Qué tiene:**
  - **Tarjetas de resumen:** Total **Disponibles para vender**, **Existencias físicas totales**, **Reservadas en pedidos**, **Con stock bajo** y **Productos agotados**.
  - **Guía explicativa en español sencillo:** Explica la fórmula contable `Existencias = Disponibles para vender + Reservadas + No disponibles` y cuándo se reserva, consume, libera o restaura el stock.
  - **Búsqueda, filtros, ordenamiento y paginación:** Búsqueda por nombre/SKU/referencia, filtro por categoría, estado (*Disponible*, *Stock bajo*, *Agotado*), bodega y línea de negocio, ordenamiento (*Menor disponibilidad primero*, *Mayor disponibilidad*, *Nombre A-Z*, *SKU A-Z*), paginación y exportación CSV.
  - **Tabla en escritorio y tarjetas adaptadas en móvil:**
    - Columnas: **Producto** (imagen, nombre, presentación), **SKU / Referencia**, **Categoría y Bodega**, **Existencias**, **Reservadas**, **Disponibles para vender**, **Stock mínimo** (con edición rápida en línea via [`adminUpdateLowStockThresholdAction()`](app/actions/commerce.ts:1243)), **Estado** (**Disponible**, **Stock bajo**, **Agotado**) y **Acciones**.
  - **4 Acciones Guiadas con Modal de Vista Previa Obligatoria (Anterior → Resultante) conectadas a [`adminAdjustInventoryAction()`](app/actions/commerce.ts:861):**
    1. **+ Registrar entrada** (`ADD_AVAILABLE`): Suma mercancía nueva a disponibles y existencias.
    2. **− Registrar salida manual** (`SUBTRACT_AVAILABLE`): Descuenta unidades validando que no supere las disponibles.
    3. **⇄ Ajustar inventario**: Permite elegir entre *Fijar disponibles exactas* (`SET_AVAILABLE`), *Conteo físico de existencias* (`CYCLE_COUNT`) o *Separar unidades averiadas* (`MARK_DAMAGED`).
    4. **↩ Registrar devolución**: Permite elegir entre *En buen estado / Sellado → vuelve a Disponibles para vender* (`RETURN_RESTOCK`) o *Abierto o con daño → pasa a No disponibles* (`RETURN_DAMAGED`).
  - **Vista de Detalle e Historial por Producto:** Al hacer clic en el nombre del producto o en **Historial**, abre el desglose completo del SKU y todos sus movimientos cronológicos (fecha, responsable, motivo, cambio `Antes → Ahora` y pedido/factura relacionada).

### Pestaña 4: **Pedidos** (`orders`, `shipping`, `returns` · [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1770))
- **4.1. Sub-pestaña Pedidos (`orders`):**
  - Filtro rápido **Todos los pedidos** vs. **⚠ Requieren atención**.
  - Configuración global de Contra Entrega (Coordinadora) para permitir o exigir anticipo de envío ([`adminUpdateCodSettingsAction()`](app/actions/commerce.ts:1838)).
  - En cada pedido: cambio de etapa logística (`PROCESSING` → `PACKED` → `SHIPPED` → `DELIVERED` via [`adminUpdateOrderFulfillmentAction()`](app/actions/commerce.ts:1432)), confirmación de pago ([`adminUpdateOrderStatusAction()`](app/actions/commerce.ts:1030)), cancelación con liberación automática de stock reservado, confirmación de dirección/teléfono COD ([`adminConfirmCodOrderAction()`](app/actions/commerce.ts:1793)), 12 estados de entrega y liquidación COD ([`adminUpdateCodDeliveryAndSettlementAction()`](app/actions/commerce.ts:1814)), enlace a **🔍 Trazabilidad 360°** ([`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:20)) y **Link Rastreo Seguro ↗** (`/rastrear`).
- **4.2. Sub-pestaña Envíos y guías (`shipping`):**
  - KPIs logísticos, generación de despacho y asignación de guía con transportadora (*Coordinadora*, *Envia*, *Servientrega*, *Inter Rapidísimo*, *Manual* via [`adminCreateShipmentAction()`](app/actions/commerce.ts:1062)), impresión de **Rótulo Logístico 10x15cm** (`/api/v1/shipments/[id]/label`) y publicación de eventos de seguimiento en tiempo real ([`adminAppendTrackingEventAction()`](app/actions/commerce.ts:1087)) reflejados en `/rastrear`.
- **4.3. Sub-pestaña Devoluciones (`returns`):**
  - Formulario para registrar solicitudes de devolución/garantía ([`adminCreateReturnAction()`](app/actions/commerce.ts:1118)) e inspección sanitaria ([`adminInspectReturnAction()`](app/actions/commerce.ts:1133)) con botones para aprobar reintegro a stock disponible (unidad sellada) o enviar a cuarentena de dañados.

### Pestaña 5: **Clientes** (`customers`, `reviews`, `abandoned_carts` · [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:4195))
- **5.1. Sub-pestaña Clientes (`customers`):**
  - Formulario CRUD para crear o actualizar fichas de clientes con documento colombiano (`CC`, `NIT`, `CE`, `Pasaporte` via [`adminUpsertCustomerAction()`](app/actions/commerce.ts:1337)), tabla con total de pedidos y valor comprado (LTV), eliminación ([`adminDeleteCustomerAction()`](app/actions/commerce.ts:1359)) y exportación CSV.
- **5.2. Sub-pestaña Reseñas (`reviews`):**
  - KPIs de reseñas por línea de negocio, botón para restaurar reseñas históricas originales ([`adminRestoreHistoricalReviewsAction()`](app/actions/commerce.ts:1777)), formulario para importar reseñas reales con validación automática de **✓ Compra verificada** contra número de orden ([`adminImportReviewsAction()`](app/actions/commerce.ts:1746)), y moderación en 1 clic (**Publicar**, **Ocultar / Rechazar**, **Eliminar** via [`adminModerateReviewAction()`](app/actions/commerce.ts:1725)) sincronizada con `/resenas` y las páginas de producto.
- **5.3. Sub-pestaña Carritos por recuperar (`abandoned_carts`):**
  - Editor de tiempos de detección e inactividad (`30m`, `1h`, `24h`, `72h` via [`adminUpdateAbandonedCartConfigAction()`](app/actions/commerce.ts:1494)), botón para disparar la secuencia de correos de recuperación ([`adminProcessAbandonedCartsAction()`](app/actions/commerce.ts:1484)) y tabla de carritos persistidos con estado e ingresos recuperados.

### Pestaña 6: **Reportes** (`analytics` · [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1257))
- **Qué tiene:**
  - Selector consolidado por línea de negocio (**📊 General**, **💧 Filtros de agua**, **🌱 Desechables ecológicos**) y filtros por rango de fechas, categoría, producto, estado de pago y estado de entrega.
  - Tarjetas financieras de **Ventas Netas**, **Costo de Ventas (COGS por Promedio Ponderado)**, **Utilidad Bruta y Margen (%)**, **Comisiones y Contribución**, **Pedidos Pagados / Unidades / Packs** y **Valor de Inventario al Costo**.
  - Bloque de **Saldos Contra Entrega por Recaudar**, **Recaudos Confirmados**, **Liquidación Transportadora Pendiente** y **Liquidaciones Recibidas en Banco**.
  - Tabla de rendimiento por SKU con **Clasificación ABC de Inventario** (`Clase A`, `Clase B`, `Clase C`) y exportación CSV de ventas e inventario.

### Pestaña 7: **Configuración** (`settings`, `payments`, `warehouses`, `purchasing`, `discounts` · [`components/admin/EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:5800))
- **7.1. Sub-pestaña Equipo, permisos y actividad (`settings`):**
  - **Gestión de Cuentas de Personal y Quitar Accesos:**
    - Crear o actualizar usuarios de equipo con nombre, correo, rol (`ADMIN`, `SALES_MANAGER`, `INVENTORY_MANAGER`, `WAREHOUSE_OPERATOR`, `SUPPORT`, `VIEWER`), bodega asignada y contraseña ([`adminUpsertStaffAccountAction()`](app/actions/commerce.ts:1852)).
    - **Quitar / Desactivar Acceso o Reactivar Acceso** en 1 clic ([`adminToggleStaffAccountActiveAction()`](app/actions/commerce.ts:1876)): las cuentas desactivadas quedan inmediatamente bloqueadas en [`verifyAdminLoginCredentials()`](lib/commerce/auth.ts:207).
  - **Simulador de Roles RBAC en Tiempo Real ([`switchAdminRoleAction()`](app/actions/commerce.ts:251)):** Permite al `SUPER_ADMIN` probar la interfaz y los permisos de cualquiera de los 7 roles.
  - **Limpieza de Datos Operativos ([`adminClearOperationalDataAction()`](app/actions/commerce.ts:1392)):** Vacía pedidos/clientes/envíos de prueba conservando intacto el catálogo base.
  - **Registro Inmutable de Actividad (Audit Log):** Historial cronológico de cada inicio de sesión, intento fallido, cambio de precio, movimiento de inventario y acción administrativa.
- **7.2. Sub-pestaña Pagos Wompi y Contra Entrega (`payments`):**
  - Verificación en vivo de la cuenta de comercio en la API oficial de Wompi (`/v1/merchants` via [`adminVerifyWompiMerchantAccountAction()`](app/actions/commerce.ts:1522)), interruptor de autorización de cobros reales en producción ([`adminSetWompiLiveAuthorizationAction()`](app/actions/commerce.ts:1506)), formulario para guardar las 4 llaves de Wompi y token de Mercado Pago ([`adminSaveWompiCredentialsAction()`](app/actions/commerce.ts:1569)), tabla de transacciones con conciliación API ([`adminSyncTransactionWithWompiApiAction()`](app/actions/commerce.ts:1530)), confirmación de desembolso bancario ([`adminMarkPaymentSettledInBankAction()`](app/actions/commerce.ts:1551)) y registro de webhooks firmados SHA-256.
- **7.3. Sub-pestaña Bodegas (`warehouses`):**
  - Tarjetas de bodegas activas (`BOG-01` Bogotá, `MED-01` Medellín, `CAL-01` Cali), creación y eliminación de bodegas ([`adminCreateWarehouseAction()`](app/actions/commerce.ts:1277), [`adminDeleteWarehouseAction()`](app/actions/commerce.ts:1295)), creación/despacho de traslados entre bodegas ([`adminCreateTransferAction()`](app/actions/commerce.ts:945)) y confirmación de recepción en bodega destino ([`adminReceiveTransferAction()`](app/actions/commerce.ts:966)).
- **7.4. Sub-pestaña Proveedores y compras (`purchasing`):**
  - Directorio y creación/eliminación de proveedores ([`adminCreateSupplierAction()`](app/actions/commerce.ts:1306), [`adminDeleteSupplierAction()`](app/actions/commerce.ts:1326)), emisión de órdenes de compra `PO-2026-XXXXXX` ([`adminCreatePurchaseOrderAction()`](app/actions/commerce.ts:987)) y recepción de mercancía en bodega con actualización automática de costo promedio ponderado y stock disponible ([`adminReceivePurchaseOrderAction()`](app/actions/commerce.ts:1009)).
- **7.5. Sub-pestaña Descuentos (`discounts`):**
  - Creación de códigos promocionales por porcentaje, monto fijo o mayorista B2B ([`adminCreateDiscountAction()`](app/actions/commerce.ts:1159)) conectados en vivo con el checkout (`/checkout`), seguimiento de usos y eliminación ([`adminDeleteDiscountAction()`](app/actions/commerce.ts:1381)).
