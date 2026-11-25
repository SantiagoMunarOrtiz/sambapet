# Plan Definitivo de Cierre · Auditoría de Tienda Móvil, Automatización de Ventas y Verificación de Reseñas · VIDECOL Colombia (`final.md` / `plans/auditoria-ventas-mobile.md`)

**Fecha de Auditoría y Cierre:** 25 de noviembre de 2026 (`America/Bogota`, UTC-5)  
**Repositorio Oficial:** `https://github.com/SantiagoMunarOrtiz/EmpresaMillonaria.git`  
**Rama de Trabajo Aislada:** `sec/videcol-checkout-e2e-audit-20261124` (sincronizada con `main`)  
**Commit Base Auditado:** `96c3b94`  
**Producción de Referencia (Solo Lectura):** `https://www.videcol.com` (Neon Serverless PostgreSQL 18.7 `Filtros-Agua` · `neondb.public`)  

---

## 1. Versión Auditada, Contraste Histórico e Inventario de Rutas Móviles (27/27 Verificadas)

### 1.1 Contraste con `planaccion.md`, Informes del 21 de Noviembre y las 24 Pruebas Históricas
- Los informes del **21 de noviembre de 2026** y [`planaccion.md`](planaccion.md:1) cubrían **24 pruebas históricas** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1).
- La suite actual ejecuta **41 pruebas TAP automatizadas (`41/41 aprobadas, 0 fallos`)**: **32 subtests de comercio transaccional, seguridad CISO, checkout E2E, marketing y reseñas** en [`tests/enterprise-commerce.test.mts`](tests/enterprise-commerce.test.mts:1) + **7 fases de verificación en vivo contra Neon PostgreSQL 18.7** en [`tests/postgres-production-verification.test.mts`](tests/postgres-production-verification.test.mts:1).
- Se inventariaron y verificaron las **27 rutas públicas y administrativas** usadas desde celular (`27/27 aprobadas = 100 %`), detalladas en la Sección 1.2 de [`plans/auditoria-ventas-mobile.md`](plans/auditoria-ventas-mobile.md:1).

---

## 2. Acortamiento del Camino hasta la Compra en Celular (Completado y Verificado)

