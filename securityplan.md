# Reporte Integral de Auditoría de Administrador, Seguridad, Guía Operativa en Español y Verificación E2E — VIDECOL (`securityplan.md`)

---

## 1. Reporte de Auditoría del Administrador (`/admin`)

Se auditó cada ruta, pantalla, formulario, botón, acción de servidor, modelo de datos y permiso RBAC del Centro de Operaciones **VIDECOL**:

### 1.1 Matriz Completa de Operaciones Administrativas

| Operación Administrativa | Componente Frontend | Acción de Servidor / Endpoint | Modelos Persistidos | Permiso Validado en Servidor | Resultado de Verificación |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Inicio y Cierre de Sesión Admin** | [`AdminLoginGate.tsx`](components/admin/AdminLoginGate.tsx:1) | [`loginAdminAction`](app/actions/commerce.ts:128), [`logoutAdminAction`](app/actions/commerce.ts:191) | `StaffAccount`, `AuditLogEntry` | Rate limit 5 intentos / 15 min + `scrypt` + PIN + `HttpOnly` cookie | **VERIFICADO (100% Persistente)** |
| **Gestión de Cuentas de Personal y Roles (RBAC)** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:5235) | [`adminUpsertStaffAccountAction`](app/actions/commerce.ts:1780), [`adminToggleStaffAccountActiveAction`](app/actions/commerce.ts:1805), [`switchAdminRoleAction`](app/actions/commerce.ts:215) | `StaffAccount`, `AuditLogEntry` | Exclusivo `SUPER_ADMIN` (`baseRole === "SUPER_ADMIN"`) | **VERIFICADO (100% Persistente)** |
| **Creación, Edición, Publicación (`ACTIVE`/`DRAFT`/`ARCHIVED`) de Productos y Packs** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:2100) | [`adminCreateProductAction`](app/actions/commerce.ts:817), [`adminUpdateProductAction`](app/actions/commerce.ts:1139), [`adminDeleteProductAction`](app/actions/commerce.ts:1187) | `EnterpriseProduct`, `EnterpriseVariant`, `InventoryLevel`, `InventoryMovement` | `products:write` | **VERIFICADO (Sincronización inmediata con tienda)** |
| **Ajustes de Stock, Conteo Cíclico, Control de Calidad y Umbral de Bajo Stock** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:3020) | [`adminAdjustInventoryAction`](app/actions/commerce.ts:785), [`adminUpdateLowStockThresholdAction`](app/actions/commerce.ts:1166) | `InventoryLevel`, `InventoryMovement`, `AuditLogEntry` | `inventory:write` | **VERIFICADO (Ecuación contable exacta)** |
| **Bodegas y Traslados entre Sedes (`BOG-01`, `MED-01`, `CAL-01`)** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:3340) | [`adminCreateWarehouseAction`](app/actions/commerce.ts:1200), [`adminCreateTransferAction`](app/actions/commerce.ts:868), [`adminReceiveTransferAction`](app/actions/commerce.ts:889) | `Warehouse`, `StockTransfer`, `InventoryLevel`, `InventoryMovement` | `warehouses:write` | **VERIFICADO (100% Persistente)** |
| **Proveedores, Órdenes de Compra (PO) y Costo Promedio Ponderado (WAC)** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:3615) | [`adminCreateSupplierAction`](app/actions/commerce.ts:1229), [`adminCreatePurchaseOrderAction`](app/actions/commerce.ts:910), [`adminReceivePurchaseOrderAction`](app/actions/commerce.ts:933) | `Supplier`, `PurchaseOrder`, `InventoryLevel`, `InventoryMovement` | `purchasing:write` | **VERIFICADO (Recálculo WAC exacto)** |
| **Pedidos, Confirmación Contra Entrega, 12 Estados COD y Liquidación Coordinadora** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1073), [`app/admin/orders/[id]/page.tsx`](app/admin/orders/[id]/page.tsx:1) | [`adminUpdateOrderStatusAction`](app/actions/commerce.ts:954), [`adminUpdateOrderFulfillmentAction`](app/actions/commerce.ts:1355), [`adminConfirmCodOrderAction`](app/actions/commerce.ts:1735), [`adminUpdateCodDeliveryAndSettlementAction`](app/actions/commerce.ts:1752) | `Order`, `OrderItem`, `OrderCodControlInfo`, `InventoryLevel`, `InventoryMovement` | `orders:write` | **VERIFICADO (Trazabilidad 360° completa)** |
| **Pagos Wompi / Mercado Pago y Conciliación Bancaria** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:1385) | [`adminReconcilePaymentAction`](app/actions/commerce.ts:1376), [`adminSyncTransactionWithWompiApiAction`](app/actions/commerce.ts:1453), [`adminMarkPaymentSettledInBankAction`](app/actions/commerce.ts:1475) | `PaymentTransaction`, `WebhookEventLog`, `Order` | `orders:write` | **VERIFICADO (Idempotente y autenticado)** |
| **Envíos, Guías y Rótulos Imprimibles** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:4030), [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:1) | [`adminCreateShipmentAction`](app/actions/commerce.ts:986), [`adminAppendTrackingEventAction`](app/actions/commerce.ts:1011) | `Shipment`, `ShipmentTrackingEvent` | `shipping:write` | **VERIFICADO (Sin duplicados y ordenado)** |
| **Devoluciones (RMA) e Inspección Física** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:4360) | [`adminCreateReturnAction`](app/actions/commerce.ts:1042), [`adminInspectReturnAction`](app/actions/commerce.ts:1057) | `ReturnRequest`, `ReturnItem`, `InventoryLevel`, `InventoryMovement` | `returns:write` | **VERIFICADO (Reintegro solo tras inspección)** |
| **Moderación, Importación y Restauración de Reseñas** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:5035) | [`adminModerateReviewAction`](app/actions/commerce.ts:1665), [`adminImportReviewsAction`](app/actions/commerce.ts:1686), [`adminRestoreHistoricalReviewsAction`](app/actions/commerce.ts:1718) | `CustomerReview`, `AuditLogEntry` | `orders:write` | **VERIFICADO (Conectado en vivo con `/resenas`)** |
| **Analítica Financiera por Línea de Negocio (`General`, `Filtros de agua`, `Productos ecológicos`)** | [`EnterpriseAdminClient.tsx`](components/admin/EnterpriseAdminClient.tsx:565) | [`computeBusinessLineAnalytics`](lib/commerce/engine.ts:3602), [`computeEnterpriseAnalytics`](lib/commerce/engine.ts:3980) | `Order`, `OrderItem`, `InventoryLevel`, `ReturnRequest` | `analytics:read` | **VERIFICADO (Atribución proporcional exacta)** |

