# Auditoría Técnica y Funcional 100% de la Plataforma VIDECOL / Quavite Colombia

## 1. Lenguajes, Stack Tecnológico y Arquitectura Base

| Capa | Tecnología / Lenguaje | Archivos Clave | Función Exacta |
| :--- | :--- | :--- | :--- |
| **Lenguaje Principal** | **TypeScript 5** (`strict`) + **React 19.3** | [`tsconfig.json`](tsconfig.json:1), [`package.json`](package.json:1) | Tipado estático de extremo a extremo entre Base de Datos, Server Actions y Componentes Cliente/Servidor. |
| **Framework Web** | **Next.js 16.4.6 (App Router + Turbopack)** | [`next.config.ts`](next.config.ts:3), [`app/layout.tsx`](app/layout.tsx:75) | Renderizado híbrido (Server Components + Server Actions + Route Handlers API REST) y cabeceras HTTP de ciberseguridad. |
| **Estilos y Animación** | **Tailwind CSS v4** + **GSAP 3.15** | [`app/globals.css`](app/globals.css:1), [`lib/animation/gsap.ts`](lib/animation/gsap.ts:1), [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:1) | Diseño responsivo Mobile-First, paleta corporativa verde esmeralda VIDECOL (`#047857`) y secuencia interactiva 3D de despiece del filtro (`120` frames WebP). |
| **Motor Transaccional** | **TransactionalCommerceDB (ACID + Outbox)** + Esquema **PostgreSQL / Prisma** | [`lib/commerce/db.ts`](lib/commerce/db.ts:25), [`lib/commerce/engine.ts`](lib/commerce/engine.ts:391), [`prisma/schema.prisma`](prisma/schema.prisma:1) | Transacciones serializadas con bloqueo de concurrencia (`lockPromise`), clonación atómica con `rollback` automático en caso de error, sincronización multi-worker en disco por `mtimeMs` y bus de eventos en tiempo real ([`lib/commerce/events.ts`](lib/commerce/events.ts:1)). |
| **Pruebas Automatizadas** | **Node.js Native Test Runner** (`21/21` suites E2E) | [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) | Verifica concurrencia, ecuación contable de inventario, pagos Wompi/Mercado Pago, Contra Entrega, recuperación de carritos, reseñas y permisos RBAC. |

```mermaid
flowchart TB
  Browser[Cliente Web / Movil] --> Storefront[Tienda Publica Next.js 16]
  Browser --> Admin[Panel Admin /admin]

  Storefront --> Cart[Carrito HttpOnly + Validacion Stock]
  Cart --> Checkout[Checkout Colombia COP /checkout]

  Checkout --> Wompi[1. Pago Online Wompi - Envio Gratis]
  Checkout --> MP[2. Pago Online Mercado Pago - Envio Gratis]
  Checkout --> Transfer[3. Transferencia Bancaria - Envio Gratis]
  Checkout --> CodPartial[4. Contra Entrega con Envio Prepagado]
  Checkout --> CodFull[5. Contra Entrega Total al Recibir]

  Wompi --> Webhook[/api/v1/webhooks/payments]
  MP --> Webhook
  Webhook --> Engine[Motor Transaccional lib/commerce/engine.ts]
  Admin --> Actions[Server Actions app/actions/commerce.ts]
  Actions --> Engine
  Engine --> DB[Base de Datos Transaccional lib/commerce/db.ts]
```

---

## 2. Catálogo Dual y Tienda Pública (Storefront)

La tienda opera **dos líneas de negocio independientes** bajo la marca **VIDECOL PRODUCTOS ECOLÓGICOS SAS (NIT 901.674.642)** ([`lib/commerce/types.ts`](lib/commerce/types.ts:29)):

1. **💧 Línea 1 — Filtros de agua y cartuchos (`WATER_FILTERS`):**
   - `FIL-001`: **Filtro Purificador de Agua para Llave de Cocina · Geyser Euro (Quavite Chrome Pro)** (presentación Individual y Pack Familiar BOM con 3 cartuchos).
   - `FIL-002`: **Purificador Quavite Titanium Matte (Edición Cocina Arquitectónica)** (presentación Individual y Pack Titanio + 2 recambios).
   - `CAR-001`: **Cartucho Purificador Aragon 5 Etapas (Recambio Original 3.000 L)** (presentación Unidad 3.000 L y Pack Anual x 3 unidades · 9.000 L).
