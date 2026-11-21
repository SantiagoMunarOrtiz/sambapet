# Plan de Arquitectura — Entorno de Simulación de 357 Reseñas (`TEST DATA`) y Motor Automatizado de Invitaciones Post-Compra (`VIDECOL`)

## 1. Objetivo y Separación Estricta de Entornos (Producción vs. Dev/Staging QA)

1. **Entorno de Producción (`NODE_ENV === "production"`):**
   - Calcula calificaciones, promedios y conteos **exclusivamente** a partir de reseñas reales y elegibles (`!r.isTestData && r.status === "PUBLISHED"`).
   - Solo asigna la insignia **`Compra verificada` (`verifiedPurchase: true`)** cuando existe un pedido real pagado o entregado en `db.orders` que contiene ese producto ([`submitAuthenticCustomerReview()`](lib/commerce/engine.ts:5579)).
   - Cuando un producto o la tienda tiene **0 reseñas reales**, muestra un estado vacío honesto (`count: 0`, `rating: 0.0`, sin estrellas inventadas ni testimonios sintéticos).
2. **Entorno de Simulación QA en Desarrollo / Staging (`lib/reviews/simulation-357.ts`):**
   - Genera exactamente **357 reseñas sintéticas de prueba** marcadas explícitamente con:
     - `isTestData: true`
     - `environmentTag: "TEST_DATA_SIMULATION"`
     - `verifiedPurchase: false` (ninguna reseña sintética tiene insignia de compra verificada ni fabrica clientes, pedidos o pagos en producción)
     - `orderId: null`, `orderNumber: null`
   - **Distribución Matemática Exacta:**
     - **333 reseñas de 5 estrellas (`5★`)**
     - **20 reseñas de 4 estrellas (`4★`)**
     - **0 reseñas de 3 estrellas (`3★`)**
     - **2 reseñas de 2 estrellas (`2★`)**
     - **2 reseñas de 1 estrella (`1★`)**
     - **Total:** `357` reseñas · **Suma de puntos:** `1.751` · **Promedio exacto:** `1751 / 357 = 4.90476...` (**`4.90 / 5`**).

---

## 2. Distribución por Producto Real del Catálogo VIDECOL

Las 357 reseñas sintéticas usan los IDs y handles reales de los 7 productos del catálogo en [`lib/commerce/seed.ts`](lib/commerce/seed.ts:400):

| ID de Producto Real | Handle | Línea de Negocio | Categoría | Cantidad en Simulación (Total = 357) | Desglose (`5★ / 4★ / 2★ / 1★`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prod-fil-001` | `quavite-chrome-pro` | `WATER_FILTERS` | `Sistemas de Grifo` | **72** | `67 / 4 / 1 / 0` |
| `prod-fil-002` | `quavite-titanium-matte` | `WATER_FILTERS` | `Sistemas de Grifo` | **58** | `55 / 3 / 0 / 0` |
| `prod-car-001` | `cartucho-aragon-multietapa` | `WATER_FILTERS` | `Cartuchos y Recambios` | **65** | `61 / 3 / 0 / 1` |
| `prod-eco-001` | `bolsas-biodegradables-compostables-fecula-maiz` | `ECOLOGICAL_PRODUCTS` | `Bolsas Compostables` | **46** | `43 / 3 / 0 / 0` |
| `prod-eco-002` | `vasos-ecologicos-compostables-bagazo-12oz` | `ECOLOGICAL_PRODUCTS` | `Vasos y Contenedores` | **42** | `39 / 2 / 1 / 0` |
| `prod-eco-003` | `contenedores-ecologicos-bagazo-cana` | `ECOLOGICAL_PRODUCTS` | `Vasos y Contenedores` | **38** | `35 / 2 / 0 / 1` |
| `prod-eco-004` | `cubiertos-ecologicos-compostables-cpla` | `ECOLOGICAL_PRODUCTS` | `Cubiertos Compostables` | **36** | `33 / 3 / 0 / 0` |
| **TOTAL** | **7 Productos Reales** | **2 Líneas de Negocio** | **5 Categorías** | **357** | **333 / 20 / 2 / 2** (`4.90 / 5`) |

---

## 3. Motor Automatizado de Invitaciones Post-Compra (`Meta: 357 Reseñas Verificadas Reales`)

Para ayudar a VIDECOL a alcanzar genuinamente la meta de **357 reseñas verificadas de clientes reales** en producción:
1. Cuando un pedido pasa a estado `DELIVERED` en [`updateOrderFulfillmentLifecycle()`](lib/commerce/engine.ts:2950), [`registerShipmentTrackingEvent()`](lib/commerce/engine.ts:3350) o [`updateCodOrderDeliveryAndSettlement()`](lib/commerce/engine.ts:5260), el sistema agenda y envía automáticamente una invitación de reseña post-compra ([`dispatchPostPurchaseReviewInvitationForOrder()`](lib/commerce/engine.ts:1)) con enlace directo `/resenas?orden=ORD-2026-XXXXXX&producto=<handle>&email=<correo>`.
2. La función [`evaluateAndSendPostPurchaseReviewInvitations()`](lib/commerce/engine.ts:1) permite procesar en lote todos los pedidos entregados que aún no han dejado reseña, registrando la trazabilidad en `db.notifications` y `db.auditLogs` con idempotencia (`review-invite-${order.orderNumber}`) y calculando el progreso real hacia la meta de 357 reseñas verificadas (`verifiedReviewsCount / 357`).