---

## 2. Reporte de Auditoría de Seguridad (OWASP ASVS)

| ID | Severidad | Vector Evaluado | Evidencia y Componentes Auditados | Mitigación / Corrección Implementada | Estado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | **CRÍTICA** | **Autenticación, Manejo de Sesiones y Cuentas de Personal** | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:163), [`app/actions/commerce.ts`](app/actions/commerce.ts:128) | Comparación en tiempo constante con `crypto.scryptSync` (`N=16384`) + `crypto.timingSafeEqual` para correo, contraseña y PIN de 6 dígitos; bloqueo automático por IP tras 5 intentos fallidos durante 15 minutos; cookie `HttpOnly`, `SameSite=Strict`, `Secure` firmada con HMAC-SHA256 (`jti` revocable en logout); verificación de cuenta activa (`staff.active === true`). | **MITIGADO Y VERIFICADO** |
| **SEC-02** | **CRÍTICA** | **Autorización en Servidor y Prevención de Escalada de Privilegios** | [`lib/commerce/auth.ts`](lib/commerce/auth.ts:287), [`app/actions/commerce.ts`](app/actions/commerce.ts:215) | Todas las acciones administrativas ejecutan `assertPermission(await getAdminSessionAction(), "<permiso>")` en el servidor. El cambio de rol, la gestión de llaves Wompi y la creación/activación de cuentas de personal exigen `(session.baseRole ?? session.role) === "SUPER_ADMIN"`. | **MITIGADO Y VERIFICADO** |
| **SEC-03** | **ALTA** | **Prevención de IDOR en Pedidos, Rótulos y Rastreo Público** | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:3310), [`app/api/v1/shipments/[id]/label/route.ts`](app/api/v1/shipments/[id]/label/route.ts:45), [`app/api/v1/checkout/mercadopago/route.ts`](app/api/v1/checkout/mercadopago/route.ts:95) | El rastreo público (`/rastrear`) exige coincidencia criptográfica de `trackingToken` (HMAC-SHA256) o verificación del correo/últimos 6 dígitos del celular de la orden, y enmascara la dirección física. Los rótulos de envío (`/api/v1/shipments/[id]/label`) exigen sesión administrativa o `trackingToken` válido (`403 Forbidden`). | **MITIGADO Y VERIFICADO** |
| **SEC-04** | **ALTA** | **Manipulación de Precios, Descuentos, Cantidades, Envío y Stock en Checkout** | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:1329), [`app/actions/commerce.ts`](app/actions/commerce.ts:404) | El servidor ignora precios del cliente y calcula subtotales desde `variant.promotionalPrice ?? variant.sellingPrice` en la base de datos, valida cupones en el servidor (`evaluateDiscountCode`), aplica **`$0 COP` ("Envío gratis")** en el servidor para todo pedido que no sea Contra Entrega y calcula la tarifa oficial de transportadora para Contra Entrega, reservando stock atómicamente bajo mutex transaccional. | **MITIGADO Y VERIFICADO** |
| **SEC-05** | **ALTA** | **Autenticidad de Webhooks de Pago, Anti-Replay e Idempotencia** | [`lib/commerce/payments.ts`](lib/commerce/payments.ts:712), [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:1) | Verificación de firma SHA-256 (`x-event-checksum` de Wompi y `x-signature` HMAC-SHA256 de Mercado Pago), límite de payload de `64 KB` (`413 Payload Too Large`), validación de monto exacto en centavos (`amount_in_cents`) y moneda (`COP`), y registro de `processedIdempotencyKeys` para que notificaciones duplicadas nunca descuenten inventario dos veces. | **MITIGADO Y VERIFICADO** |
| **SEC-06** | **ALTA** | **Stored & Reflected XSS en Reseñas y Fichas HTML de Productos** | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:930), [`app/products/[handle]/page.tsx`](app/products/[handle]/page.tsx:284), [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:1) | Las reseñas se renderizan como nodos de texto escapados por React y sus campos pasan por `stripDangerousHtmlTags` en el servidor. El HTML descriptivo de productos pasa por `sanitizeStorefrontHtml()` en el servidor y en la vista, eliminando `<script>`, `<iframe>`, `<object>`, `<embed>`, atributos `on*=` y URLs `javascript:`/`data:text/html`. | **MITIGADO Y VERIFICADO** |
| **SEC-07** | **MEDIA** | **Validación de Subida de Imágenes y Tamaño de Archivos** | [`lib/commerce/engine.ts`](lib/commerce/engine.ts:950) | `validateSafeImageUrlOrDataUri()` permite únicamente rutas relativas locales (`/images/...`, `/brand/...`), URLs `https://` válidas o `data:image/(png|jpeg|jpg|webp|gif|svg+xml);base64,...` con límite estricto de `2.5 MB`, rechazando payloads ejecutables o sobredimensionados. | **MITIGADO Y VERIFICADO** |
| **SEC-08** | **MEDIA** | **CSRF, Cabeceras HTTP (CSP / HSTS) y Rate Limiting** | [`app/actions/commerce.ts`](app/actions/commerce.ts:101), [`next.config.ts`](next.config.ts:27) | Validación estricta de coincidencia `Origin === Host` contra ataques CSRF; `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`; rate limiting por IP en login, checkout, reseñas, recordatorios de carrito y webhooks. | **MITIGADO Y VERIFICADO** |
| **SEC-09** | **MEDIA** | **Protección de Secretos y Registros Históricos Financieros** | `.gitignore`, [`lib/commerce/engine.ts`](lib/commerce/engine.ts:4728) | `.env*` excluido de Git; llaves privadas (`WOMPI_PRIVATE_KEY`, `WOMPI_INTEGRITY_SECRET`, `WOMPI_EVENTS_SECRET`, `JWT_SECRET`) existen solo en servidor; prohibición de borrado físico de pedidos históricos pagados o con movimientos contables (se exige cancelación, reembolso RMA o archivo). | **MITIGADO Y VERIFICADO** |