2. **🌱 Línea 2 — Desechables ecológicos y compostables (`ECOLOGICAL_PRODUCTS`):**
   - `ECO-001`: **Vasos Ecológicos Compostables en Fibra de Bagazo (12 oz)** (Paquete x 50 uds y Caja Institucional x 10 paquetes / 500 uds).
   - `ECO-002`: **Contenedores y Platos Biodegradables en Bagazo de Caña (3 Divisiones)** (Paquete x 25 uds y Paca Mayorista x 8 paquetes / 200 uds).
   - `ECO-003`: **Cubiertos Ecológicos Compostables en CPLA Vegetal (Paquete x 50 Kits)**.
   - `ECO-004`: **Bolsas Biodegradables y Compostables en Fécula de Maíz (Rollo x 100)**.

### ¿Cómo se conectan los productos del Admin con la Tienda?
- [`getProducts()`](lib/shopify/index.ts:46) y [`getProduct()`](lib/shopify/index.ts:73) leen directamente de [`commerceDb`](lib/commerce/db.ts:314) a través de [`mapEnterpriseProductToStorefrontProduct()`](lib/commerce/engine.ts:4350).
- Solo los productos con estado **Publicado** (`ACTIVE`) aparecen en `/`, `/products` y `/products/[handle]`. Los productos en **Borrador** (`DRAFT`) o **Archivado** (`ARCHIVED`) se ocultan automáticamente del público sin afectar pedidos históricos.
- Cada tarjeta ([`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:26)) muestra contenedor cuadrado `1:1` con `object-fit: contain` (cero recortes), color de fondo configurable, insignia de línea de negocio, calificación real, stock disponible en vivo, título, **descripción del producto**, sello de compostabilidad certificada, selector de presentación (individual o pack) y botones **Agregar al carrito** y **Comprar ahora**.

---

## 3. Cómo Funciona el Carrito de Compras (`100% Auditado`)

Archivos clave: [`app/actions/cart.ts`](app/actions/cart.ts:1), [`components/cart/CartProvider.tsx`](components/cart/CartProvider.tsx:78), [`components/cart/CartDrawer.tsx`](components/cart/CartDrawer.tsx:1), [`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:1).

1. **Persistencia Segura en Cookie `HttpOnly`:**
   - El carrito se guarda en la cookie `quavite_dev_cart` (`httpOnly: true`, `sameSite: "lax"`, duración 14 días) gestionada en el servidor por [`readDevLines()`](app/actions/cart.ts:54) y [`writeDevLines()`](app/actions/cart.ts:63).
2. **Actualización Optimista Instantánea (`React 19 useOptimistic`):**
   - En [`CartProvider`](components/cart/CartProvider.tsx:78), cuando el comprador hace clic en **Agregar al carrito**, cambia cantidades (`+` / `-`) o elimina un producto, `useOptimistic` actualiza el contador y el subtotal al instante y abre el cajón lateral ([`CartDrawer`](components/cart/CartDrawer.tsx:1)) mientras la Server Action valida en el servidor.
3. **Bloqueo Estricto contra Sobreventa desde el Carrito:**
   - En [`addToCartAction()`](app/actions/cart.ts:123) y [`updateLineAction()`](app/actions/cart.ts:165), el servidor consulta [`getVariantAvailableStock()`](lib/commerce/engine.ts:310) antes de permitir agregar unidades:
     - Si es un producto individual, suma las unidades `available` de todas las bodegas activas.
     - Si es un **Kit / Pack BOM** (ej. Pack Familiar con 1 filtro + 2 cartuchos extra) o una **Caja Mayorista** (`unitsPerPack: 10`), calcula exactamente cuántos packs completos se pueden armar con las unidades base físicas disponibles.
     - Si el cliente intenta agregar más unidades de las que hay en `Disponibles para vender`, el servidor rechaza la operación con el mensaje exacto: *"Solo quedan X unidades disponibles en inventario para esta referencia"*.
4. **Recordatorio y Recuperación de Carrito en 1 Clic:**
   - En `/cart` ([`components/cart/CartPageClient.tsx`](components/cart/CartPageClient.tsx:1)), el comprador puede enviarse un recordatorio por correo ([`sendCartReminderEmailNowAction()`](app/actions/commerce.ts:606)) con un enlace firmado HMAC (`/cart?recover=<token>`). Al abrir el enlace, [`restoreAbandonedCartAction()`](app/actions/commerce.ts:709) restaura todos los artículos en la cookie del carrito automáticamente.

---

## 4. Cómo Funcionan el Checkout y las 5 Modalidades de Pago (`100% Auditado`)

Archivos clave: [`app/checkout/page.tsx`](app/checkout/page.tsx:93), [`app/actions/commerce.ts`](app/actions/commerce.ts:437), [`lib/commerce/payments.ts`](lib/commerce/payments.ts:103), [`app/api/v1/webhooks/payments/route.ts`](app/api/v1/webhooks/payments/route.ts:68), [`app/api/v1/checkout/mercadopago/route.ts`](app/api/v1/checkout/mercadopago/route.ts:1).

### 4.1. Cotización Logística y Regla de Envío Gratis
- Al elegir departamento y ciudad en [`app/checkout/page.tsx`](app/checkout/page.tsx:20), [`calculateCheckoutPreviewAction()`](app/actions/commerce.ts:396) cotiza en tiempo real las 4 transportadoras colombianas ([`quoteColombianShipping()`](lib/commerce/carriers.ts:1): **Coordinadora**, **Envia**, **Servientrega**, **Inter Rapidísimo**) y valida cualquier código de descuento ([`evaluateDiscountCode()`](lib/commerce/engine.ts:3606)).
- **Regla comercial automatizada en [`createCheckoutOrder()`](lib/commerce/engine.ts:1656):**
  - **Pagos 100% en línea (Wompi, Mercado Pago o Transferencia):** El cliente recibe **Envío Gratis ($0 COP)** en su factura, mientras el sistema conserva internamente `internalCarrierCostCop` para calcular la rentabilidad real del comercio en los reportes.
  - **Pagos Contra Entrega (Coordinadora):** El costo de envío se informa de forma transparente antes de confirmar el pedido.

### 4.2. Las 5 Modalidades de Pago Soportadas
1. **💳 Wompi Colombia (100% en línea · PSE, Nequi, Tarjetas Crédito/Débito, Bancolombia):**
   - Genera referencia única `WMP-2026-...` y firma criptográfica de integridad SHA-256 (`SHA256(referencia + montoEnCentavos + "COP" + WOMPI_INTEGRITY_SECRET)`) en [`computeWompiIntegritySignature()`](lib/commerce/payments.ts:276).
   - Aislamiento estricto **Producción vs. Sandbox** en [`inspectWompiConfiguration()`](lib/commerce/payments.ts:103): impide mezclar llaves `pub_prod_` con `pub_test_` y exige autorización explícita del comercio (`WOMPI_LIVE_PAYMENTS_AUTHORIZED=true`).
2. **💙 Mercado Pago Colombia (100% en línea · Checkout Pro):**
   - Crea preferencia oficial en `https://api.mercadopago.com/checkout/preferences` mediante [`createPaymentGatewaySession()`](lib/commerce/payments.ts:520) usando `MERCADOPAGO_ACCESS_TOKEN`, redirigiendo al comprador a Mercado Pago y retornando a `/rastrear`.
3. **🏦 Transferencia Bancaria Anticipada (`MANUAL_TRANSFER`):**
   - Crea el pedido con reserva activa de inventario (TTL 30 minutos) para pago por transferencia Bancolombia/Nequi y confirmación desde el panel administrativo.
4. **📦 Contra Entrega con Envío Prepagado (`COD_SHIPPING_PREPAID`):**
   - Modalidad *"Paga solo el envío ahora y paga los productos en efectivo al recibir"*: cobra en línea únicamente `amountDueNowCop = shippingCost` a través de Wompi/Mercado Pago y deja `remainingBalanceOnDeliveryCop = subtotal - descuento` pendiente para recaudo por Coordinadora al entregar.
5. **🚚 Contra Entrega Total al Recibir (`COD_FULL_ON_DELIVERY`):**
   - El cliente paga el 100% (`productos + envío`) al mensajero de Coordinadora al recibir el paquete. Compromete el stock de inmediato y activa en el Admin los controles antifraude de confirmación telefónica/WhatsApp e historial de entregas del cliente.

### 4.3. Verificación Criptográfica de Webhooks e Idempotencia
- El endpoint [`POST /api/v1/webhooks/payments`](app/api/v1/webhooks/payments/route.ts:68):
  - **Para Wompi:** Verifica la firma oficial SHA-256 (`signature.properties + timestamp + WOMPI_EVENTS_SECRET`) en [`verifyWompiWebhookSignature()`](lib/commerce/payments.ts:340), comprueba que el monto en centavos y la moneda (`COP`) coincidan exactamente con el pedido en servidor, y ejecuta [`processAuthoritativePaymentTransition()`](lib/commerce/engine.ts:2075).
  - **Para Mercado Pago:** Verifica la cabecera `x-signature` HMAC-SHA256 y consulta la API oficial `GET https://api.mercadopago.com/v1/payments/{id}` en [`verifyAndSyncTransactionFromMercadoPagoApi()`](lib/commerce/engine.ts:2535).
  - **Idempotencia garantizada:** Cada evento procesado registra su `idempotencyKey` en `db.processedIdempotencyKeys`. Si Wompi o Mercado Pago reintentan el mismo webhook 2 o 10 veces, el servidor responde `200 OK` con `duplicateIgnored: true` y **jamás descuenta el inventario dos veces**.

---

## 5. Motor Contable de Inventario Multi-Bodega (`100% Auditado`)

Archivo clave: [`lib/commerce/engine.ts`](lib/commerce/engine.ts:245).

En toda transacción, [`recomputeAndValidateInventoryLevel()`](lib/commerce/engine.ts:245) verifica matemáticamente la ecuación contable en las 3 bodegas (`BOG-01` Bogotá, `MED-01` Medellín, `CAL-01` Cali):

$$\text{Existencias (onHand)} = \text{Disponibles para vender (available)} + \text{Comprometidas (committed)} + \text{No disponibles (unavailable)}$$

donde:

$$\text{No disponibles (unavailable)} = \text{Reservadas en checkout (reserved)} + \text{Dañadas (damaged)} + \text{Control de calidad (qualityControl)} + \text{Stock de seguridad (safetyStock)}$$

### Transiciones Exactas del Stock:
1. **Checkout (Pago online pendiente):** `Disponibles` baja `-N` y `Reservadas` sube `+N` (`Existencias` no cambia).
2. **Pago Aprobado (Webhook Wompi/MP o Contra Entrega):** `Reservadas` pasa a `Comprometidas` (`SALE_COMMIT`).
3. **Despacho con Guía de Transportadora ([`createShipmentForOrder()`](lib/commerce/engine.ts:2945)):** Se descuenta `-N` de `Comprometidas` y `-N` de `Existencias` (`FULFILLMENT_DEDUCTION`), generando un movimiento inmutable `MOV-2026-XXXXXX`.
4. **Cancelación o Expiración de Reserva (TTL 30m):** Las unidades en `Reservadas` o `Comprometidas` regresan íntegras a `Disponibles para vender` (`RESERVATION_RELEASE`).
5. **Devolución de Cliente ([`processReturnInspection()`](lib/commerce/engine.ts:3398) / [`adjustInventoryStock()`](lib/commerce/engine.ts:391)):**
   - Un reembolso de dinero **nunca** suma stock por sí solo.
   - Si el producto devuelto se inspecciona como **Sellado / En buen estado** (`RETURN_RESTOCK`), suma `+N` a `Disponibles para vender` y `+N` a `Existencias`.
   - Si llega **Abierto o Dañado** (`RETURN_DAMAGED`), suma `+N` a `Dañadas / No disponibles` y `+N` a `Existencias`, manteniendo `Disponibles para vender` intacto por seguridad sanitaria.
