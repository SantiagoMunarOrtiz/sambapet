# Plan de Implementación — Rebranding Oficial VIDECOL, Sistema de Reseñas de Compra Verificada Auténtica e Integración con Mercado Libre (`Filtros-Agua`)

- **Storefront:** `https://empresa-millonaria.vercel.app`
- **Producto Principal Auditado:** `https://empresa-millonaria.vercel.app/products/quavite-chrome-pro` (`Purificador de Grifo VIDECOL Chrome Pro (Tecnología Geyser Euro)`)
- **Marca Comercial Oficial:** **VIDECOL** (preservando la atribución técnica del fabricante **Geyser** y la tecnología original **Geyser Euro / Geyser Aragon**)
- **Base de Datos en Producción:** **`Filtros-Agua`** (Neon Serverless PostgreSQL `18.7`, `neondb.public`)

---

## 1. Auditoría de Inconsistencias de Marca Actuales y Reemplazo Completo (Sección 1)

### 1.1 Hallazgos en el Repositorio
- En [`lib/commerce/seed.ts`](lib/commerce/seed.ts:475), [`lib/shopify/mock.ts`](lib/shopify/mock.ts:78), [`lib/reviews/data.ts`](lib/reviews/data.ts:50), [`components/hero/Hero.tsx`](components/hero/Hero.tsx:93), [`components/image-sequence/ImageSequence.tsx`](components/image-sequence/ImageSequence.tsx:80), [`components/sections/ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:473) y [`components/sections/FinalCtaSection.tsx`](components/sections/FinalCtaSection.tsx:85) permanecían títulos comerciales obsoletos:
  - `Purificador de Grifo Quavite Chrome Pro` → Se reemplaza por **`Purificador de Grifo VIDECOL Chrome Pro (Tecnología Geyser Euro)`**.
  - `Purificador Quavite Titanium Matte` → Se reemplaza por **`Purificador de Grifo VIDECOL Titanium Matte (Edición Cocina Arquitectónica)`**.
- **Atribución Honesta de Fabricante:**
  - Se conserva explícitamente que la tecnología de filtración y el cartucho microporoso **Aragon / Geyser Euro** son fabricados por **Geyser** y comercializados/respaldados en Colombia por **VIDECOL PRODUCTOS ECOLÓGICOS SAS** (sin afirmar que VIDECOL fabrica los sistemas Geyser).
- **Preservación de URLs y Redirecciones Permanentes:**
  - La URL `/products/quavite-chrome-pro` se mantiene 100% funcional, y además [`getProduct()`](lib/shopify/index.ts:73) y [`next.config.ts`](next.config.ts:1) soportan `/products/videcol-chrome-pro` y `/products/videcol-titanium-matte` redirigiendo de forma limpia sin enlaces rotos.

---

## 2. Verificación Técnica de la Publicación en Mercado Libre e Integración (Secciones 2 y 3)

### 2.1 Resultados de la Verificación Obligatoria
- **URL suministrada:** `https://www.mercadolibre.com.co/filtro-purificador-de-agua-para-llave-de-cocina--geyser/up/MCOU2436395688?matt_tool=15401541&pdp_filters=item_id%3AMCO849526856&ua=V6QZK-v7-h5Adjl5Owzb4rYBn0pYyL679t0T7nOpLBJA7GY#origin=share&sid=share&wid=MCO849526856`
- **ID de catálogo / ítem:** `MCOU2436395688` / `MCO849526856`
- **Resultado de verificación HTTP:**
  1. `GET` directo a la URL de la publicación en `www.mercadolibre.com.co`: **`HTTP 200 OK`** (la publicación existe, está activa y corresponde al *Filtro Purificador de Agua para Llave de Cocina - Geyser*).
  2. `GET https://api.mercadolibre.com/items/MCO849526856` y `GET https://api.mercadolibre.com/reviews/item/MCO849526856`: retornan **`HTTP 403 Forbidden`** sin token OAuth privado del vendedor.
  3. **Cumplimiento normativo:** Dado que la API pública sin OAuth devuelve `403`, **no se realiza scraping** de reseñas ni fotos de terceros, **no se fusionan conteos de Mercado Libre con las reseñas verificadas de VIDECOL**, y **no se afirma propiedad del vendedor externo en el marketplace**. En su lugar:
     - Se muestra la tarjeta **"También puedes consultar este producto en Mercado Libre"** con el botón **"Ver publicación en Mercado Libre"** (`target="_blank" rel="noopener noreferrer"`), diferenciando claramente la compra directa en VIDECOL (Wompi / Contra Entrega) del marketplace externo.
     - En la sección de opiniones se presenta un bloque separado **"Opiniones en Mercado Libre"** con enlace externo directo a la publicación `MCO849526856`.
- **Integración en el Panel Administrativo (`/admin`):**
  - Se agregan los campos opcionales `mercadoLibreUrl?: string | null` y `mercadoLibreEnabled?: boolean` al modelo [`EnterpriseProduct`](lib/commerce/types.ts:1) y [`Product`](lib/shopify/types.ts:1), editables al crear o actualizar productos en `/admin` y validados en el servidor con [`validateSafeMercadoLibreUrl()`](lib/commerce/engine.ts:1) (permitiendo únicamente URLs `https://www.mercadolibre.com.co/...` o `https://articulo.mercadolibre.com.co/...`).

---

## 3. Auditoría y Limpieza de Reseñas Existentes + Sistema Estricto de Compra Verificada (Secciones 4, 5, 7 y 10)

### 3.1 Auditoría de las Reseñas Semilla Existentes (`RESTORED_PUBLISHED_REVIEWS`)
- **Hallazgo:** En [`lib/commerce/seed.ts`](lib/commerce/seed.ts:28), `RESTORED_PUBLISHED_REVIEWS` contenía 12 reseñas pre-pobladas (3 de ellas en `quavite-chrome-pro`) que **no tenían un pedido real asociado en `db.orders`** (`orderId: null`, `verifiedPurchase: false`). A pesar de ello, [`getPublishedReviewsAndSummary()`](lib/commerce/engine.ts:5782) las incluía en el promedio público (`5.0 ★ (3)`).
- **Remediación Implementada:**
  1. **Calificación pública calculada exclusivamente sobre compras verificadas reales:** [`getPublishedReviewsAndSummary()`](lib/commerce/engine.ts:5782) y [`mapEnterpriseProductToStorefrontProduct()`](lib/commerce/engine.ts:194) filtran estrictamente las reseñas públicas para exigir:
     - `!r.isTestData` (nunca incluir fixtures sintéticos de prueba).
     - `r.status === "PUBLISHED"`.
     - `r.verifiedPurchase === true` respaldado por un pedido real en `db.orders` (`qualifyingOrder`) con pago confirmado (`paid` / `APPROVED` o contraentrega `DELIVERED` / `COD_COLLECTION_CONFIRMED`).
  2. Las 12 reseñas históricas sin orden verificable en `db.orders` se conservan en registro de auditoría/histórico con estado `"ARCHIVED_UNVERIFIED"` (no destructivo), sin inflar ni contaminar el promedio público verificado.
  3. **Estado honesto cuando hay 0 reseñas verificadas:** Cuando un producto tiene `0` reseñas de compradores verificados, la tienda muestra:
     **`"Este producto aún no tiene reseñas de compradores verificados."`** y `count: 0`, `rating: 0` (sin inventar una calificación de 5 estrellas).

### 3.2 Los 8 Controles Backend Obligatorios para Publicar una Reseña (`submitAuthenticCustomerReview`)
Toda solicitud a [`submitAuthenticCustomerReview()`](lib/commerce/engine.ts:5543) y [`verifyReviewPurchaseEligibility()`](lib/commerce/engine.ts:1) valida en el servidor:
1. Identidad del comprador (`customerEmail`) o token criptográfico de invitación post-compra de un solo uso y corta duración (`invitationToken`).
2. Existencia de la orden en PostgreSQL (`db.orders`).
3. Relación exacta cliente ↔ orden (`order.customerEmail.toLowerCase() === cleanEmail` y `order.orderNumber.toUpperCase() === cleanOrdNum`).
4. Existencia del producto exacto dentro de `order.items` (`item.productId === product.id`).
5. Coincidencia de la variante/presentación comprada (`item.variantTitle`).
6. Estado de pago confirmado en servidor:
   - Para pagos online (`WOMPI`, `MERCADO_PAGO`, `MANUAL_TRANSFER`): `order.paymentStatus === "paid"` o `order.paymentLifecycleStatus === "APPROVED"`. Los pagos `pending` o `failed`/`DECLINED`/`EXPIRED` son **rechazados**.
   - Para Contra Entrega (`CASH_ON_DELIVERY` / `COD_SHIPPING_PREPAID` / `COD_FULL_ON_DELIVERY`): exige evidencia de entrega y recaudo (`order.fulfillmentLifecycleStatus === "DELIVERED"` o `order.codControl?.codDeliveryStatus === "DELIVERED"` / `"COD_COLLECTION_CONFIRMED"`).
7. Bloqueo de reseñas duplicadas para el mismo `orderId + productId` (`"Ya registraste una reseña verificada para este producto con tu pedido..."`).
8. Generación exclusiva en backend de la insignia **`✓ Compra verificada`** (`verifiedPurchase: true`), imposible de falsificar desde el frontend o por edición manual administrativa.

### 3.3 Flujo Seguro de Envío en la Interfaz (`/products/[handle]` y `/resenas`)
- Si el visitante no ha verificado una compra elegible del producto, la interfaz muestra:
  **`"Solo los clientes que hayan comprado este producto en VIDECOL pueden dejar una reseña."`** y bloquea el envío hasta verificar su número de pedido y correo (o enlace con token de invitación).
- Cuando la compra es verificada por el servidor, muestra:
  **`"Tu compra fue verificada. ¡Comparte tu experiencia!"`** y habilita el formulario.

---

## 4. Sección de Autenticidad Verificada del Producto (Sección 6)

En la página de detalle de producto ([`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:1)) se incorpora un bloque independiente **"Autenticidad Técnica y Trazabilidad del Producto"**, separado de las reseñas de clientes, que muestra únicamente datos respaldados en la base de datos:
- **Referencia Original de Catálogo:** `product.reference` (`FIL-001`, `FIL-002`, `CAR-001`, `ECO-001..004`).
- **Fabricante / Tecnología:** `Geyser (Tecnología Original Geyser Euro / Cartucho Aragon)` para la línea de filtración, o `VIDECOL PRODUCTOS ECOLÓGICOS SAS` para la línea compostable.
- **Proveedor y Documentación Registrada en BD:** Verificación del proveedor activo en `db.suppliers`, compatibilidad técnica y norma documentada (`ASTM D6400 / EN 13432` solo cuando `product.sustainability?.certificationStandard` existe).
- **Aclaración explícita:** Distingue la autenticidad técnica del producto respecto a las opiniones de compradores y aclara que la presencia de una publicación en Mercado Libre no constituye certificación ni aval por parte de Mercado Libre.

---

## 5. Meta de 357 Reseñas Verificadas Reales + 357 Fixtures Sintéticos Aislados (Sección 8)

1. **Meta Comercial en Producción (`357` Reseñas Verificadas Reales):**
   - Motor automatizado de adquisición de reseñas post-compra ([`evaluateAndSendPostPurchaseReviewInvitations()`](lib/commerce/engine.ts:1)) con tokens HMAC de un solo uso y expiración configurable (`7 días`), seguimiento de invitaciones enviadas, tasa de conversión y progreso real (`verifiedReviewsCount / 357`) desglosado por producto y categoría en el panel `/admin`.
2. **Entorno Aislado de Pruebas (`357` Fixtures Sintéticos en [`lib/reviews/simulation-357.ts`](lib/reviews/simulation-357.ts:1)):**
   - Contiene exactamente **357 reseñas sintéticas** (`333x 5★`, `20x 4★`, `2x 2★`, `2x 1★`, promedio `4.90/5`) marcadas con `isTestData: true` y `verifiedPurchase: false`.
   - Se utilizan **exclusivamente en la suite de pruebas automatizadas** para validar paginación, filtros, agregación por categoría y rendimiento, y **jamás se publican ni se muestran como opiniones reales en la tienda**.