---

## 3. Guía Operativa en Español: Cómo Funciona el Inventario y Cómo Agregar Productos Ecológicos

### 3.1 ¿Cómo Funciona el Sistema de Inventario de VIDECOL?

El inventario de **VIDECOL** opera sobre un motor transaccional atómico compartido por las dos líneas de negocio (**`Filtros de agua`** y **`Productos ecológicos`**) y las 3 bodegas nacionales (`BOG-01` Bogotá, `MED-01` Medellín y `CAL-01` Cali):

1. **Ecuación Contable Invariante**:
   En todo momento y para cada variante física en cada bodega se cumple:
   $$\text{En Mano (OnHand)} = \text{Disponible (Available)} + \text{Comprometido (Committed)} + \text{No Disponible (Damaged + InQualityControl)}$$
   Donde $\text{Comprometido (Committed)} \ge \text{Reservado (Reserved)}$.
2. **Presentaciones Individuales y Packs / Cajas con Conversión Explícita**:
   - Cada producto puede tener una **variante base** que controla el inventario físico (`unitsPerPack: 1`, `baseStockVariantId: null`, por ejemplo: *Paquete x 50 Vasos* o *Rollo x 100 Bolsas*).
   - Las presentaciones por volumen (**Packs o Cajas Mayoristas**, por ejemplo: *Caja x 10 Paquetes = 500 Vasos* o *Caja x 10 Rollos = 1.000 Bolsas*) se configuran con `unitsPerPack: 10` y `baseStockVariantId` apuntando a la variante base.
   - **Disponibilidad en Tiempo Real**: El stock disponible de la caja se calcula automáticamente dividiendo el stock físico disponible de la variante base entre `unitsPerPack`:
     $$\text{Stock Disponible del Pack} = \left\lfloor \frac{\text{Stock Disponible Base}}{\text{unitsPerPack}} \right\rfloor$$
   - **Descuento Atómico al Vender**: Cuando un cliente compra `1 Caja (unitsPerPack = 10)`, el sistema descuenta exactamente `10 unidades base` de la bodega asignada y registra el movimiento en el Kardex con el detalle de la conversión.