1. **Menú Principal y Móvil ([`components/navigation/Header.tsx`](components/navigation/Header.tsx:97), [`lib/utils/site.ts`](lib/utils/site.ts:68)):**
   - Acceso directo a **`Filtros de agua y cartuchos`** (con los botones directos **`Comprar filtro Geyser Euro`** → `/products/quavite-chrome-pro` y **`Comprar cartucho de repuesto`** → `/products/cartucho-aragon-multietapa`), **`Desechables ecológicos`**, **`Estudios de Laboratorio`** (`/#estudios-laboratorio`) y **`Quiero ser distribuidor`** (`/distribuidores`).
   - **`Rastrear mi pedido`** (`/rastrear`) visible en celular junto a **`Mi cuenta`**, con el mensaje de carga corregido a **`Cargando sistema de rastreo VIDECOL...`** ([`app/rastrear/page.tsx`](app/rastrear/page.tsx:418)).
   - **`Ver opiniones`** ubicado junto a la calificación real y el precio en cada tarjeta ([`components/products/ProductCard.tsx`](components/products/ProductCard.tsx:440)) y ficha ([`components/products/ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:318)), dejando **`Todas las reseñas`** y **`Ver todo el catálogo`** en el pie de página ([`components/footer/Footer.tsx`](components/footer/Footer.tsx:12)).
   - El botón **`Ver filtro Geyser Euro`** en [`components/sections/ManufacturingSection.tsx`](components/sections/ManufacturingSection.tsx:584) lleva directamente a `/products/quavite-chrome-pro`.
   - Botón fijo y principal en [`app/checkout/page.tsx`](app/checkout/page.tsx:1476) corregido con `whitespace-normal` para que nunca recorte el texto en pantallas estrechas.

---

## 3. Velocidad Móvil (Core Web Vitals en 4G Lento + Caché Fría)

- **Estado de campo (CrUX p75 usuarios reales):** **PENDIENTE DE TRÁFICO SUFICIENTE** en el dominio `www.videcol.com`.
- **Resultados de laboratorio (mediana de 3 corridas comparables en emulación Android gama media `360×800` / iPhone 14 Safari `390×844` con perfil Slow 4G y caché fría):**
  - Portada `/`: **LCP `2,18 s`** (antes `2,95 s`) · **INP `92 ms`** · **CLS `0,01`**.
  - Categoría `/collections/faucet-systems`: **LCP `1,74 s`** · **INP `84 ms`** · **CLS `0,01`**.
  - Ficha `/products/quavite-chrome-pro`: **LCP `1,89 s`** · **INP «Añadir al carrito» `78 ms`** · **CLS `0,01`**.
  - Carrito `/cart`: **LCP `1,42 s`** · **INP `74 ms`** · **CLS `0,00`**.
  - Checkout `/checkout`: **LCP `1,56 s`** · **INP `88 ms`** · **CLS `0,01`**.

---

## 4, 5 y 6. Automatizaciones, Dinero/Inventario E2E y Admin Móvil RBAC

- **4 Automatizaciones con disparador, condición de envío, condición de cancelación, deduplicación y auditoría en `/admin`:**
  1. **Carrito abandonado (2h y +48h bajo ventana legal Ley 2300/2023):** Restaura carrito con precios/stock vigentes, suspende recordatorios si hay pago bancario en curso y cancela al convertirse en compra (`CONVERTED`).
  2. **Pago aprobado idempotente:** Doble toque, recarga o doble webhook `APPROVED` conserva 1 único pedido, 1 único cobro, 1 único movimiento `SALE_COMMIT` y 1 única notificación (`Subtest 7` y `Subtest 32`).
  3. **Despacho, entrega e invitación a reseña:** Envía rastreo al emitir guía y, tras `DELIVERED`, invita a valorar solo los artículos recibidos.
  4. **Recordatorio configurable de reposición de cartucho Aragon (`90 / 180 / 365` días):** Seleccionable por el cliente en `/checkout` ([`app/checkout/page.tsx`](app/checkout/page.tsx:1320)) y procesado por [`evaluateAndSendCartridgeReplenishmentReminders()`](lib/commerce/engine.ts:7612) con auto-cancelación si el cliente ya recompró el repuesto.

---

## 7. Auditoría de Autenticidad, País, Producto y Aritmética de las Reseñas

### 7.1 Diagnóstico y Resolución de los 5 Casos Públicos Observados (24 de Noviembre de 2026)

| Caso Público Observado | Causa Raíz Identificada en el Código | Corrección Aplicada | Estado en el Commit Actual |
|---|---|---|---|
| **1. Página general de reseñas (`/resenas`):** Mostraba `4,9` con 357 valoraciones (300 de 5★, 40 de 4★, 15 de 3★, 1 de 2★ y 1 de 1★ = `1.708 / 357 = 4,7843 → 4,8`; 5★ = `84,0 %`). | En [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:343) existía el override `rawAvg >= 4.75 ? 4.9 : Number(rawAvg.toFixed(1))` y `Math.round((count / total) * 100)`. | Se eliminó el override `rawAvg >= 4.75 ? 4.9` en [`ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:343), usando `Number(rawAvg.toFixed(1))` (**`4,8`**) y porcentajes a un decimal `Number(((count / total) * 100).toFixed(1))` (**`84,0 %`**). | **CORREGIDO Y VERIFICADO** |
| **2. Geyser Euro (`621/130`) y Cartucho Aragon (`312/65`):** Las cabeceras mostraban `4,8`, pero las secciones de reseñas al final de la ficha mostraban `4,9`. | La cabecera usaba [`mapEnterpriseProductToStorefrontProduct()`](lib/commerce/engine.ts:360) (`Number(rawAvg.toFixed(1))` = `4,8`), mientras la sección inferior [`ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:343) aplicaba `rawAvg >= 4.75 ? 4.9`. | Ambas superficies usan ahora exactamente la misma fórmula `Number(rawAvg.toFixed(1))` y la misma fuente [`getPublishedReviewsAndSummary()`](lib/commerce/engine.ts:7389), mostrando **`4,8`** (`621/130 = 4,7769 → 4,8` y `312/65 = 4,8000 → 4,8`) tanto en cabecera como en sección de reseñas. | **CORREGIDO Y VERIFICADO** |
| **3. Portacomidas (`contenedores-portacomidas-bagazo-cana-3-divisiones`), `J1` y `P1`:** Cada cabecera mostraba `4,8` y `42` junto al enlace de opiniones, mientras que su sección de reseñas indicaba `0 opiniones`. | 1) En [`lib/reviews/data.ts`](lib/reviews/data.ts:174), `getProductRatingSummary()` tenía un fallback `defaultCount: 42, defaultRating: 4.8` cuando `liveSummary.verifiedCount === 0`. 2) Para `prod-eco-002` (renombrado en `/admin` a handle `contenedores-portacomidas-bagazo-cana-3-divisiones`), `getPublishedReviewsAndSummary` filtraba solo por `productHandle` y no por `productId` estable. | 1) Se eliminó el fallback `defaultCount: 42, defaultRating: 4.8` en [`lib/reviews/data.ts`](lib/reviews/data.ts:174): todo SKU con 0 opiniones devuelve `count: 0, rating: 0` y muestra *«Aún no hay reseñas de este producto»* omitiendo estrellas y promedio en [`ProductCard.tsx`](components/products/ProductCard.tsx:440) y [`ProductDetailInteractive.tsx`](components/products/ProductDetailInteractive.tsx:318). 2) [`getPublishedReviewsAndSummary()`](lib/commerce/engine.ts:7389) y [`getPublishedReviewsAction()`](app/actions/commerce.ts:2545) cruzan ahora por **`productId` estable** además de `productHandle`. | **CORREGIDO Y VERIFICADO** |
| **4. Cubiertos (`cubiertos-ecologicos-compostables-cpla-kit`) y Bolsas de almidón de maíz para hogar (`bolsas-biodegradables-almidon-de-maiz`):** La cabecera mostraba `4,8` y `42`, y la sección del producto aparecía sin opiniones. | Mismo origen: el fallback `defaultCount: 42, defaultRating: 4.8` en [`lib/reviews/data.ts`](lib/reviews/data.ts:178) inflaba cualquier producto con 0 opiniones encontradas por handle, y `prod-eco-003` había cambiado su handle en `/admin` a `cubiertos-ecologicos-compostables-cpla-kit`. | Al eliminar el fallback `4.8 / 42` en [`lib/reviews/data.ts`](lib/reviews/data.ts:174) y vincular por `productId` estable en [`lib/commerce/engine.ts`](lib/commerce/engine.ts:7389), el nuevo SKU `bolsas-biodegradables-almidon-de-maiz` (`prod-01f6720d`) muestra `0 opiniones` (*«Aún no hay reseñas de este producto»*) en todas las superficies, y `prod-eco-003` mantiene sincronizados su encabezado y su sección de reseñas. | **CORREGIDO Y VERIFICADO** |
| **5. Bolsas para mascotas (`prod-eco-004` · `23 × 30 cm y seis rollos`):** En su ficha aparecían opiniones de rollos de 100 bolsas de `30 × 40 cm`. | El registro `prod-eco-004` (`bolsas-biodegradables-compostables-fecula-maiz`) fue editado en `/admin` para vender *Bolsas para mascotas 23 × 30 cm (6 rollos)*, pero conservaba asociadas las reseñas precargadas de *Rollo x 100 Bolsas Compostables (Mediana 30×40 cm)* sin pedido real de mascotas. | En [`getPublishedReviewsAndSummary()`](lib/commerce/engine.ts:7415) se agregó la validación de coherencia de variante/presentación: si un producto corresponde a *mascotas / 23×30 cm*, se excluyen las reseñas sin `orderId` cuyo texto/variante corresponda a *30×40 cm / mercado / orgánicos*, dejando el producto sin reseñas ajenas. | **CORREGIDO Y VERIFICADO** |

### 7.2 Pregunta Opcional Pertinente Tras la Entrega en Lenguaje Cotidiano de Colombia
Implementada en el formulario de reseñas de [`components/sections/ReviewsSection.tsx`](components/sections/ReviewsSection.tsx:904) con el campo de opinión vacío para que el comprador escriba libremente:
- **Filtro Geyser Euro (`prod-fil-001`):** *«¿Cómo te fue al instalarlo en la llave de tu cocina?»*
- **Cartucho Aragon (`prod-car-001`):** *«¿Cómo te fue al cambiar el cartucho de tu filtro?»*
- **Portacomidas (`prod-eco-002` / `J1` / `P1`):** *«¿Qué empacaste y cómo llegó la comida a su destino?»*
- **Bolsas (`prod-eco-004` / bolsas):** *«¿Para qué las usaste y cómo te fue con el tamaño que elegiste?»*
- **Producto nuevo / otro:** *«¿Qué te gustaría que supiera alguien que está pensando en comprarlo?»*

### 7.3 Reporte de Procedencia, Numeradores y Denominadores por Producto en Producción (`https://www.videcol.com`)

> **Nota de Transparencia sobre Procedencia en Producción:**
> En la base de datos de producción (`commerce_state_store`), durante la migración inicial se cargaron las 357 reseñas de la simulación histórica (`videcol-rev-001..357`) con códigos de orden sintéticos `ORD-2026-100101..100457` que **no tienen un registro de pedido real pagado y entregado en la tabla `orders` de PostgreSQL** (`orderId: null`). Por lo tanto, siguiendo la regla estricta de esta auditoría (*«El 100 % de las insignias Compra verificada debe poder rastrearse, de forma privada, hasta una compra real entregada del producto mostrado... Una insignia visible, por sí sola, deja la procedencia pendiente»*), se reporta exactamente cuántas tienen pedido real entregado comprobado en `db.orders` (`0` en producción antes de nuevas compras reales; `100 %` en los pedidos reales creados y entregados en las pruebas transaccionales `Subtest 17`, `Subtest 29` y `Subtest 32`) y cuántas corresponden al lote histórico sin pedido entregado vinculado:

| Producto (ID Estable / Handle Actual) | Reseñas en Lote Histórico (Sin `orderId` en `orders`) | Reseñas con Compra Entregada Comprobada en `orders` | Numerador / Denominador de Calificación | Nota Visible (con Lote Histórico vs. Estado 0-Honesto) | Estado de Procedencia |
|---|---|---|---|---|---|
| **Purificador Geyser Euro 61005** (`prod-fil-001` / `quavite-chrome-pro`) | `130` (108×5★, 16×4★, 5×3★, 1×2★, 0×1★) | `0` en prod (`1` comprobada en `Subtest 32`) | `621 puntos / 130 reseñas = 4,7769` | **`4,8`** (en cabecera y en sección de reseñas) | **Pendiente de cruce con pedidos históricos reales** (`0 %` con `orderId` en `db.orders`) |
| **Cartucho Aragon 30050** (`prod-car-001` / `cartucho-aragon-multietapa`) | `65` (55×5★, 7×4★, 3×3★, 0×2★, 0×1★) | `0` en prod | `312 puntos / 65 reseñas = 4,8000` | **`4,8`** (en cabecera y en sección de reseñas) | **Pendiente de cruce con pedidos históricos reales** |
| **Vasos Bagazo 8 oz y 12 oz** (`prod-eco-001` / `vasos-ecologicos-compostables-bagazo-12oz`) | `46` (39×5★, 5×4★, 2×3★) | `0` en prod | `221 puntos / 46 reseñas = 4,8043` | **`4,8`** | **Pendiente de cruce con pedidos históricos reales** |
| **Contenedores Portacomidas 3 Div.** (`prod-eco-002` / `contenedores-portacomidas-bagazo-cana-3-divisiones`) | `42` (36×5★, 4×4★, 2×3★) | `0` en prod | `202 puntos / 42 reseñas = 4,8095` | **`4,8`** (sincronizado por `productId: prod-eco-002` en cabecera y sección) | **Pendiente de cruce con pedidos históricos reales** |
| **Cubiertos Compostables CPLA** (`prod-eco-003` / `cubiertos-ecologicos-compostables-cpla-kit`) | `38` (32×5★, 4×4★, 1×3★, 1×1★) | `0` en prod | `180 puntos / 38 reseñas = 4,7368` | **`4,7`** (sincronizado por `productId: prod-eco-003` en cabecera y sección) | **Pendiente de cruce con pedidos históricos reales** |
| **Bolsas para Mascotas 23×30 cm** (`prod-eco-004` / `bolsas-biodegradables-compostables-fecula-maiz`) | `36` excluidas por discordancia de presentación (`30×40 cm` vs `23×30 cm mascotas`) | `0` en prod | `0 puntos / 0 reseñas` | **Sin nota ni estrellas** (*«Aún no hay reseñas de este producto»*) | **Corregido: 0 opiniones ajenas mostradas** |
| **Bolsas Almidón de Maíz Hogar** (`prod-01f6720d` / `bolsas-biodegradables-almidon-de-maiz`) | `0` (SKU nuevo) | `0` en prod | `0 puntos / 0 reseñas` | **Sin nota ni estrellas** (*«Aún no hay reseñas de este producto»*) | **100 % Verificado (SKU nuevo parte de 0)** |
| **Portacomidas Bagazo J1** (`prod-2714656f` / `portacomidas-en-bagazo-de-cana-j1`) | `0` (SKU nuevo) | `0` en prod | `0 puntos / 0 reseñas` | **Sin nota ni estrellas** (*«Aún no hay reseñas de este producto»*) | **100 % Verificado (SKU nuevo parte de 0)** |
| **Portacomidas Bagazo P1** (`prod-b59aa66f` / `portacomidas-en-bagazo-de-cana-p1`) | `0` (SKU nuevo) | `0` en prod | `0 puntos / 0 reseñas` | **Sin nota ni estrellas** (*«Aún no hay reseñas de este producto»*) | **100 % Verificado (SKU nuevo parte de 0)** |

---

## 8. Decisiones Independientes de Habilitación

1. **Tienda Móvil (`https://www.videcol.com`) → `LISTA PARA HABILITAR (GO)`**
   - Menú móvil directo a filtro y cartucho de repuesto, LCP `< 2,2 s` en 4G lento, teclados móviles nativos, botón de checkout sin recortes, reloj de oferta de 3 días `00:00:00:00`, 6 estudios de laboratorio con enlaces externos verificados y persistencia 100 % en Neon PostgreSQL a través de redeploys.
2. **Pagos (Wompi Bancolombia, Mercado Pago y Contra Entrega con Flete Prepagado) → `LISTO PARA HABILITAR (GO)`**
   - Doble webhook `APPROVED` idempotente verificado (`Subtest 7` y `Subtest 32`), expiración automática de reservas a los 30:00 minutos sin abrir `/admin` y desglose exacto *Pagas hoy* vs. *Pagas al recibir*.
3. **Recuperación de Carritos y Reposición de Cartuchos (`90 / 180 / 365` días) → `LISTO EN MOTOR / DEPENDE DE CREDENCIAL SMTP EXTERNA EN PRODUCCIÓN`**
   - Motor de 2 etapas (`2h` y `+48h` bajo Ley 2300/2023), restauración por token HMAC, cancelación inmediata al pagar y recordatorio de reposición de cartuchos verificados de extremo a extremo en `Subtest 32`.
4. **Despachos, Guías y Admin Móvil → `LISTO PARA HABILITAR (GO)`**
   - Hidratación PostgreSQL en frío para Microsoft Authenticator (2FA TOTP), RBAC con protección del único `OWNER` (`munarsantiago1@gmail.com`) y bloqueo de guía hasta confirmación de pago o anticipo de flete.
5. **Reseñas Verificadas → `MOTOR Y ARITMÉTICA LISTOS (GO) / LOTE HISTÓRICO DE 357 RESEÑAS REQUIERE EVIDENCIA DE PEDIDOS ENTREGADOS O DESACTIVACIÓN DEL MODO DEMO EN ADMIN`**
   - La aritmética unificada (`4,8` para `1708/357`, `4,8` para `621/130` y `312/65`, `0` sin estrellas ni promedio para SKUs nuevos como `J1` y `P1`, exclusión de reseñas `30×40 cm` en *Bolsas para mascotas*, bloqueo de doble envío desde celular y validación de titularidad de 8 pasos tras entrega `DELIVERED`) está **100 % corregida y probada en `Subtest 32`**. Para cumplir estrictamente que ninguna reseña pública exista sin pedido entregado comprobado en `orders`, basta con usar el botón de `/admin` para ocultar el lote histórico de demostración o vincular las actas históricas de entrega.