3. **Ciclo de Vida del Stock en Ventas, Pagos y Devoluciones**:
   - **Pedidos Prepagados Online (`Wompi` / `Mercado Pago` / `Transferencia`)**: Al iniciar el checkout se crea una reserva atómica (`RESERVED`, TTL 30 min) que resta de `Disponible` y suma a `Comprometido`. Cuando el webhook firmado confirma `APPROVED`, la reserva pasa a `COMMITTED` de forma idempotente (notificaciones repetidas nunca descuentan dos veces). Si el pago es rechazado (`DECLINED`), expira (`EXPIRED`) o el pedido se cancela, las unidades regresan automáticamente a `Disponible`.
   - **Pedidos Contra Entrega (`CASH_ON_DELIVERY`)**:
     - En modalidad *"Paga el envío ahora y los productos al recibir"* (`COD_SHIPPING_PREPAID`), el cliente paga en línea únicamente el envío (`amountDueNowCop = shippingCost`), quedando el pedido en estado `partially_paid` (`PARTIALLY_PAID`) y el saldo de productos pendiente para recaudo en la entrega.
     - Si un pedido Contra Entrega es rechazado en destino (`REFUSED` → `RETURNING_TO_SENDER` → `RETURNED`), el stock **no se reintegra automáticamente al rechazarse en ruta**: solo regresa a `Disponible` (o a `Averiado / Damaged`) cuando la bodega confirma la recepción física e inspección del retorno.
   - **Recepción de Órdenes de Compra (PO) y Costo Promedio Ponderado (WAC)**:
     Al recibir mercancía de un proveedor, el sistema incrementa `Disponible` y recalcula el costo unitario promedio ponderado:
     $$\text{Nuevo Costo WAC} = \frac{(\text{OnHand Actual} \times \text{Costo Actual}) + (\text{Cantidad Recibida} \times \text{Costo Compra})}{\text{OnHand Actual} + \text{Cantidad Recibida}}$$

---

### 3.2 Paso a Paso: Cómo Agregar un Nuevo Producto Ecológico en `/admin`

1. **Ingresar al Panel Administrativo**:
   - Abre `/admin` e inicia sesión con tus credenciales autorizadas y PIN de seguridad.
   - En el menú lateral izquierdo, haz clic en **"Productos y Kits BOM"**.
2. **Configurar la Línea y Clasificación**:
   - En el formulario **"Crear Nuevo Producto en Catálogo"**:
     - **Línea de Negocio**: Selecciona `🌱 Productos ecológicos (ECOLOGICAL_PRODUCTS)`.
     - **Categoría**: Elige o escribe la categoría correspondiente (ej. `Bolsas y Empaques`, `Vasos y Bebidas`, `Contenedores y Vajilla`, `Cubiertos Ecológicos`).
     - **Estado de Publicación**: Elige `Publicado en Tienda (ACTIVE)` para que aparezca de inmediato en el catálogo público, o `Borrador (DRAFT)` si deseas terminarlo antes de publicarlo.
3. **Subir Imágenes y Configurar la Tarjeta Cuadrada (`ProductCard`)**:
   - Sube la imagen desde tu computador (`Subir Imagen desde Equipo`) o pega la ruta/URL de la imagen.
   - En el **Editor Visual de Tarjeta Cuadrada**, elige el color de fondo (ej. `#ECFDF5` Verde Ecológico), ajusta la escala (`0.7x` a `1.35x`) y la posición horizontal/vertical. La tarjeta usa `object-fit: contain` para que el producto siempre se vea completo sin recortes.
4. **Certificación de Compostabilidad (Opcional)**:
   - Si el producto cuenta con certificación verificada, activa **"Mostrar sello de producto compostable / biodegradable"** e ingresa la norma (ej. `ASTM D6400 / EN 13432 · 100% Compostable`) y el material base (ej. `Biopolímero de fécula de maíz`).
5. **Definir SKU, Presentación Base, Packs, Precio, Costo y Stock Inicial**:
   - Ingresa el **Título del Producto**, **Nombre de la Presentación Base** (ej. `Rollo x 100 Bolsas`), **SKU** (ej. `ECO-005-R100`), **Costo de Compra Unitario (COP)**, **Precio de Venta (COP)**, **Stock Inicial**, **Umbral de Alerta de Bajo Stock** y la **Bodega Inicial** (`BOG-01`, `MED-01` o `CAL-01`).
   - *(Opcional)* Para agregar **Packs o Cajas Mayoristas** que descuenten del mismo stock físico, activa **"+ Agregar Presentaciones en Pack / Caja"** e indica el título del pack (ej. `Caja x 10 Rollos`), su SKU, su factor de conversión (`unitsPerPack: 10`), costo y precio del pack.
6. **Guardar y Verificar en la Tienda**:
   - Haz clic en **"+ Crear Producto y Registrar Stock Inicial"**.
   - El sistema registra el movimiento inicial en el Kardex, invalida la caché de Next.js y publica el producto de inmediato en `/products?linea=ECOLOGICAL_PRODUCTS`.

---

## 4. Checklist de Verificación con Resultados Reales, Commit SHA y Despliegue en Vercel

### 4.1 Resultados de la Suite Automatizada E2E y Build de Producción
- **Verificación TypeScript (`npx tsc --noEmit`)**: `0 errores`.
- **Suite Automatizada E2E y Concurrencia (`npm test` · [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1))**: **`20 / 20` pruebas aprobadas (`0` fallos)**:
  - [x] **Subtest 1–4**: Creación de productos/variantes, unicidad de SKU, ecuación contable de inventario, traslados multi-bodega y órdenes de compra (PO) con Costo Promedio Ponderado (WAC).
  - [x] **Subtest 5–8**: Kits BOM, bloqueo atómico contra sobreventa concurrente, idempotencia ante webhooks duplicados y liberación de stock en reservas expiradas o cancelaciones.
  - [x] **Subtest 9–14**: Envíos, deduplicación de eventos de rastreo, protección IDOR en `/rastrear`, devoluciones (RMA) con reintegro solo tras inspección física, firmas HMAC-SHA256 de Wompi, recuperación de carritos abandonados (1h/24h/72h) y ciclo completo de fulfillment.
  - [x] **Subtest 15–17**: Aislamiento Producción vs. Sandbox de Wompi, Compra Contra Entrega (`CASH_ON_DELIVERY`), dos líneas de negocio (`WATER_FILTERS` y `ECOLOGICAL_PRODUCTS`), conversión pack-a-unidad (`unitsPerPack`), atribución proporcional en pedidos mixtos y trazabilidad 360° (`/admin/orders/[id]`).
  - [x] **Subtest 18**: Envío Gratis (`$0 COP`) en todo pedido que no sea Contra Entrega (conservando `internalCarrierCostCop`), modalidad *"Paga el envío ahora y los productos al recibir"* (`COD_SHIPPING_PREPAID`), historial de entregas del cliente (`UNKNOWN_HISTORY` / `HAS_REFUSALS`), 12 estados COD y aislamiento de reseñas auténticas.
  - [x] **Subtest 19**: Flujo E2E Admin → Storefront (`DRAFT` → edición de precio/presentación/imagen → `ACTIVE`), sanitización anti-XSS (`sanitizeStorefrontHtml`), validación de subida de imágenes (`validateSafeImageUrlOrDataUri`), protección de órdenes históricas pagadas contra borrado físico, CRUD y activación/desactivación de cuentas de personal (`StaffAccount`) con bloqueo de escalada de privilegios y analítica extendida COD/categorías/packs.

### 4.2 Smoke Checks de Producción en Vercel (`HTTP 200 OK`)
- `https://filtro-agua.vercel.app/` → **HTTP 200 OK**
- `https://filtro-agua.vercel.app/products?linea=ECOLOGICAL_PRODUCTS` → **HTTP 200 OK**
- `https://filtro-agua.vercel.app/products?linea=WATER_FILTERS` → **HTTP 200 OK**
- `https://filtro-agua.vercel.app/resenas` → **HTTP 200 OK** (verificada presencia de reseñas restauradas `Camila Restrepo`, `Marcela Restrepo` y enlaces oficiales `@videcolproductosecologicos`)
- `https://filtro-agua.vercel.app/distribuidores` → **HTTP 200 OK**
- `https://filtro-agua.vercel.app/checkout` → **HTTP 200 OK**
- `https://filtro-agua.vercel.app/admin` → **HTTP 200 OK**

### 4.3 Dependencias Externas Opcionales y Consideraciones Operativas
- **Persistencia en Entorno Serverless (Vercel)**: Cuando no se define `DATABASE_URL` hacia una instancia externa de PostgreSQL administrada, el motor transaccional persiste en el sistema de archivos local/efímero del contenedor (`os.tmpdir()`). Para persistencia multi-instancia permanente en Vercel Serverless, se recomienda conectar `DATABASE_URL` (PostgreSQL con el esquema incluido en [`prisma/schema.prisma`](prisma/schema.prisma:1)).
- **Integraciones Externas Opcionales**:
  - API automática de WhatsApp/SMS para confirmación de Contra Entrega (`WHATSAPP_CLOUD_API_TOKEN` / `TWILIO_AUTH_TOKEN`): cuando no está configurada, el sistema opera con confirmación manual por administrador en `/admin`.
  - API directa de guías Coordinadora (`COORDINADORA_API_KEY`): cuando no está configurada, el sistema opera con cotización tarifaria nacional integrada y registro manual de puntaje del portal de Coordinadora.

### 4.4 Información de Versión y Despliegue
- **Repositorio GitHub**: `https://github.com/SantiagoMunarOrtiz/EmpresaMillonaria.git` (rama `main`)
- **Commit SHA de Código y Despliegue**: `211190dab9109204e703b3ee1267fa124a458247`
- **URL de Producción en Vercel (Alias Principal)**: `https://filtro-agua.vercel.app`
- **URL de Inspección de Despliegue Vercel**: `https://filtro-agua-g0uxmetdq-santiago-munars-projects.vercel.app`

